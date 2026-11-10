import {
  ACESFilmicToneMapping,
  AmbientLight,
  Box3,
  Color,
  DirectionalLight,
  Group,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  Sphere,
  Vector3,
  WebGLRenderer,
  SRGBColorSpace,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { gpuString, resolveQuality } from '../quality';
import { Sound } from '../audio/sound';
import type { BootHandles } from '../bootTypes';
import { fadeUniform, markBoot } from '../bootTiming';
import { applyUiTheme, clearUiTheme, hudBottomHtml } from '../ui/hudBottom';
import { makeMetalMaterial, makeWireTube, resampleCenterline } from '../ironring';
import { pieceLocalCenterline, pieceRadius } from './geom';
import {
  applyDragProgress,
  cloneState,
  createState,
  leftPose,
  rightPoseAt,
  resetState,
  type DuckState,
} from './core';

const LEGACY_CAM = { pos: [2.8, 2.4, 6.2] as const, target: [0, 0, 0] as const, fov: 40, min: 3, max: 12 };

function applyPose(g: Group, pose: ReturnType<typeof leftPose>): void {
  g.position.set(pose.position[0], pose.position[1], pose.position[2]);
  g.rotation.set(pose.euler[0], pose.euler[1], pose.euler[2]);
}

export async function bootYuanyang(
  _puzzleId: string,
  stage: HTMLElement,
  ui: HTMLElement,
  opts: { onBack: () => void },
): Promise<BootHandles> {
  document.title = '鸳鸯扣 · Mandarin Duck Buckle';
  applyUiTheme(ui, 'dark');

  const renderer = new WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  const { preset } = resolveQuality(gpuString(renderer.getContext()));
  // pixelRatio comes from the shared quality preset (PRODUCT-76 owns caps). First
  // frame stays at 1; the cap is applied after the first paint (same as Luban).
  renderer.setPixelRatio(1);
  renderer.setSize(stage.clientWidth, stage.clientHeight);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  stage.appendChild(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color('#1a1c22');
  const reviewCam = new URLSearchParams(location.search).has('reviewCam');
  const camera = new PerspectiveCamera(
    reviewCam ? LEGACY_CAM.fov : 34,
    stage.clientWidth / Math.max(stage.clientHeight, 1),
    0.05,
    80,
  );
  if (reviewCam) {
    camera.position.set(...LEGACY_CAM.pos);
  } else {
    camera.position.set(1.55, 0.85, 3.15);
  }
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.minDistance = reviewCam ? LEGACY_CAM.min : 1.4;
  controls.maxDistance = reviewCam ? LEGACY_CAM.max : 10;
  if (reviewCam) controls.target.set(...LEGACY_CAM.target);
  else controls.target.set(0.18, -0.2, 0.05);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;

  scene.add(new AmbientLight(0xb0c4de, 0.28));
  const sun = new DirectionalLight(0xfff5e6, 1.35);
  sun.position.set(4, 8, 5);
  scene.add(sun);
  const fill = new DirectionalLight(0x88aaff, 0.35);
  fill.position.set(-3, 2, -4);
  scene.add(fill);

  // PMREM is deferred until after the first paint so first screen is not blocked
  // on fromScene. Intensity fades in so highlights do not pop.
  let envTex: import('three').Texture | null = null;

  const root = new Group();
  scene.add(root);

  const sampleCount = preset.tier === 'low' ? 128 : preset.tier === 'mid' ? 192 : 256;
  const tubular = preset.tier === 'low' ? 192 : preset.tier === 'mid' ? 256 : 320;
  const radial = preset.tier === 'low' ? 12 : preset.tier === 'mid' ? 16 : 20;
  const local = resampleCenterline(pieceLocalCenterline(), sampleCount);
  const radius = pieceRadius();
  const matL = makeMetalMaterial('#d8dee6', 0.94, 0.17);
  const matR = makeMetalMaterial('#c5ccd4', 0.93, 0.19);
  const leftG = new Group();
  const rightG = new Group();
  leftG.add(makeWireTube(local, radius, matL, tubular, radial));
  rightG.add(makeWireTube(local, radius, matR, tubular, radial));
  root.add(leftG, rightG);

  let state = createState();
  const undo: DuckState[] = [];
  let hintsLeft = 3;
  const sound = new Sound();
  let dragging = false;
  let lastY = 0;
  let hintUntil = 0;
  let raf = 0;
  let disposed = false;

  function syncMeshes(): void {
    applyPose(leftG, leftPose());
    applyPose(rightG, rightPoseAt(state.t));
  }
  syncMeshes();

  const homeBox = new Box3();
  function fitView(): void {
    camera.aspect = stage.clientWidth / Math.max(stage.clientHeight, 1);
    if (reviewCam) {
      camera.updateProjectionMatrix();
      return;
    }
    root.updateWorldMatrix(true, true);
    if (homeBox.isEmpty()) homeBox.expandByObject(root);
    const sphere = homeBox.getBoundingSphere(new Sphere());
    const radius = Math.max(sphere.radius, 0.05) * 1.08;
    const aspect = Math.max(camera.aspect || 1, 0.05);
    const vFov = (camera.fov * Math.PI) / 180;
    const usableY = Math.max(0.45, 1 - 0.14 - 0.22);
    const vFovUse = 2 * Math.atan(Math.tan(vFov / 2) * usableY);
    const hFovUse = 2 * Math.atan(Math.tan(vFov / 2) * aspect * 0.92);
    const dist = radius / Math.sin(Math.min(vFovUse, hFovUse) / 2);
    const dir = camera.position.clone().sub(controls.target);
    if (dir.lengthSq() < 1e-8) dir.set(1.55, 0.85, 3.15).sub(new Vector3(0.18, -0.2, 0.05));
    dir.normalize();
    controls.target.copy(sphere.center);
    camera.position.copy(sphere.center).addScaledVector(dir, dist);
    camera.near = Math.max(0.04, dist - radius * 3);
    camera.far = dist + radius * 6;
    camera.updateProjectionMatrix();
    controls.minDistance = Math.max(0.4, radius * 0.5);
    controls.maxDistance = Math.max(controls.minDistance + 1, dist * 3);
    controls.update();
  }


  function emitUI(): void {
    const hintEl = ui.querySelector('#hintleft');
    if (hintEl) hintEl.textContent = String(hintsLeft);
    const moves = ui.querySelector('#moves');
    if (moves) moves.textContent = String(state.moveCount);
    const status = ui.querySelector('#yy-status');
    if (status) {
      status.textContent = state.solved
        ? '已分开 · Separated'
        : `进度 ${(state.t * 100) | 0}% · 左固定，右从下翻转再上抽`;
    }
    const win = ui.querySelector('#yy-win') as HTMLElement | null;
    if (win) {
      if (state.solved) win.classList.add('is-on');
      else win.classList.remove('is-on');
    }
  }

  ui.innerHTML = `
    <div class="bar">
      <button id="back" type="button" class="back">← 选关</button>
      <div class="title">鸳鸯扣<span>Mandarin Duck Buckle</span></div>
      <div class="stat">步数 Moves <b id="moves">0</b></div>
      <button id="hintbtn" type="button" title="高亮下一步">提示 Hint <b id="hintleft">3</b></button>
      <button id="undo" type="button">撤销</button>
      <button id="reset" type="button">重置</button>
    </div>
    ${hudBottomHtml({
      dark: true,
      messageBlock: '<div id="yy-win" class="yy-win">通关！两扣已分开。可重置再装回（逆向拖）。</div>',
      statusHtml: '',
      hint: '按住右边扣沿解法路径拖动 · 左扣固定<br/>Drag the right buckle along the published path · left stays fixed',
      credit: '造型依据「鸳鸯扣」照片描摹（ESTIMATE 尺寸）· <a href="https://abnormalcube.blogspot.com/2021/12/puzzle-and-perplex-mandarin-duck.html" target="_blank" rel="noopener noreferrer">不正常魔術方塊</a> · 解法 <a href="https://www.douyin.com/shipin/7629890241386383375" target="_blank" rel="noopener noreferrer">抖音益智铁教程</a> · 线径等见代码 ESTIMATE',
    })}
  `;

  ui.querySelector('#back')!.addEventListener('click', () => opts.onBack());
  ui.querySelector('#reset')!.addEventListener('click', () => {
    undo.length = 0;
    state = resetState();
    hintsLeft = 3;
    syncMeshes();
    emitUI();
    sound.play('knock');
  });
  ui.querySelector('#undo')!.addEventListener('click', () => {
    const prev = undo.pop();
    if (!prev) return;
    state = prev;
    syncMeshes();
    emitUI();
  });
  ui.querySelector('#hintbtn')!.addEventListener('click', () => {
    if (hintsLeft <= 0 || state.solved) return;
    hintsLeft--;
    hintUntil = performance.now() + 2500;
    matR.emissive.setRGB(0.55, 0.32, 0.04);
    emitUI();
    sound.play('knock');
  });

  const onPointerDown = (ev: PointerEvent) => {
    if (ev.button !== 0) return;
    dragging = true;
    lastY = ev.clientY;
    controls.enabled = false;
    undo.push(cloneState(state));
    (ev.target as HTMLElement).setPointerCapture?.(ev.pointerId);
  };
  const onPointerMove = (ev: PointerEvent) => {
    if (!dragging) return;
    const dy = lastY - ev.clientY;
    lastY = ev.clientY;
    const dProgress = dy / 280; // ESTIMATE pixels→path sensitivity
    const next = applyDragProgress(state, dProgress);
    if (next.t !== state.t) {
      state = next;
      syncMeshes();
      emitUI();
      if (state.solved) sound.play('pop');
    }
  };
  const onPointerUp = () => {
    dragging = false;
    controls.enabled = true;
  };
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);

  const onResize = () => {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    camera.aspect = w / Math.max(h, 1);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    fitView();
  };
  window.addEventListener('resize', onResize);

  let firstMarked = false;
  const raiseBacking = () => {
    const target = Math.min(window.devicePixelRatio || 1, preset.pixelRatioCap);
    if (renderer.getPixelRatio() < target) {
      renderer.setPixelRatio(target);
      renderer.setSize(stage.clientWidth, stage.clientHeight, false);
    }
  };
  async function applyEnv(): Promise<void> {
    if (preset.pmremEnv) {
      const { RoomEnvironment } = await import('three/examples/jsm/environments/RoomEnvironment.js');
      const room = new RoomEnvironment();
      const pmrem = new PMREMGenerator(renderer);
      const tex = pmrem.fromScene(room, 0.04).texture;
      envTex = tex;
      scene.environment = tex;
      scene.environmentIntensity = 0;
      room.dispose();
      pmrem.dispose();
      await fadeUniform((u) => {
        scene.environmentIntensity = 1.05 * u;
      });
    } else {
      // Low tier: tiny pre-baked CubeUV studio. No runtime PMREM
      // (fromScene is ~2.7s on software GL). Shared 益智铁 helper.
      const { loadIronEnv, IRON_ENV_DEFAULT_INTENSITY } = await import('../ironring/env');
      envTex = await loadIronEnv();
      scene.environment = envTex;
      scene.environmentIntensity = 0;
      await fadeUniform((u) => {
        scene.environmentIntensity = IRON_ENV_DEFAULT_INTENSITY * u;
      });
    }
    markBoot('fullyTextured');
  }
  const tick = () => {
    if (disposed) return;
    if (performance.now() > hintUntil) matR.emissive.setRGB(0, 0, 0);
    controls.update();
    renderer.render(scene, camera);
    if (!firstMarked) {
      firstMarked = true;
      markBoot('firstFrame');
      raiseBacking();
      void applyEnv().catch((e) => {
        console.warn('env upgrade failed', e);
        markBoot('fullyTextured');
      });
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  emitUI();
  onResize();

  return {
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      envTex?.dispose();
      renderer.dispose();
      stage.innerHTML = '';
      clearUiTheme(ui);
      ui.innerHTML = '';
    },
  } as BootHandles;
}
