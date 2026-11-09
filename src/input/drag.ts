import { Raycaster, Spherical, Vector2, Vector3 } from 'three';
import type { Axis, Dir } from '../core/types';
import type { Game } from '../game';

const DRAG_START_PX = 8;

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
  let pxPerStep = 1;
  let stepsDone = 0;
  let blockedDir: Dir | 0 = 0;

  function pick(x: number, y: number): number {
    const r = el.getBoundingClientRect();
    ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(meshes, false);
    for (const h of hits) {
      const i = h.object.userData.pieceIndex as number;
      if (!game.isRemoved(i) && h.object.parent!.visible) return i;
    }
    return -1;
  }

  /** Screen-space vector (px) of one grid step along `a` from the piece centre. */
  function screenStep(a: Axis, out: Vector2): void {
    const v = game.s.views[piece];
    v.mesh.geometry.boundingBox!.getCenter(tmpA).add(v.group.position);
    tmpB.copy(tmpA);
    tmpB.setComponent(a, tmpB.getComponent(a) + game.s.unit);
    tmpA.project(camera);
    tmpB.project(camera);
    const r = el.getBoundingClientRect();
    out.set(((tmpB.x - tmpA.x) * r.width) / 2, (-(tmpB.y - tmpA.y) * r.height) / 2);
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
    controls.enabled = false; // runs in capture phase, before OrbitControls sees it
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
      pxPerStep = Math.max(axisScreen.length(), 12);
      axisScreen.normalize();
    }
    const along = (dx * axisScreen.x + dy * axisScreen.y) / pxPerStep;
    const want = Math.round(along);
    while (want !== stepsDone && piece >= 0) {
      const dir = (want > stepsDone ? 1 : -1) as Dir;
      if (blockedDir === dir) break; // already bounced this way during this drag
      const r = game.step(piece, axis as Axis, dir);
      if (r === 'blocked') {
        blockedDir = dir;
        break;
      }
      blockedDir = 0;
      stepsDone += dir;
      if (r === 'removed') {
        end();
        break;
      }
    }
  };

  function end() {
    if (pointerId >= 0 && el.hasPointerCapture(pointerId)) el.releasePointerCapture(pointerId);
    piece = -1;
    pointerId = -1;
    axis = -1;
    controls.enabled = true;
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
