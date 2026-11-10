import {
  BoxGeometry,
  CanvasTexture,
  Color,
  Group,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
  AmbientLight,
  DirectionalLight,
  SRGBColorSpace,
  Float32BufferAttribute,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { gpuString, resolveQuality } from '../quality';
import { Sound } from '../audio/sound';
import { loadWoodTextures, createWoodMaterial, stickTint } from '../render/woodMaterial';
import type { BootHandles } from '../bootGame';
import raw from '../data/huarongdao.json';
import type { HuarongDef, HuarongLayout } from './types';
import {
  BOARD_H,
  BOARD_W,
  cloneState,
  createState,
  isSolved,
  moveTo,
  pieceIndex,
  slideOne,
} from './core';
import { validateLayout } from './solve';

const CELL = 1.05;
const GAP = 0.06;
const THICK = 0.42;

function labelTexture(text: string, tone: string): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = tone;
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#fff8e8';
  g.font = 'bold 92px "PingFang SC","Noto Sans SC",sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text.slice(0, 2), 128, 128);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function cellToWorld(x: number, y: number, w: number, h: number): Vector3 {
  const cx = (x + w / 2 - BOARD_W / 2) * CELL;
  const cz = (y + h / 2 - BOARD_H / 2) * CELL;
  return new Vector3(cx, THICK / 2, cz);
}

