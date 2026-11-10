import './style.css';
import { Vector3, WebGLRenderer } from 'three';
import { loadLuban6 } from './data/loadPuzzle';
import { Game } from './game';
import { attachDragInput, dragDebug } from './input/drag';
import { gpuString, resolveQuality } from './quality';
import { createScene } from './render/scene';
import { mountOverlay } from './ui/overlay';
import { AXES, createState } from './core/puzzle';
import type { AxisName, Dir } from './core/types';
import { Sound } from './audio/sound';

const def = loadLuban6();
const stage = document.getElementById('stage')!;
// One renderer for the whole app; its GPU string feeds the automatic tier choice.
const renderer = new WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
const { preset, source, auto } = resolveQuality(gpuString(renderer.getContext()));

// Scene is created from the data file; Game owns the puzzle state.
const tmpState = createState(def);
const handles = createScene(stage, def, tmpState, preset, renderer);
const game = new Game(def, handles);
const sound = new Sound();
game.sound = sound;
attachDragInput(game, handles.renderer.domElement);
mountOverlay(document.getElementById('ui')!, game, preset, source, auto, sound);

// FPS meter (shown with ?fps=1), also exposed for automated measurement.
const showFps = new URLSearchParams(location.search).has('fps');
const fpsEl = document.getElementById('fps');
let frames = 0;
let fpsT = performance.now();
let fps = 0;

let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  game.update(dt);
  handles.controls.update();
  handles.render(dt);
  frames++;
  if (now - fpsT >= 500) {
    fps = (frames * 1000) / (now - fpsT);
    frames = 0;
    fpsT = now;
    if (showFps && fpsEl) fpsEl.textContent = `${fps.toFixed(0)} fps · ${preset.tier}`;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
// After the first WebGL frame: raise backing resolution to min(dpr, cap), then stream in the
// full look (meshes, wood, environment, and mid/high post-processing).
requestAnimationFrame(() => {
  const target = Math.min(window.devicePixelRatio || 1, preset.pixelRatioCap);
  if (handles.renderer.getPixelRatio() < target) {
    handles.renderer.setPixelRatio(target);
    handles.renderer.setSize(stage.clientWidth, stage.clientHeight, false);
  }
  handles.upgrade().catch((e) => console.error('upgrade failed', e));
});

// Debug / test hook used by automated smoke tests.
declare global {
  interface Window {
    __game: unknown;
  }
}
window.__game = {
  def,
  quality: preset.tier,
  qualitySource: source,
  autoTier: auto,
  get state() {
    return { offsets: Array.from(game.state.offsets), removed: game.state.removed.slice(), moves: game.state.moveCount, solved: game.solved };
  },
  get fps() {
    return fps;
  },
  get stats() {
    return { ...handles.stats };
  },
  /** CSS size, drawing-buffer size, and the pixel ratio actually applied (min(dpr, cap)). */
  get canvas() {
    const el = handles.renderer.domElement;
    return {
      cssW: el.clientWidth,
      cssH: el.clientHeight,
      backingW: el.width,
      backingH: el.height,
      pixelRatio: handles.renderer.getPixelRatio(),
      dpr: window.devicePixelRatio,
    };
  },
  get busy() {
    return game.busy;
  },
  get finale() {
    return game.finaleProgress;
  },
  get shakes() {
    return game.shakeCount;
  },
  get soundLog() {
    return sound.log.slice();
  },
  applyMove: (pieceId: string, axis: AxisName, dir: Dir) => {
    const i = def.pieces.findIndex((p) => p.id === pieceId);
    return game.step(i, AXES[axis], dir);
  },
  playSolution: (ms?: number) => game.playSolution(ms),
  reset: () => game.reset(),
  get lastDrag() {
    return { ...dragDebug };
  },
  /** Piece position (grid units, animated) for motion checks. */
  piecePos: (pieceId: string) => {
    const v = handles.views[def.pieces.findIndex((p) => p.id === pieceId)];
    return { x: v.group.position.x / def.unit, y: v.group.position.y / def.unit, z: v.group.position.z / def.unit };
  },
  /** Average ms per synchronously rendered frame (GPU-synchronised with a 1px readback). */
  bench: (n = 30, moving = true) => {
    const gl = handles.renderer.getContext();
    const px = new Uint8Array(4);
    handles.render(0);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const t0 = performance.now();
    for (let i = 0; i < n; i++) {
      if (moving && handles.contact) handles.contact.dirty = true;
      handles.render(1 / 60);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    }
    return (performance.now() - t0) / n;
  },
  /** Camera orbit angles (radians) and distance, for automated checks. */
  camera: () => ({
    azimuth: handles.controls.getAzimuthalAngle(),
    polar: handles.controls.getPolarAngle(),
    distance: handles.controls.getDistance(),
  }),
  /** World point (grid units) -> client px, for automated pointer tests. */
  project: (x: number, y: number, z: number) => {
    const v = new Vector3(x * def.unit, y * def.unit, z * def.unit).project(handles.camera);
    const r = handles.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  },
};
