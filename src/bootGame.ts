import { Vector3 } from 'three';
import { WebGLRenderer } from 'three';
import { loadPuzzle } from './data/loadPuzzle';
import { Game } from './game';
import { attachDragInput, dragDebug } from './input/drag';
import { gpuString, resolveQuality } from './quality';
import { createScene, type SceneHandles } from './render/scene';
import { mountOverlay } from './ui/overlay';
import { AXES, createState } from './core/puzzle';
import type { AxisName, Dir, PuzzleDef } from './core/types';
import { Sound } from './audio/sound';
import type { QualityPreset, QualitySource, QualityTier } from './quality';

export interface BootHandles {
  dispose: () => void;
}

/** Start a playable puzzle. Creates WebGL only when called (lazy). */
export async function bootGame(
  puzzleId: string,
  stage: HTMLElement,
  ui: HTMLElement,
  opts: { onBack: () => void },
): Promise<BootHandles> {
  if (puzzleId === 'huarongdao' || puzzleId === 'huarong') {
    const { bootHuarong } = await import('./huarong/boot');
    return bootHuarong(puzzleId, stage, ui, opts);
  }
  if (puzzleId === 'kongmingqi' || puzzleId === 'pegsol') {
    const { bootKongming } = await import('./kongmingqi/boot');
    return bootKongming(puzzleId, stage, ui, opts);
  }
  if (puzzleId === 'jiulianhuan' || puzzleId === 'rings') {
    const { bootJiulian } = await import('./jiulianhuan/boot');
    return bootJiulian(puzzleId, stage, ui, opts);
  }
  if (puzzleId === 'yuanyangkou' || puzzleId === 'yuanyang') {
    const { bootYuanyang } = await import('./yuanyangkou/boot');
    return bootYuanyang(puzzleId, stage, ui, opts);
  }
  const def = loadPuzzle(puzzleId);
  document.title = `${def.name.zh} · ${def.name.en}`;

  const renderer = new WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  const { preset, source, auto } = resolveQuality(gpuString(renderer.getContext()));
  const tmpState = createState(def);
  const handles: SceneHandles = createScene(stage, def, tmpState, preset, renderer);
  const game = new Game(def, handles);
  const sound = new Sound();
  game.sound = sound;
  const detachDrag = attachDragInput(game, handles.renderer.domElement);
  mountOverlay(ui, game, preset, source, auto, sound, { onBack: opts.onBack });

  const showFps = new URLSearchParams(location.search).has('fps');
  let frames = 0;
  let fpsT = performance.now();
  let fps = 0;
  let last = performance.now();
  let running = true;
  let raf = 0;

  function frame(now: number) {
    if (!running) return;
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
      const fpsEl = document.getElementById('fps');
      if (showFps && fpsEl) fpsEl.textContent = `${fps.toFixed(0)} fps · ${preset.tier}`;
    }
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  // After the first WebGL frame: raise backing to min(dpr, cap) — PRODUCT-76.
  requestAnimationFrame(() => {
    const target = Math.min(window.devicePixelRatio || 1, preset.pixelRatioCap);
    if (handles.renderer.getPixelRatio() < target) {
      handles.renderer.setPixelRatio(target);
      handles.renderer.setSize(stage.clientWidth, stage.clientHeight, false);
    }
    handles.upgrade().catch((e) => console.error('upgrade failed', e));
  });

  installHook(game, def, handles, preset, source, auto, sound, () => fps);

  return {
    dispose: () => {
      running = false;
      cancelAnimationFrame(raf);
      detachDrag();
      ui.innerHTML = '';
      const canvas = handles.renderer.domElement;
      handles.dispose();
      canvas.remove();
      delete (window as Window & { __game?: unknown }).__game;
      document.title = '3D 传统益智 · 选关';
    },
  };
}

function installHook(
  game: Game,
  def: PuzzleDef,
  handles: SceneHandles,
  preset: QualityPreset,
  source: QualitySource,
  auto: QualityTier,
  sound: Sound,
  getFps: () => number,
): void {
  window.__game = {
    def,
    quality: preset.tier,
    qualitySource: source,
    autoTier: auto,
    get state() {
      return {
        offsets: Array.from(game.state.offsets),
        removed: game.state.removed.slice(),
        moves: game.state.moveCount,
        solved: game.solved,
      };
    },
    get fps() {
      return getFps();
    },
    get stats() {
      return { ...handles.stats };
    },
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
    useHint: () => game.useHint(),
    get hintsLeft() {
      return game.hintsLeft;
    },
    nextHintPiece: () => {
      const i = game.nextHintPiece();
      return i < 0 ? null : def.pieces[i].id;
    },
    get lastDrag() {
      return { ...dragDebug };
    },
    piecePos: (pieceId: string) => {
      const v = handles.views[def.pieces.findIndex((p) => p.id === pieceId)];
      return {
        x: v.group.position.x / def.unit,
        y: v.group.position.y / def.unit,
        z: v.group.position.z / def.unit,
      };
    },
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
    camera: () => ({
      azimuth: handles.controls.getAzimuthalAngle(),
      polar: handles.controls.getPolarAngle(),
      distance: handles.controls.getDistance(),
    }),
    project: (x: number, y: number, z: number) => {
      const v = new Vector3(x * def.unit, y * def.unit, z * def.unit).project(handles.camera);
      const r = handles.renderer.domElement.getBoundingClientRect();
      return {
        x: r.left + ((v.x + 1) / 2) * r.width,
        y: r.top + ((1 - v.y) / 2) * r.height,
      };
    },
  };
}

declare global {
  interface Window {
    __game: unknown;
  }
}