export async function bootHuarong(
  _puzzleId: string,
  stage: HTMLElement,
  ui: HTMLElement,
  opts: { onBack: () => void },
): Promise<BootHandles> {
  const def = raw as HuarongDef;
  document.title = `${def.name.zh} · ${def.name.en}`;
  let layoutIndex = 0;
  let layout: HuarongLayout = def.layouts[layoutIndex];
  validateLayout(layout);

  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  const { preset, source, auto } = resolveQuality(gpuString(renderer.getContext()));
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, preset.pixelRatioCap));
  renderer.setSize(stage.clientWidth, stage.clientHeight);
  renderer.outputColorSpace = SRGBColorSpace;
  stage.appendChild(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color('#efe6d6');
  const camera = new PerspectiveCamera(42, stage.clientWidth / stage.clientHeight, 0.1, 100);
  camera.position.set(0, 11.5, 7.2);
  camera.lookAt(0, 0, 0.4);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.minDistance = 8;
  controls.maxDistance = 18;
  controls.maxPolarAngle = Math.PI / 2.2;
  controls.target.set(0, 0, 0.3);

  scene.add(new AmbientLight(0xfff6e8, 0.85));
  const sun = new DirectionalLight(0xfff3e2, 1.6);
  sun.position.set(4, 10, 6);
  scene.add(sun);

  // board tray
  const tray = new Mesh(
    new BoxGeometry(BOARD_W * CELL + 0.45, 0.28, BOARD_H * CELL + 0.45),
    new MeshStandardMaterial({ color: '#6b4a2e', roughness: 0.85 }),
  );
  tray.position.y = -0.16;
  scene.add(tray);
  const floor = new Mesh(new PlaneGeometry(BOARD_W * CELL - 0.02, BOARD_H * CELL - 0.02), new MeshStandardMaterial({ color: '#c4a882', roughness: 1 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.001;
  scene.add(floor);
  // exit notch marker
  const exit = new Mesh(new PlaneGeometry(2 * CELL - 0.1, 0.2), new MeshStandardMaterial({ color: '#a4472b', roughness: 0.7 }));
  exit.rotation.x = -Math.PI / 2;
  exit.position.set(0, 0.01, (BOARD_H / 2) * CELL - 0.05);
  scene.add(exit);

  let tex: Awaited<ReturnType<typeof loadWoodTextures>> | null = null;
  try {
    tex = await loadWoodTextures(preset, renderer.capabilities.getMaxAnisotropy());
  } catch (e) {
    console.warn('wood textures unavailable', e);
  }

  const pieceGroup = new Group();
  scene.add(pieceGroup);
  type View = { id: string; mesh: Mesh; mat: MeshStandardMaterial };
  let views: View[] = [];

  let state = createState(layout);
  const undo: ReturnType<typeof cloneState>[] = [];
  let hintsLeft = 3;
  let solved = false;
  const sound = new Sound();
  const listeners: Array<() => void> = [];
  const emit = () => listeners.forEach((f) => f());

  function rebuildMeshes() {
    while (pieceGroup.children.length) {
      const m = pieceGroup.children.pop() as Mesh;
      m.geometry.dispose();
      (m.material as MeshStandardMaterial).map?.dispose();
      (m.material as MeshStandardMaterial).dispose();
    }
    views = state.poses.map((p, i) => {
      const defP = layout.pieces.find((q) => q.id === p.id)!;
      const geo = new BoxGeometry(p.w * CELL - GAP, THICK, p.h * CELL - GAP);
      const geoAo = geo;
      const nVert = geoAo.attributes.position.count;
      geoAo.setAttribute('ao', new Float32BufferAttribute(new Float32Array(nVert).fill(1), 1));
      let mat: MeshStandardMaterial;
      if (tex) {
        mat = createWoodMaterial(preset, tex, {
          longAxis: p.w >= p.h ? 0 : 2,
          tint: stickTint(defP.tone, i),
          offset: new Vector3(i * 0.17, i * 0.11, i * 0.07),
        });
        // readable Chinese label on top of wood
        mat.map = labelTexture(defP.name.zh, defP.tone);
        mat.needsUpdate = true;
      } else {
        mat = new MeshStandardMaterial({
          color: defP.tone,
          map: labelTexture(defP.name.zh, defP.tone),
          roughness: 0.7,
        });
      }
      const mesh = new Mesh(geo, mat);
      mesh.userData.pieceId = p.id;
      mesh.castShadow = false;
      pieceGroup.add(mesh);
      return { id: p.id, mesh, mat };
    });
    syncMeshes(true);
  }

  function syncMeshes(instant = false) {
    for (const v of views) {
      const p = state.poses.find((q) => q.id === v.id)!;
      const target = cellToWorld(p.x, p.y, p.w, p.h);
      if (instant) v.mesh.position.copy(target);
      else v.mesh.position.lerp(target, 0.35);
    }
  }

  rebuildMeshes();

  // UI
  function mountUi() {
    const layoutOpts = def.layouts
      .map(
        (l, i) =>
          `<option value="${i}"${i === layoutIndex ? ' selected' : ''}>${l.name.zh}（最短 ${l.minSteps}）</option>`,
      )
      .join('');
    ui.innerHTML = `
      <div class="bar">
        <button id="back" type="button" class="back">← 选关</button>
        <div class="title">${def.name.zh}<span>${layout.name.zh}</span></div>
        <div class="stat">步数 <b id="moves">0</b></div>
        <div class="stat">最短 <b>${layout.minSteps}</b></div>
        <button id="hintbtn" type="button">提示 <b id="hintleft">3</b></button>
        <button id="undo" type="button">撤销</button>
        <button id="reset" type="button">重置</button>
        <select id="layout" class="layout-sel">${layoutOpts}</select>
      </div>
      <div class="banner" id="banner" hidden><div class="big">逃出华容道</div><div class="small"><span id="bmoves"></span> 步 · 最短 ${layout.minSteps}</div></div>
      <div class="hud-bottom">
      <div class="hint" id="hint">拖动木块滑动 · 曹操从底边中央离开即通关<br/>最短步按「一块连续滑动算一步」计</div>
      <div class="credit" id="credit">布局出处见数据文件 · <a href="${layout.sources[0]?.url || '#'}" target="_blank" rel="noopener">参考</a></div>
      <div class="tier">画质 ${preset.tier.toUpperCase()}${source === 'auto' ? ' (auto)' : ''} · auto ${auto}</div>
      </div>
    `;
    ui.querySelector('#back')!.addEventListener('click', () => opts.onBack());
    ui.querySelector('#reset')!.addEventListener('click', () => {
      state = createState(layout);
      undo.length = 0;
      hintsLeft = 3;
      solved = false;
      rebuildMeshes();
      emit();
    });
    ui.querySelector('#undo')!.addEventListener('click', () => {
      const prev = undo.pop();
      if (!prev) return;
      state = prev;
      solved = isSolved(state);
      syncMeshes(true);
      emit();
      sound.play('clack', 0.5);
    });
    ui.querySelector('#hintbtn')!.addEventListener('click', () => useHint());
    ui.querySelector<HTMLSelectElement>('#layout')!.addEventListener('change', (e) => {
      layoutIndex = Number((e.target as HTMLSelectElement).value);
      layout = def.layouts[layoutIndex];
      validateLayout(layout);
      state = createState(layout);
      undo.length = 0;
      hintsLeft = 3;
      solved = false;
      rebuildMeshes();
      mountUi();
      emit();
    });
    const refresh = () => {
      (ui.querySelector('#moves') as HTMLElement).textContent = String(state.moveCount);
      (ui.querySelector('#hintleft') as HTMLElement).textContent = String(hintsLeft);
      const btn = ui.querySelector<HTMLButtonElement>('#hintbtn')!;
      btn.disabled = hintsLeft <= 0 || solved;
      const banner = ui.querySelector<HTMLElement>('#banner')!;
      banner.hidden = !solved;
      if (solved) (ui.querySelector('#bmoves') as HTMLElement).textContent = String(state.moveCount);
    };
    listeners.length = 0;
    listeners.push(refresh);
    refresh();
  }
  mountUi();

  function useHint() {
    if (hintsLeft <= 0 || solved) return;
    // find first solution move that is currently legal from start-synced progress:
    // walk solution; apply matching moves already done by comparing encode... simpler: find first solution move legal now
    for (const m of layout.solution) {
      const trial = cloneState(state);
      if (moveTo(trial, m.piece, m.x, m.y)) {
        // highlight
        const v = views.find((x) => x.id === m.piece);
        if (v) {
          v.mat.emissive.setRGB(0.55, 0.32, 0.04);
          setTimeout(() => v.mat.emissive.setRGB(0, 0, 0), 2200);
        }
        hintsLeft--;
        emit();
        return;
      }
    }
  }

  // pointer drag
  const ray = new Raycaster();
  const pointer = new Vector2();
  const plane = new PlaneGeometry(1, 1); // unused
  void plane;
  let dragId: string | null = null;
  let dragStart = cloneState(state);
  const ndcPlane = new Mesh(new PlaneGeometry(40, 40), new MeshStandardMaterial({ visible: false }));
  ndcPlane.rotation.x = -Math.PI / 2;
  scene.add(ndcPlane);

  function setPointer(e: PointerEvent) {
    const r = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
  }
  function worldOnBoard(): Vector3 | null {
    ray.setFromCamera(pointer, camera);
    const hits = ray.intersectObject(ndcPlane, false);
    return hits[0] ? hits[0].point : null;
  }
  function worldToCell(p: Vector3): { x: number; y: number } {
    const x = Math.floor(p.x / CELL + BOARD_W / 2);
    const y = Math.floor(p.z / CELL + BOARD_H / 2);
    return { x: Math.max(0, Math.min(BOARD_W - 1, x)), y: Math.max(0, Math.min(BOARD_H - 1, y)) };
  }

  const onDown = (e: PointerEvent) => {
    if (solved) return;
    setPointer(e);
    ray.setFromCamera(pointer, camera);
    const hits = ray.intersectObjects(views.map((v) => v.mesh));
    if (!hits.length) return;
    dragId = hits[0].object.userData.pieceId as string;
    dragStart = cloneState(state);
    controls.enabled = false;
    renderer.domElement.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (!dragId) return;
    setPointer(e);
    const w = worldOnBoard();
    if (!w) return;
    const cell = worldToCell(w);
    const pose = state.poses[pieceIndex(state, dragId)];
    // try step toward cell along dominant axis
    const dx = Math.sign(cell.x - pose.x);
    const dy = Math.sign(cell.y - pose.y);
    if (dx && slideOne(state, dragId, dx, 0)) {
      sound.play('clack', 0.35);
    } else if (dy && slideOne(state, dragId, 0, dy)) {
      sound.play('clack', 0.35);
    } else if (dx || dy) {
      sound.play('knock', 0.4);
    }
    syncMeshes(true);
  };
  const onUp = (e: PointerEvent) => {
    if (!dragId) return;
    const id = dragId;
    dragId = null;
    controls.enabled = true;
    try {
      renderer.domElement.releasePointerCapture(e.pointerId);
    } catch {
      /* */
    }
    const pose = state.poses[pieceIndex(state, id)];
    const startPose = dragStart.poses[pieceIndex(dragStart, id)];
    if (pose.x !== startPose.x || pose.y !== startPose.y) {
      // commit as one move
      const committed = cloneState(dragStart);
      // state already at new pose but moveCount not bumped during slideOne
      state.moveCount = dragStart.moveCount + 1;
      undo.push(committed);
      if (isSolved(state)) {
        solved = true;
        sound.play('pop', 1);
      }
      emit();
    } else {
      state = dragStart;
      syncMeshes(true);
    }
  };
  renderer.domElement.addEventListener('pointerdown', onDown);
  renderer.domElement.addEventListener('pointermove', onMove);
  renderer.domElement.addEventListener('pointerup', onUp);
  renderer.domElement.addEventListener('pointercancel', onUp);

  const onResize = () => {
    renderer.setSize(stage.clientWidth, stage.clientHeight);
    camera.aspect = stage.clientWidth / stage.clientHeight;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', onResize);

  let running = true;
  let raf = 0;
  const frame = () => {
    if (!running) return;
    controls.update();
    syncMeshes(false);
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  (window as unknown as { __game: unknown }).__game = {
    kind: 'huarong',
    def,
    layout: () => layout.id,
    get state() {
      return { moves: state.moveCount, solved, poses: state.poses.map((p) => ({ ...p })) };
    },
    get hintsLeft() {
      return hintsLeft;
    },
    useHint: () => useHint(),
    reset: () => ui.querySelector<HTMLButtonElement>('#reset')?.click(),
    undo: () => ui.querySelector<HTMLButtonElement>('#undo')?.click(),
    moveTo: (piece: string, x: number, y: number) => {
      undo.push(cloneState(state));
      const ok = moveTo(state, piece, x, y);
      if (!ok) undo.pop();
      else {
        if (isSolved(state)) solved = true;
        syncMeshes(true);
        emit();
      }
      return ok;
    },
    clientXY: (piece: string) => {
      const v = views.find((q) => q.id === piece);
      if (!v) return null;
      const wp = new Vector3();
      v.mesh.getWorldPosition(wp);
      wp.project(camera);
      const r = renderer.domElement.getBoundingClientRect();
      return {
        x: (wp.x * 0.5 + 0.5) * r.width + r.left,
        y: (-wp.y * 0.5 + 0.5) * r.height + r.top,
      };
    },
  };

  return {
    dispose: () => {
      running = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('pointercancel', onUp);
      ui.innerHTML = '';
      renderer.dispose();
      renderer.domElement.remove();
      delete (window as unknown as { __game?: unknown }).__game;
      document.title = '3D 传统益智 · 选关';
    },
  };
}
