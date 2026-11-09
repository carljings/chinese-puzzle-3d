import { Raycaster, Spherical, Vector2, Vector3 } from 'three';
import type { Axis, Dir } from '../core/types';
import type { Game } from '../game';
import { cellsAlongAxis, cellsFromScreen, stepsForTravel } from './dragMath';

const DRAG_START_PX = 8;
/** Last drag gesture, read by automated checks via window.__game.lastDrag. */
export const dragDebug = { piece: -1, axis: -1, travel: 0, steps: 0, grab: [0, 0, 0] as number[] };
/** Max partial-step preview (cells), only shown toward a free cell so it never clips. */
const PREVIEW_MAX = 0.22;

/**
 * Pointer Events (mouse + touch + pen):
 * - press on a piece -> select it, camera orbit disabled for this gesture;
 * - drag -> lock the world axis whose screen projection best matches the drag,
 *   then move in whole grid steps through canMove (blocked = bounce);
 * - press on empty space -> OrbitControls rotates / pinch-zooms as usual.
 */
export function attachDragInput(game: Game, el: HTMLElement): () => void {
  const { camera, controls } = game.s;
  const ray = new Raycaster();
  const ndc = new Vector2();
  const meshes = game.s.views.map((v) => v.mesh);
  const tmpA = new Vector3();
  const tmpB = new Vector3();
  const activePointers = new Set<number>();
  // Camera angles when the gesture's first finger landed. If a second finger
  // joins, any rotation the first finger already caused is reverted, and rotation
  // stays off until every finger is lifted -> two fingers only zoom.
  const gestureStart = { azimuth: 0, polar: 0 };
  const sph = new Spherical();
  const off = new Vector3();
  let multiTouch = false;

  function beginMultiTouch() {
    multiTouch = true;
    controls.enableRotate = false;
    // kill damping momentum from the first finger's rotate
    const delta = (controls as unknown as { _sphericalDelta?: Spherical })._sphericalDelta;
    if (delta) delta.set(0, 0, 0);
    off.copy(camera.position).sub(controls.target);
    sph.setFromVector3(off);
    sph.theta = gestureStart.azimuth;
    sph.phi = gestureStart.polar;
    off.setFromSpherical(sph);
    camera.position.copy(controls.target).add(off);
    camera.lookAt(controls.target);
    controls.update();
  }
  function endMultiTouch() {
    multiTouch = false;
    controls.enableRotate = true;
  }

  let piece = -1;
  let pointerId = -1;
  let startX = 0;
  let startY = 0;
  let axis: Axis | -1 = -1;
  let axisScreen = new Vector2();
  let stepsDone = 0;
  let blockedDir: Dir | 0 = 0;
  /** World-space point where the finger grabbed the piece (raycast hit), fixed for the gesture. */
  const grab = new Vector3();
  const axisDir = new Vector3();
  const cellPx = new Vector2();
  let previewDir: Dir | 0 = 0;
  let previewFree = false;

  function setRay(x: number, y: number) {
    const r = el.getBoundingClientRect();
    ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
  }

  function pick(x: number, y: number): number {
    setRay(x, y);
    const hits = ray.intersectObjects(meshes, false);
    for (const h of hits) {
      const i = h.object.userData.pieceIndex as number;
      if (!game.isRemoved(i) && h.object.parent!.visible) {
        grab.copy(h.point);
        return i;
      }
    }
    return -1;
  }

  /** Screen-space vector (px) of one cell along `a`, measured at the grab point (central difference). */
  function screenStep(a: Axis, out: Vector2): void {
    const h = game.s.unit / 2;
    tmpA.copy(grab);
    tmpA.setComponent(a, tmpA.getComponent(a) - h);
    tmpB.copy(grab);
    tmpB.setComponent(a, tmpB.getComponent(a) + h);
    tmpA.project(camera);
    tmpB.project(camera);
    const r = el.getBoundingClientRect();
    out.set(((tmpB.x - tmpA.x) * r.width) / 2, (-(tmpB.y - tmpA.y) * r.height) / 2);
  }

  /** Finger travel in cells along the locked axis, from the grab point. */
  function travelCells(x: number, y: number, dx: number, dy: number): number {
    setRay(x, y);
    const t = cellsAlongAxis(ray.ray.origin, ray.ray.direction, grab, axisDir, game.s.unit);
    return t ?? cellsFromScreen(dx, dy, cellPx.x, cellPx.y);
  }

  const onDown = (e: PointerEvent) => {
    activePointers.add(e.pointerId);
    if (activePointers.size === 1) {
      gestureStart.azimuth = controls.getAzimuthalAngle();
      gestureStart.polar = controls.getPolarAngle();
    }
    if (activePointers.size > 1) {
      // second finger: cancel any piece drag and give the gesture to OrbitControls as zoom only
      cancel();
      if (!multiTouch) beginMultiTouch();
      return;
    }
    if (multiTouch) return;
    if (game.solved) return;
    const i = pick(e.clientX, e.clientY);
    if (i < 0) return;
    piece = i;
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    axis = -1;
    stepsDone = 0;
    blockedDir = 0;
    previewDir = 0;
    dragDebug.piece = i;
    dragDebug.steps = 0;
    dragDebug.travel = 0;
    dragDebug.grab = [grab.x, grab.y, grab.z];
    // Runs in capture phase, before OrbitControls sees this pointer. Keep OrbitControls enabled so it
    // still tracks the finger (a later second finger must become a pinch), but forbid rotation.
    controls.enableRotate = false;
    el.setPointerCapture(e.pointerId);
    game.setHighlight(i);
  };

  const onMove = (e: PointerEvent) => {
    if (e.pointerId !== pointerId || piece < 0) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (axis === -1) {
      if (dx * dx + dy * dy < DRAG_START_PX * DRAG_START_PX) return;
      // choose the world axis most aligned with the drag direction on screen
      const len = Math.hypot(dx, dy);
      let best = -1;
      let bestScore = -1;
      const sv = new Vector2();
      for (let a = 0 as Axis; a < 3; a = (a + 1) as Axis) {
        screenStep(a, sv);
        const l = sv.length();
        if (l < 4) continue; // axis points at the camera, unusable
        const score = Math.abs((sv.x * dx + sv.y * dy) / (l * len));
        if (score > bestScore) {
          bestScore = score;
          best = a;
          axisScreen.copy(sv);
        }
      }
      if (best < 0) return;
      axis = best as Axis;
      cellPx.copy(axisScreen);
      axisDir.set(0, 0, 0).setComponent(axis, 1);
      dragDebug.axis = axis;
    }
    const travel = travelCells(e.clientX, e.clientY, dx, dy);
    const want = stepsForTravel(travel, stepsDone);
    dragDebug.travel = travel;
    while (want !== stepsDone && piece >= 0) {
      const dir = (want > stepsDone ? 1 : -1) as Dir;
      if (blockedDir === dir) break; // already bounced this way during this drag
      const r = game.step(piece, axis as Axis, dir);
      previewDir = 0;
      if (r === 'blocked') {
        blockedDir = dir;
        break;
      }
      blockedDir = 0;
      stepsDone += dir;
      dragDebug.steps = stepsDone;
      if (r === 'removed') {
        end();
        return;
      }
    }
    if (piece < 0) return;
    // Cheap partial-step preview: lean a little toward the next cell, only if that cell is free.
    const frac = travel - stepsDone;
    const dir = (frac >= 0 ? 1 : -1) as Dir;
    if (dir !== previewDir) {
      previewDir = dir;
      previewFree = game.canStep(piece, axis as Axis, dir);
    }
    const amount = previewFree ? Math.max(-PREVIEW_MAX, Math.min(PREVIEW_MAX, frac * 0.35)) : 0;
    game.setPreview(piece, axis as Axis, amount);
  };

  function end() {
    if (pointerId >= 0 && el.hasPointerCapture(pointerId)) el.releasePointerCapture(pointerId);
    piece = -1;
    pointerId = -1;
    axis = -1;
    controls.enableRotate = !multiTouch;
    game.setPreview(-1, 0, 0);
    game.setHighlight(null);
  }
  function cancel() {
    if (piece >= 0) end();
  }

  const onUp = (e: PointerEvent) => {
    activePointers.delete(e.pointerId);
    if (e.pointerId === pointerId) end();
    if (activePointers.size === 0 && multiTouch) endMultiTouch();
  };

  el.addEventListener('pointerdown', onDown, { capture: true });
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onUp);
  return () => {
    el.removeEventListener('pointerdown', onDown, { capture: true });
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerup', onUp);
    el.removeEventListener('pointercancel', onUp);
  };
}
