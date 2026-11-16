import {
  ACESFilmicToneMapping,
  AmbientLight,
  Color,
  DirectionalLight,
  Group,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Raycaster,
  Scene,
  TorusGeometry,
  TubeGeometry,
  CatmullRomCurve3,
  Vector2,
  Vector3,
  WebGLRenderer,
  SRGBColorSpace,
  Box3,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { gpuString, resolveQuality } from '../quality';
import { Sound } from '../audio/sound';
import type { BootHandles } from '../bootTypes';
import { fadeUniform, markBoot } from '../bootTiming';
import raw from '../data/jiulianhuan.json';
import type { RingsDef, RingsVariant } from './types';
import {
  canToggle,
  cloneState,
  createState,
  isCleared,
  legalMoves,
  onCount,
  toggle,
} from './core';
import { hintMove, solveClearFrom } from './solve';
import { applyUiTheme, clearUiTheme, hudBottomHtml } from '../ui/hudBottom';
import { fitCameraToBounds } from '../render/scene';

const SPACING = 0.55;

function metalMat(color: string, presetMetal = 0.88): MeshStandardMaterial {
  return new MeshStandardMaterial({
    color,
    metalness: presetMetal,
    roughness: 0.28,
    envMapIntensity: 1.45,
  });
}

function makeTube(pts: Vector3[], radius: number, mat: MeshStandardMaterial): Mesh {
  const curve = new CatmullRomCurve3(pts, false, 'centripetal');
  const geo = new TubeGeometry(curve, Math.max(12, pts.length * 2), radius, 10, false);
  return new Mesh(geo, mat);
}

export async function bootJiulian(
  _puzzleId: string,
  stage: HTMLElement,
  ui: HTMLElement,
  opts: { onBack: () => void },
): Promise<BootHandles> {
  const def = raw as RingsDef;
  document.title = `${def.name.zh} · ${def.name.en}`;
  applyUiTheme(ui, 'dark');
  let variantIndex = 1; // default 9 rings
  let variant: RingsVariant = def.variants[variantIndex];
  let n = variant.ringCount;

  const renderer = new WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  const { preset, source, auto } = resolveQuality(gpuString(renderer.getContext()));
  renderer.setPixelRatio(1);
  renderer.setSize(stage.clientWidth, stage.clientHeight);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  stage.appendChild(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color('#1a1c22');
  const camera = new PerspectiveCamera(40, stage.clientWidth / stage.clientHeight, 0.1, 100);
  camera.position.set(2.2, 2.8, 6.5);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.minDistance = 4;
  controls.maxDistance = 14;
  controls.target.set((n - 1) * SPACING * 0.45, 0.1, 0);

  scene.add(new AmbientLight(0xb0c4de, 0.55));
  const sun = new DirectionalLight(0xfff5e6, 1.7);
  sun.position.set(4, 8, 5);
  scene.add(sun);
  const fill = new DirectionalLight(0x88aaff, 0.45);
  fill.position.set(-3, 2, -4);
  scene.add(fill);

  const root = new Group();
  scene.add(root);
  const ringGroup = new Group();
  root.add(ringGroup);

  let state = createState(n);
  const undo: ReturnType<typeof cloneState>[] = [];
  let hintsLeft = 3;
  let solved = false;
  let animating = false;
  let demoTimer: ReturnType<typeof setInterval> | null = null;
  let demoSpeed = 1;
  const sound = new Sound();
  const listeners: Array<() => void> = [];
  const emit = () => listeners.forEach((f) => f());
  const ray = new Raycaster();
  const pointer = new Vector2();

  type RingView = { index: number; mesh: Mesh; mat: MeshStandardMaterial };
  let ringViews: RingView[] = [];
  let frameParts: Mesh[] = [];

  function clearGroup(g: Group) {
    while (g.children.length) {
      const m = g.children.pop() as Mesh;
      m.geometry.dispose();
      (m.material as MeshStandardMaterial).dispose();
    }
  }

  function rebuildFrame() {
    for (const m of frameParts) {
      root.remove(m);
      m.geometry.dispose();
      (m.material as MeshStandardMaterial).dispose();
    }
    frameParts = [];
    const barMat = metalMat('#c0c6ce', 0.92);
    const rodMat = metalMat('#9aa3ad', 0.9);
    // handle loop
    const handlePts: Vector3[] = [];
    for (let i = 0; i <= 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      handlePts.push(new Vector3(-1.15 + 0.5 * Math.cos(a), 0.15 + 0.5 * Math.sin(a), 0));
    }
    const handle = makeTube(handlePts, 0.045, barMat);
    root.add(handle);
    frameParts.push(handle);
    // bar
    const barPts = [new Vector3(-0.65, 0.15, 0), new Vector3((n - 1) * SPACING + 0.85, 0.15, 0)];
    const bar = makeTube(barPts, 0.042, barMat);
    root.add(bar);
    frameParts.push(bar);
    // rods
    for (let i = 0; i < n; i++) {
      const x = i * SPACING;
      const rod = makeTube([new Vector3(x, -1.15, 0), new Vector3(x, 0.2, 0)], 0.038, rodMat);
      root.add(rod);
      frameParts.push(rod);
      // small top eye linking into ring
      const eye = new Mesh(new TorusGeometry(0.09, 0.028, 10, 20), rodMat.clone());
      eye.position.set(x, 0.22, 0);
      eye.rotation.y = Math.PI / 2;
      root.add(eye);
      frameParts.push(eye);
    }
    controls.target.set(((n - 1) * SPACING) / 2, 0.1, 0);
  }

  function rebuildRings() {
    clearGroup(ringGroup);
    ringViews = [];
    for (let i = 0; i < n; i++) {
      const mat = metalMat(i % 2 === 0 ? '#d8dee6' : '#b7c0ca', 0.9);
      const mesh = new Mesh(new TorusGeometry(0.28, 0.045, 14, 36), mat);
      mesh.userData.ringIndex = i;
      const on = state.on[i];
      mesh.position.set(i * SPACING, on ? 0.15 : 0.95, on ? 0 : 0.4);
      mesh.rotation.x = on ? Math.PI / 2 : Math.PI / 2.4;
      ringGroup.add(mesh);
      ringViews.push({ index: i, mesh, mat });
    }
  }

  const fitView = (): void => {
    const w = Math.max(1, stage.clientWidth);
    const h = Math.max(1, stage.clientHeight);
    camera.aspect = w / h;
    scene.updateMatrixWorld(true);
    const box = new Box3().setFromObject(root);
    if (box.isEmpty()) return;
    const dir = camera.position.clone().sub(controls.target);
    if (dir.lengthSq() < 1e-8) dir.set(0, 2.7, 6.5);
    fitCameraToBounds(camera, controls, box, dir);
  };

  async function animateToggle(index: number, turningOn: boolean): Promise<void> {
    animating = true;
    const view = ringViews.find((v) => v.index === index);
    if (!view) {
      animating = false;
      return;
    }
    const mesh = view.mesh;
    const from = mesh.position.clone();
    const to = new Vector3(index * SPACING, turningOn ? 0.15 : 0.95, turningOn ? 0 : 0.4);
    const mid = from.clone().lerp(to, 0.5);
    mid.y += 0.35;
    mid.z += turningOn ? -0.25 : 0.35;
    const t0 = performance.now();
    const dur = 420;
    await new Promise<void>((resolve) => {
      const step = () => {
        const u = Math.min(1, (performance.now() - t0) / dur);
        const e = u * u * (3 - 2 * u);
        // quadratic bezier
        const p = from.clone().multiplyScalar((1 - e) * (1 - e));
        p.add(mid.clone().multiplyScalar(2 * (1 - e) * e));
        p.add(to.clone().multiplyScalar(e * e));
        mesh.position.copy(p);
        mesh.rotation.x = Math.PI / 2 + (turningOn ? 0 : 0.15) * Math.sin(e * Math.PI);
        if (u < 1) requestAnimationFrame(step);
        else {
          mesh.position.copy(to);
          animating = false;
          resolve();
        }
      };
      requestAnimationFrame(step);
    });
  }

  function stopDemo() {
    if (demoTimer) {
      clearInterval(demoTimer);
      demoTimer = null;
    }
  }

  async function tryToggle(index: number): Promise<boolean> {
    if (animating || solved) return false;
    if (!canToggle(state, index)) {
      // shake + knock
      sound.play('knock', 0.7);
      const view = ringViews.find((v) => v.index === index);
      if (view) {
        const base = view.mesh.position.x;
        const t0 = performance.now();
        await new Promise<void>((resolve) => {
          const shake = () => {
            const u = (performance.now() - t0) / 280;
            view.mesh.position.x = base + Math.sin(u * Math.PI * 8) * 0.06 * (1 - u);
            if (u < 1) requestAnimationFrame(shake);
            else {
              view.mesh.position.x = base;
              resolve();
            }
          };
          requestAnimationFrame(shake);
        });
      }
      return false;
    }
    const prev = cloneState(state);
    const turningOn = !state.on[index];
    toggle(state, index);
    undo.push(prev);
    sound.play('clack', 0.55);
    await animateToggle(index, turningOn);
    if (isCleared(state)) {
      solved = true;
      sound.play('pop', 1);
      stopDemo();
    }
    emit();
    return true;
  }

  function useHint() {
    if (hintsLeft <= 0 || solved || animating) return;
    const m = hintMove(state);
    if (m === null) {
      sound.play('knock', 0.4);
      return;
    }
    hintsLeft--;
    const view = ringViews.find((v) => v.index === m);
    if (view) {
      view.mat.emissive = new Color('#886622');
      view.mat.emissiveIntensity = 0.55;
      setTimeout(() => {
        view.mat.emissiveIntensity = 0;
      }, 700);
    }
    emit();
  }

  function startDemo() {
    stopDemo();
    if (solved) return;
    const path = solveClearFrom(state);
    if (!path || !path.length) return;
    let i = 0;
    const tick = async () => {
      if (i >= path.length || solved) {
        stopDemo();
        return;
      }
      if (animating) return;
      const idx = path[i++];
      await tryToggle(idx);
    };
    demoTimer = setInterval(() => {
      void tick();
    }, Math.max(200, 650 / demoSpeed));
    void tick();
  }

  function mountUi() {
    const optsHtml = def.variants
      .map(
        (v, i) =>
          `<option value="${i}"${i === variantIndex ? ' selected' : ''}>${v.name.zh}（最少 ${v.minMoves}）</option>`,
      )
      .join('');
    ui.innerHTML = `
      <div class="bar">
        <button id="back" type="button" class="back">← 选关</button>
        <div class="title">${def.name.zh}<span>${variant.name.zh}</span></div>
        <div class="stat">步数 <b id="moves">0</b></div>
        <div class="stat">最少 <b>${variant.minMoves}</b></div>
        <div class="stat">在框 <b id="oncnt">0</b></div>
        <button id="hintbtn" type="button">提示 <b id="hintleft">3</b></button>
        <button id="undo" type="button">撤销</button>
        <button id="reset" type="button">重置</button>
        <button id="demo" type="button">自动演示</button>
        <select id="speed" class="layout-sel"><option value="1">×1</option><option value="2">×2</option><option value="4">×4</option></select>
        <select id="layout" class="layout-sel">${optsHtml}</select>
      </div>
      <div class="banner" id="banner" hidden><div class="big">九环俱下</div><div class="small"><span id="bmoves"></span> 步 · 最少 ${variant.minMoves}</div></div>
      ${hudBottomHtml({
        hint: `${def.ruleNote}<br/>${def.countingNote}`,
        credit: `规则与最少步见维基九连环 / Baguenaudier · <a href="${def.sources[0]?.url || '#'}" target="_blank" rel="noopener">参考</a>`,
        tierHtml: `画质 ${preset.tier.toUpperCase()}${source === 'auto' ? ' (auto)' : ''} · auto ${auto}`,
      })}
    `;
    ui.querySelector('#back')!.addEventListener('click', () => {
      stopDemo();
      opts.onBack();
    });
    ui.querySelector('#reset')!.addEventListener('click', () => {
      stopDemo();
      state = createState(n);
      undo.length = 0;
      hintsLeft = 3;
      solved = false;
      rebuildRings();
      emit();
    });
    ui.querySelector('#undo')!.addEventListener('click', () => {
      if (animating) return;
      stopDemo();
      const prev = undo.pop();
      if (!prev) return;
      state = prev;
      solved = false;
      rebuildRings();
      emit();
      sound.play('clack', 0.4);
    });
    ui.querySelector('#hintbtn')!.addEventListener('click', () => useHint());
    ui.querySelector('#demo')!.addEventListener('click', () => startDemo());
    ui.querySelector<HTMLSelectElement>('#speed')!.addEventListener('change', (e) => {
      demoSpeed = Number((e.target as HTMLSelectElement).value) || 1;
      if (demoTimer) startDemo();
    });
    ui.querySelector<HTMLSelectElement>('#layout')!.addEventListener('change', (e) => {
      stopDemo();
      variantIndex = Number((e.target as HTMLSelectElement).value);
      variant = def.variants[variantIndex];
      n = variant.ringCount;
      state = createState(n);
      undo.length = 0;
      hintsLeft = 3;
      solved = false;
      rebuildFrame();
      rebuildRings();
      mountUi();
      fitView();
      emit();
    });
    const refresh = () => {
      (ui.querySelector('#moves') as HTMLElement).textContent = String(state.moveCount);
      (ui.querySelector('#oncnt') as HTMLElement).textContent = String(onCount(state));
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

  rebuildFrame();
  rebuildRings();
  mountUi();
  fitView();

  const onPointerUp = (e: PointerEvent) => {
    if (animating || solved) return;
    const r = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    ray.setFromCamera(pointer, camera);
    const hits = ray.intersectObjects(ringViews.map((v) => v.mesh));
    if (!hits.length) return;
    const idx = hits[0].object.userData.ringIndex as number;
    void tryToggle(idx);
  };
  renderer.domElement.addEventListener('pointerup', onPointerUp);

  const onResize = () => {
    renderer.setSize(stage.clientWidth, stage.clientHeight);
    camera.aspect = stage.clientWidth / Math.max(stage.clientHeight, 1);
    camera.updateProjectionMatrix();
    fitView();
  };
  window.addEventListener('resize', onResize);

  let running = true;
  let raf = 0;
  let firstMarked = false;
  let envTex: import('three').Texture | null = null;
  async function applyEnv(): Promise<void> {
    // Every tier: pre-baked CubeUV studio (no runtime PMREM). Shared 益智铁 helper.
    const { loadIronEnv, IRON_ENV_DEFAULT_INTENSITY } = await import('../ironring/env');
    envTex = await loadIronEnv();
    scene.environment = envTex;
    scene.environmentIntensity = 0;
    await fadeUniform((u) => {
      scene.environmentIntensity = IRON_ENV_DEFAULT_INTENSITY * u;
    });
    markBoot('fullyTextured');
  }
  const frame = () => {
    if (!running) return;
    controls.update();
    renderer.render(scene, camera);
    if (!firstMarked) {
      firstMarked = true;
      markBoot('firstFrame');
      const target = Math.min(window.devicePixelRatio || 1, preset.pixelRatioCap);
      if (renderer.getPixelRatio() < target) {
        renderer.setPixelRatio(target);
        renderer.setSize(stage.clientWidth, stage.clientHeight, false);
      }
      void applyEnv().catch((e) => {
        console.warn('env upgrade failed', e);
        markBoot('fullyTextured');
      });
    }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  (window as unknown as { __game: unknown }).__game = {
    kind: 'jiulianhuan',
    def,
    variant: () => variant.id,
    get state() {
      return { moves: state.moveCount, on: state.on.slice(), solved, onCount: onCount(state) };
    },
    get hintsLeft() {
      return hintsLeft;
    },
    legal: () => legalMoves(state),
    toggle: (i: number) => tryToggle(i),
    useHint: () => useHint(),
    reset: () => ui.querySelector<HTMLButtonElement>('#reset')?.click(),
    undo: () => ui.querySelector<HTMLButtonElement>('#undo')?.click(),
    demo: () => startDemo(),
  };

  return {
    dispose: () => {
      running = false;
      stopDemo();
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      clearUiTheme(ui);
      ui.innerHTML = '';
      envTex?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      delete (window as unknown as { __game?: unknown }).__game;
      document.title = '3D 传统益智 · 选关';
    },
  };
}
