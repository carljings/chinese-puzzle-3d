import './style.css';
import { Vector3 } from 'three';
import { loadLuban6 } from './data/loadPuzzle';
import { Game } from './game';
import { attachDragInput, dragDebug } from './input/drag';
import { resolveQuality } from './quality';
import { createScene } from './render/scene';
import { mountOverlay } from './ui/overlay';
import { AXES, createState } from './core/puzzle';
import type { AxisName, Dir } from './core/types';

const def = loadLuban6();
const { preset, source } = resolveQuality();
const stage = document.getElementById('stage')!;

// Scene is created from the data file; Game owns the puzzle state.
const tmpState = createState(def);
const handles = createScene(stage, def, tmpState, preset);
const game = new Game(def, handles);
attachDragInput(game, handles.renderer.domElement);
mountOverlay(document.getElementById('ui')!, game, preset, source);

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
  handles.renderer.render(handles.scene, handles.camera);
  frames++;
  if (now - fpsT >= 500) {
    fps = (frames * 1000) / (now - fpsT);
    frames = 0;
    fpsT = now;
    if (showFps && fpsEl) fpsEl.textContent = `${fps.toFixed(0)} fps`;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Debug / test hook used by automated smoke tests.
declare global {
  interface Window {
    __game: unknown;
  }
}
window.__game = {
  def,
  quality: preset.tier,
  get state() {
    return { offsets: Array.from(game.state.offsets), removed: game.state.removed.slice(), moves: game.state.moveCount, solved: game.solved };
  },
  get fps() {
    return fps;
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
