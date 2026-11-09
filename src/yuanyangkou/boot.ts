import {
  AmbientLight,
  Color,
  DirectionalLight,
  Group,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
  SRGBColorSpace,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { gpuString, resolveQuality } from '../quality';
import { Sound } from '../audio/sound';
import type { BootHandles } from '../bootGame';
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

  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  const { preset } = resolveQuality(gpuString(renderer.getContext()));
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, preset.pixelRatioCap));
  renderer.setSize(stage.clientWidth, stage.clientHeight);
  renderer.outputColorSpace = SRGBColorSpace;
  stage.appendChild(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color('#1a1c22');
  const camera = new PerspectiveCamera(40, stage.clientWidth / stage.clientHeight, 0.05, 80);
  camera.position.set(2.8, 2.4, 6.2);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.minDistance = 3;
  controls.maxDistance = 12;
  controls.target.set(0, 0, 0);

  scene.add(new AmbientLight(0xb0c4de, 0.55));
  const sun = new DirectionalLight(0xfff5e6, 1.7);
  sun.position.set(4, 8, 5);
  scene.add(sun);
  const fill = new DirectionalLight(0x88aaff, 0.4);
  fill.position.set(-3, 2, -4);
  scene.add(fill);

  const root = new Group();
  scene.add(root);

  const local = resampleCenterline(pieceLocalCenterline(), 48);
  const radius = pieceRadius();
  const matL = makeMetalMaterial('#d2d8e0', 0.93, 0.26);
  const matR = makeMetalMaterial('#b8c0ca', 0.9, 0.3);
  const leftG = new Group();
  const rightG = new Group();
  leftG.add(makeWireTube(local, radius, matL, 72, 10));
  rightG.add(makeWireTube(local, radius, matR, 72, 10));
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
    if (win) win.style.display = state.solved ? 'block' : 'none';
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
    <div class="hint" id="hint">按住右边扣沿解法路径拖动 · 左扣固定<br/>Drag the right buckle along the published path · left stays fixed</div>
    <div id="yy-status" style="position:absolute;left:12px;bottom:48px;color:#ddd;font-size:13px;text-shadow:0 1px 2px #000"></div>
    <div id="yy-win" style="display:none;position:absolute;inset:auto 12px 80px 12px;padding:12px;background:#1e2a1e;color:#cfe8cf;border-radius:8px;">通关！两扣已分开。可重置再装回（逆向拖）。</div>
    <div class="credit" id="credit">
      造型依据「鸳鸯扣」照片描摹（ESTIMATE 尺寸）·
      <a href="https://abnormalcube.blogspot.com/2021/12/puzzle-and-perplex-mandarin-duck.html" target="_blank" rel="noopener noreferrer">不正常魔術方塊</a>
      · 解法
      <a href="https://www.douyin.com/shipin/7629890241386383375" target="_blank" rel="noopener noreferrer">抖音益智铁教程</a>
      · 线径等见代码 ESTIMATE
    </div>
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
    // nudge progress slightly along solution as a visual hint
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
    const dy = lastY - ev.clientY; // drag up → increase t (pull out)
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
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  window.addEventListener('resize', onResize);

  const tick = () => {
    if (disposed) return;
    if (performance.now() > hintUntil) matR.emissive.setRGB(0, 0, 0);
    controls.update();
    renderer.render(scene, camera);
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  emitUI();

  return {
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.dispose();
      stage.innerHTML = '';
      ui.innerHTML = '';
      // Sound has no dispose
    },
  } as BootHandles;
}
