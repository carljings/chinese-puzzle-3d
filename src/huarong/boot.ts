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
  DataTexture,
  SRGBColorSpace,
  Float32BufferAttribute,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { gpuString, resolveQuality } from '../quality';
import { Sound } from '../audio/sound';
import type { BootHandles } from '../bootTypes';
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
import { hudBottomHtml } from '../ui/hudBottom';
import {
  atlasLabelTexture,
  canvasLabelSize,
  drawHuarongLabel,
  loadLabelAtlasTexture,
} from './labelAtlas';

// Start the wood chunk as soon as this module evaluates (bootGame also prefetches JPGs).
const woodModPromise = import('../render/woodMaterial');

const CELL = 1.05;
const GAP = 0.06;
const THICK = 0.42;
const LABEL_FONT =
  '700 64px "Noto Sans CJK SC","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';

const geoCache = new Map<string, BoxGeometry>();
const labelCache = new Map<string, CanvasTexture>();
const labelPlaneCache = new Map<string, PlaneGeometry>();
let labelAtlasTex: import('three').Texture | null = null;

function pieceGeometry(w: number, h: number): BoxGeometry {
  const key = `${w}x${h}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new BoxGeometry(w * CELL - GAP, THICK, h * CELL - GAP);
    const nVert = g.attributes.position.count;
    g.setAttribute('ao', new Float32BufferAttribute(new Float32Array(nVert).fill(1), 1));
    geoCache.set(key, g);
  }
  return g;
}

/** Dark engraved characters on a light patch — readable at 390 and desktop. */
export function labelTexture(text: string, cellsW: number, cellsH: number): CanvasTexture {
  const name = text.slice(0, 2);
  const key = `${name}:${cellsW}x${cellsH}`;
  const hit = labelCache.get(key);
  if (hit) return hit;
  const { width, height } = canvasLabelSize(cellsW, cellsH);
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  drawHuarongLabel(c.getContext('2d')!, name, width, height);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 2;
  t.needsUpdate = true;
  labelCache.set(key, t);
  return t;
}

function labelPlaneGeo(w: number, h: number): PlaneGeometry {
  const key = `${w}x${h}`;
  let g = labelPlaneCache.get(key);
  if (!g) {
    g = new PlaneGeometry((w * CELL - GAP) * 0.9, (h * CELL - GAP) * 0.9);
    labelPlaneCache.set(key, g);
  }
  return g;
}

function attachLabel(mesh: Mesh, text: string, w: number, h: number, opacity = 1): Mesh {
  const existing = mesh.children.find((c) => c.name === 'label') as Mesh | undefined;
  if (existing) {
    const mat = existing.material as MeshStandardMaterial;
    mat.opacity = opacity;
    mat.transparent = opacity < 1;
    return existing;
  }
  const map = labelAtlasTex ? atlasLabelTexture(labelAtlasTex, text, w, h) : labelTexture(text, w, h);
  const mat = new MeshStandardMaterial({
    map,
    transparent: true,
    opacity,
    roughness: 0.65,
    metalness: 0,
    depthWrite: opacity >= 1,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const plane = new Mesh(labelPlaneGeo(w, h), mat);
  plane.name = 'label';
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = THICK / 2 + 0.006;
  plane.raycast = () => {};
  mesh.add(plane);
  mesh.userData.hasLabel = true;
  return plane;
}

function yieldFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

const FADE_MS = 200;

function cellToWorld(x: number, y: number, w: number, h: number): Vector3 {
  const cx = (x + w / 2 - BOARD_W / 2) * CELL;
  const cz = (y + h / 2 - BOARD_H / 2) * CELL;
  return new Vector3(cx, THICK / 2, cz);
}

function waitFonts(ms: number): Promise<void> {
  const loaded =
    typeof document !== 'undefined' && document.fonts
      ? document.fonts.load(LABEL_FONT).then(() => undefined)
      : Promise.resolve();
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, ms));
  return Promise.race([loaded.catch(() => undefined), timeout]);
}

export async function bootHuarong(
  _puzzleId: string,
  stage: HTMLElement,
  ui: HTMLElement,
  opts: { onBack: () => void },
): Promise<BootHandles> {
  // All first-screen marks are milliseconds from navigationStart (performance.timeOrigin).
  // Do not subtract bootHuarong start — the tester measures from page open until wood+labels.
  const t0 = performance.now();
  const timing: Record<string, number> = { bootStart: Math.round(t0) };
  const publishTimings = () => {
    const hook = window as unknown as {
      __bootTiming?: Record<string, number>;
      __bootTimings?: Record<string, number>;
    };
    hook.__bootTiming = { ...timing };
    hook.__bootTimings = { ...timing };
  };
  const mark = (name: string) => {
    timing[name] = Math.round(performance.now());
    try {
      performance.mark(`huarong:${name}`);
    } catch {
      /* */
    }
    publishTimings();
  };
  const fadePause = new URLSearchParams(location.search).has('fadePause');

  const def = raw as HuarongDef;
  document.title = `${def.name.zh} · ${def.name.en}`;
  let layoutIndex = 0;
  let layout: HuarongLayout = def.layouts[layoutIndex];
  validateLayout(layout);

  // Match PRODUCT-76 caps and quality.antialias (false) — MSAA delays the first frame.
  const renderer = new WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  const { preset, source, auto } = resolveQuality(gpuString(renderer.getContext()));
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, preset.pixelRatioCap));
  renderer.setSize(stage.clientWidth, stage.clientHeight);
  renderer.outputColorSpace = SRGBColorSpace;
  stage.appendChild(renderer.domElement);
  mark('rendererReady');

  // Kick off wood decode immediately, in parallel with the first plain frame.
  type WoodApi = {
    tex: import('../render/woodMaterial').WoodTextures;
    createWoodMaterial: typeof import('../render/woodMaterial').createWoodMaterial;
    stickTint: typeof import('../render/woodMaterial').stickTint;
  };
  let woodApi: WoodApi | null = null;
  const pendingWoodUploads: import('three').Texture[] = [];
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  if (preset.textureSize === 1024) {
    void woodModPromise.then((m) => m.prefetchWoodBlobs(1024));
  }
  // HTTP prefetch (bootGame preload + blob cache) may already be in flight.
  // Decode (createImageBitmap) starts after the plain first frame so it cannot
  // steal CPU from the first compile+render on software GL.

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

  const tray = new Mesh(
    new BoxGeometry(BOARD_W * CELL + 0.45, 0.28, BOARD_H * CELL + 0.45),
    new MeshStandardMaterial({ color: '#6b4a2e', roughness: 0.85 }),
  );
  tray.position.y = -0.16;
  scene.add(tray);
  const floor = new Mesh(
    new PlaneGeometry(BOARD_W * CELL - 0.02, BOARD_H * CELL - 0.02),
    new MeshStandardMaterial({ color: '#c4a882', roughness: 1 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.001;
  scene.add(floor);
  const exit = new Mesh(
    new PlaneGeometry(2 * CELL - 0.1, 0.2),
    new MeshStandardMaterial({ color: '#a4472b', roughness: 0.7 }),
  );
  exit.rotation.x = -Math.PI / 2;
  exit.position.set(0, 0.01, (BOARD_H / 2) * CELL - 0.05);
  scene.add(exit);

  const pieceGroup = new Group();
  scene.add(pieceGroup);
  type View = {
    id: string;
    mesh: Mesh;
    mat: MeshStandardMaterial;
    w: number;
    h: number;
    name: string;
    tone: string;
    index: number;
    woodMesh?: Mesh;
    woodMat?: MeshStandardMaterial;
    labelMesh?: Mesh;
  };
  let views: View[] = [];
  let labelsReady = false;
  let fullyTextured = false;
  let fadeStart = -1;

  let state = createState(layout);
  const undo: ReturnType<typeof cloneState>[] = [];
  let hintsLeft = 3;
  let solved = false;
  const sound = new Sound();
  const listeners: Array<() => void> = [];
  const emit = () => listeners.forEach((f) => f());

  function rebuildMeshes() {
    while (pieceGroup.children.length) {
      pieceGroup.children.pop();
      // shared geometries and cached label maps are kept
    }
    views = state.poses.map((p, i) => {
      const defP = layout.pieces.find((q) => q.id === p.id)!;
      const geo = pieceGeometry(p.w, p.h);
      const mat = new MeshStandardMaterial({
        color: defP.tone,
        roughness: 0.72,
        metalness: 0.02,
      });
      const mesh = new Mesh(geo, mat);
      mesh.userData.pieceId = p.id;
      mesh.userData.hasLabel = false;
      mesh.castShadow = false;
      pieceGroup.add(mesh);
      const view: View = {
        id: p.id,
        mesh,
        mat,
        w: p.w,
        h: p.h,
        name: defP.name.zh,
        tone: defP.tone,
        index: i,
      };
      if (fullyTextured && woodApi) {
        applyWoodLayer(view, 1, true);
      } else if (labelsReady) {
        view.labelMesh = attachLabel(mesh, defP.name.zh, p.w, p.h, 1);
      }
      return view;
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
  mark('meshesReady');
  // First paint: simple shared materials, no canvas text, no custom wood shader.
  try {
    renderer.compile(scene, camera);
  } catch {
    /* compile is best-effort */
  }
  renderer.render(scene, camera);
  mark('firstFrame');

  const woodPromise: Promise<WoodApi | null> = woodModPromise
    .then((mod) =>
      mod.loadWoodTextures(preset, maxAniso, {
        // Defer GPU upload until the wood program has compiled so initTexture
        // does not contend with compileAsync on the single GL thread.
        onTexture: (tex) => pendingWoodUploads.push(tex),
      }).then((tex) => ({
        tex,
        createWoodMaterial: mod.createWoodMaterial,
        stickTint: mod.stickTint,
      })),
    )
    .then((api) => {
      woodApi = api;
      mark('woodDecoded');
      return api;
    })
    .catch((e) => {
      console.warn('wood textures unavailable', e);
      mark('woodFailed');
      return null;
    });
  const atlasPromise = loadLabelAtlasTexture()
    .then((tex) => {
      labelAtlasTex = tex;
      mark('labelAtlasDecoded');
      return tex;
    })
    .catch((e) => {
      console.warn('label atlas unavailable', e);
      mark('labelAtlasFailed');
      return null;
    });

  function dummyWoodTextures(): import('../render/woodMaterial').WoodTextures {
    const mk = () => {
      const d = new DataTexture(new Uint8Array([180, 140, 100, 255]), 1, 1);
      d.needsUpdate = true;
      return d;
    };
    return { sideAlbedo: mk(), endAlbedo: mk(), sideNR: mk(), endNR: mk() };
  }

  function compileWoodProgram(
    createWoodMaterial: WoodApi['createWoodMaterial'],
  ): Promise<void> {
    // Compile against the real scene + ao-bearing piece geometry so the program
    // cache key matches the meshes that will fade in (a sidecar scene misses `ao`
    // and recompiles later, which hitch-pops the fade).
    const mat = createWoodMaterial(preset, dummyWoodTextures(), {
      longAxis: 0,
      tint: new Color('#ffffff'),
      offset: new Vector3(),
    });
    mat.userData.wood.uFade.value = 0;
    const mesh = new Mesh(pieceGeometry(2, 2), mat);
    // Also compile the standard+map label program so attaching labels at fade
    // start does not hitch (texture contents do not change the program key).
    const dummyMap = new DataTexture(new Uint8Array([243, 230, 204, 255]), 1, 1);
    dummyMap.needsUpdate = true;
    dummyMap.colorSpace = SRGBColorSpace;
    const labelMat = new MeshStandardMaterial({
      map: dummyMap,
      transparent: true,
      opacity: 0,
      roughness: 0.65,
      metalness: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    mesh.add(new Mesh(labelPlaneGeo(2, 2), labelMat));
    mesh.position.set(0, -1000, 0);
    mesh.frustumCulled = false;
    scene.add(mesh);
    const compileAsync = (
      renderer as WebGLRenderer & {
        compileAsync?: (s: Scene, c: PerspectiveCamera) => Promise<void>;
      }
    ).compileAsync;
    const done = compileAsync
      ? compileAsync.call(renderer, scene, camera)
      : Promise.resolve(renderer.compile(scene, camera));
    return Promise.resolve(done)
      .then(() => undefined)
      .finally(() => {
        scene.remove(mesh);
        mat.dispose();
        labelMat.dispose();
        dummyMap.dispose();
      });
  }

  // Compile the wood program now (KHR_parallel_shader_compile when available), overlapping texture decode.
  const woodShaderPromise = woodModPromise
    .then((mod) => compileWoodProgram(mod.createWoodMaterial))
    .then(() => {
      mark('woodShaderCompiled');
    })
    .catch((e) => {
      console.warn('wood shader precompile failed', e);
      mark('woodShaderFailed');
    });

  function applyWoodLayer(v: View, fade: number, commit: boolean): void {
    if (!woodApi) return;
    if (!v.woodMat) {
      const woodMat = woodApi.createWoodMaterial(preset, woodApi.tex, {
        longAxis: v.w >= v.h ? 0 : 2,
        tint: woodApi.stickTint(v.tone, v.index),
        offset: new Vector3(v.index * 0.17, v.index * 0.11, v.index * 0.07),
      });
      const plain = new Color(v.tone);
      woodMat.userData.wood.uPlain.value.set(plain.r, plain.g, plain.b);
      woodMat.userData.wood.uFade.value = fade;
      v.mesh.material = woodMat;
      v.mat = woodMat;
      v.woodMat = woodMat;
    } else {
      v.woodMat.userData.wood.uFade.value = fade;
    }
    v.labelMesh = attachLabel(v.mesh, v.name, v.w, v.h, fade);
    if (commit) {
      v.woodMat.userData.wood.uFade.value = 1;
      if (v.labelMesh) {
        const lm = v.labelMesh.material as MeshStandardMaterial;
        lm.opacity = 1;
        lm.transparent = true;
        lm.depthWrite = false;
      }
    }
  }

  function setFade(u: number): void {
    const e = u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);
    for (const v of views) applyWoodLayer(v, e, false);
  }

  function finishTextured(skippedFade: boolean, fadeMs: number): void {
    setFade(1);
    fullyTextured = true;
    labelsReady = true;
    fadeStart = -1;
    timing.fadeDuration = Math.round(fadeMs);
    timing.fadeSkipped = skippedFade ? 1 : 0;
    mark('fullyTextured');
    try {
      performance.mark('huarong:fullyTextured');
    } catch {
      /* */
    }
    publishTimings();
  }

  (window as unknown as { __applyFade?: (ms: number) => void; __fadeReady?: boolean }).__applyFade = (
    ms: number,
  ) => {
    if (!woodApi) return;
    setFade(Math.max(0, Math.min(FADE_MS, ms)) / FADE_MS);
  };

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
      ${hudBottomHtml({
        hint: '拖动木块滑动 · 曹操从底边中央离开即通关<br/>最短步按「一块连续滑动算一步」计',
        credit: `布局出处见数据文件 · <a href="${layout.sources[0]?.url || '#'}" target="_blank" rel="noopener">参考</a>`,
        tierHtml: `画质 ${preset.tier.toUpperCase()}${source === 'auto' ? ' (auto)' : ''} · auto ${auto}`,
      })}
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
  mark('uiReady');

  function useHint() {
    if (hintsLeft <= 0 || solved) return;
    for (const m of layout.solution) {
      const trial = cloneState(state);
      if (moveTo(trial, m.piece, m.x, m.y)) {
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

  const ray = new Raycaster();
  const pointer = new Vector2();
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
      const committed = cloneState(dragStart);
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
    if (fadeStart >= 0) {
      const elapsed = performance.now() - fadeStart;
      const u = Math.min(1, elapsed / FADE_MS);
      setFade(u);
      if (u >= 1) finishTextured(false, elapsed);
    }
    controls.update();
    syncMeshes(false);
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  void (async () => {
    // Label canvases start right after first paint and do not wait for wood decode.
    const labelsPromise = (async () => {
      const atlas = await atlasPromise;
      if (!atlas) {
        // Fallback: draw labels on a canvas (no per-glyph yield; fonts optional).
        await waitFonts(200);
        const seen = new Set<string>();
        for (const v of views) {
          const key = `${v.name}:${v.w}x${v.h}`;
          if (seen.has(key)) continue;
          seen.add(key);
          labelTexture(v.name, v.w, v.h);
        }
      }
      labelsReady = true;
      mark('labelsReady');
    })();
    const [api] = await Promise.all([woodPromise, labelsPromise, woodShaderPromise]);
    for (const tex of pendingWoodUploads) {
      try {
        renderer.initTexture(tex);
      } catch {
        /* first wood frame will upload if this fails */
      }
    }
    pendingWoodUploads.length = 0;
    mark('woodUploaded');
    if (!api) {
      for (const v of views) attachLabel(v.mesh, v.name, v.w, v.h, 1);
      timing.fadeDuration = 0;
      timing.fadeSkipped = 1;
      mark('fullyTextured');
      try {
        performance.mark('huarong:fullyTextured');
      } catch {
        /* */
      }
      publishTimings();
      return;
    }
    // Swap to the wood shader at uFade=0 (still looks like the plain first frame, no pop).
    // The wood program was precompiled against this scene, so this should not hitch.
    // Paint one plain-looking wood frame before starting the 200 ms clock, so a
    // leftover compile cannot collapse the fade into a single jump.
    setFade(0);
    await yieldFrame();
    mark('texturesMounted');
    const hook = window as unknown as { __fadeReady?: boolean };
    hook.__fadeReady = true;
    if (fadePause) {
      setFade(0);
      publishTimings();
      return;
    }
    timing.fadeStarted = Math.round(performance.now());
    fadeStart = performance.now();
    publishTimings();
  })();

  (window as unknown as { __game: unknown; __bootTiming?: Record<string, number>; __bootTimings?: Record<string, number> }).__game = {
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
  publishTimings();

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
