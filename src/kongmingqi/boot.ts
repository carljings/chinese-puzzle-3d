import {
  AmbientLight,
  BoxGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  Raycaster,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
  Box3,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { gpuString, resolveQuality } from '../quality';
import { Sound } from '../audio/sound';
import { stickTint } from '../render/stickTint';
import type { BootHandles } from '../bootTypes';
import raw from '../data/kongmingqi.json';
import type { BoardDef, KongmingDef } from './types';
import {
  applyMove,
  buildMoveTable,
  cloneState,
  createState,
  findMove,
  hasAnyMove,
  isOccupied,
  isWon,
  legalMoves,
} from './core';
import { hintMove, validateBoard } from './solve';
import { hudBottomHtml } from '../ui/hudBottom';
import { fitCameraToBounds } from '../render/scene';
import { fadeUniform, markBoot } from '../bootTiming';

const CELL = 1.05;

function holeWorld(board: BoardDef, holeId: number): Vector3 {
  const h = board.holes[holeId];
  const xs = board.holes.map((q) => q.x);
  const ys = board.holes.map((q) => q.y);
  const midX = (Math.min(...xs) + Math.max(...xs)) / 2;
  const midY = (Math.min(...ys) + Math.max(...ys)) / 2;
  return new Vector3((h.x - midX) * CELL, 0.38, (h.y - midY) * CELL);
}

export async function bootKongming(
  _puzzleId: string,
  stage: HTMLElement,
  ui: HTMLElement,
  opts: { onBack: () => void },
): Promise<BootHandles> {
  const def = raw as KongmingDef;
  document.title = `${def.name.zh} · ${def.name.en}`;
  let boardIndex = 0;
  let board: BoardDef = def.boards[boardIndex];
  validateBoard(board);
  let table = buildMoveTable(board.holes);

  const renderer = new WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  const { preset, source, auto } = resolveQuality(gpuString(renderer.getContext()));
  renderer.setPixelRatio(1);
  renderer.setSize(stage.clientWidth, stage.clientHeight);
  renderer.outputColorSpace = SRGBColorSpace;
  stage.appendChild(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color('#efe6d6');
  const camera = new PerspectiveCamera(42, stage.clientWidth / stage.clientHeight, 0.1, 100);
  camera.position.set(0, 13.5, 9.5);
  camera.lookAt(0, 0, 0);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.minDistance = 8;
  controls.maxDistance = 22;
  controls.maxPolarAngle = Math.PI / 2.15;
  controls.target.set(0, 0, 0);

  scene.add(new AmbientLight(0xfff6e8, 0.85));
  const sun = new DirectionalLight(0xfff3e2, 1.55);
  sun.position.set(5, 12, 6);
  scene.add(sun);

  type WoodMod = typeof import('../render/woodMaterial');
  let tex: Awaited<ReturnType<WoodMod['loadWoodTextures']>> | null = null;
  let createWoodMaterial: WoodMod['createWoodMaterial'] | null = null;
  let woodFade = 0;

  const boardGroup = new Group();
  scene.add(boardGroup);
  const pegGroup = new Group();
  scene.add(pegGroup);

  // One InstancedMesh for pegs and one for holes (33–37 draws -> 2), shared
  // geometries. Low tier uses a cheap shared MeshStandardMaterial on pegs
  // (wood shading cost is the first cut when FPS is short). Mid/high keep a
  // single shared wood material on the pegs plus a wood tray.
  const lowTier = preset.tier === 'low';
  const dummy = new Object3D();
  const pegGeo = new SphereGeometry(0.34, lowTier ? 16 : 20, lowTier ? 12 : 16);
  const holeGeo = new CylinderGeometry(0.36, 0.32, 0.1, lowTier ? 12 : 18);
  {
    const nVert = pegGeo.attributes.position.count;
    pegGeo.setAttribute('ao', new Float32BufferAttribute(new Float32Array(nVert).fill(1), 1));
  }
  const holeColor = new Color('#3a2416');
  const holeFlashColor = new Color('#e8b86d');
  const pegTint = new Color('#c47a3a');
  const trayPlain = new Color('#6b4a2e');
  let trayMesh: Mesh | null = null;
  let holeMesh: InstancedMesh | null = null;
  let pegMesh: InstancedMesh | null = null;
  let holeIds: number[] = [];
  let pegIds: number[] = [];
  let holeMat = new MeshStandardMaterial({ color: holeColor, roughness: 0.95 });
  let pegMat = new MeshStandardMaterial({ color: pegTint, roughness: 0.45, metalness: 0.05 });
  const selectedPeg = new Mesh(
    pegGeo,
    new MeshStandardMaterial({
      color: pegTint,
      roughness: 0.45,
      metalness: 0.05,
      emissive: new Color('#5a3010'),
      emissiveIntensity: 0.35,
    }),
  );
  selectedPeg.visible = false;
  selectedPeg.scale.setScalar(1.15);
  pegGroup.add(selectedPeg);
  let holeFlashTimer = 0;

  let state = createState(board);
  const undo: ReturnType<typeof cloneState>[] = [];
  let hintsLeft = 3;
  let solved = false;
  let stuck = false;
  let selected: number | null = null;
  let titleExtra = '';
  const sound = new Sound();
  const listeners: Array<() => void> = [];
  const emit = () => listeners.forEach((f) => f());
  const ray = new Raycaster();
  const pointer = new Vector2();

  function boardSpan() {
    const xs = board.holes.map((q) => q.x);
    const ys = board.holes.map((q) => q.y);
    return {
      w: (Math.max(...xs) - Math.min(...xs) + 1.6) * CELL,
      d: (Math.max(...ys) - Math.min(...ys) + 1.6) * CELL,
    };
  }

  function rebuildBoardMesh() {
    if (trayMesh) {
      boardGroup.remove(trayMesh);
      trayMesh.geometry.dispose();
      (trayMesh.material as MeshStandardMaterial).dispose();
      trayMesh = null;
    }
    if (holeMesh) {
      boardGroup.remove(holeMesh);
      holeMesh = null;
    }
    const { w, d } = boardSpan();
    const geo = new BoxGeometry(w, 0.35, d);
    const nVert = geo.attributes.position.count;
    geo.setAttribute('ao', new Float32BufferAttribute(new Float32Array(nVert).fill(1), 1));
    trayMesh = new Mesh(geo, new MeshStandardMaterial({ color: trayPlain, roughness: 0.85 }));
    trayMesh.position.y = -0.05;
    boardGroup.add(trayMesh);

    holeIds = board.holes.map((h) => h.id);
    holeMesh = new InstancedMesh(holeGeo, holeMat, Math.max(1, holeIds.length));
    holeMesh.count = holeIds.length;
    holeMesh.instanceMatrix.setUsage(DynamicDrawUsage);
    holeIds.forEach((id, i) => {
      const p = holeWorld(board, id);
      dummy.position.set(p.x, 0.12, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      holeMesh!.setMatrixAt(i, dummy.matrix);
      holeMesh!.setColorAt(i, holeColor);
    });
    holeMesh.instanceMatrix.needsUpdate = true;
    if (holeMesh.instanceColor) holeMesh.instanceColor.needsUpdate = true;
    boardGroup.add(holeMesh);
  }

  function rebuildPegs() {
    if (pegMesh) {
      pegGroup.remove(pegMesh);
      pegMesh = null;
    }
    pegIds = board.holes.filter((h) => isOccupied(state, h.id)).map((h) => h.id);
    if (pegIds.length) {
      pegMesh = new InstancedMesh(pegGeo, pegMat, pegIds.length);
      pegMesh.instanceMatrix.setUsage(DynamicDrawUsage);
      pegIds.forEach((id, i) => {
        dummy.position.copy(holeWorld(board, id));
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        pegMesh!.setMatrixAt(i, dummy.matrix);
        pegMesh!.setColorAt(i, stickTint('#c47a3a', id));
      });
      pegMesh.instanceMatrix.needsUpdate = true;
      if (pegMesh.instanceColor) pegMesh.instanceColor.needsUpdate = true;
      pegGroup.add(pegMesh);
    }
    syncSelection();
  }

  function applyWoodInPlace(): void {
    if (!tex || !trayMesh || !createWoodMaterial) return;
    const nextTray = createWoodMaterial(preset, tex, {
      longAxis: 0,
      tint: stickTint('#6b4a2e', 1),
      offset: new Vector3(0.12, 0.21, 0.07),
    });
    const tw = nextTray.userData.wood;
    if (tw) {
      tw.uFade.value = woodFade;
      tw.uPlain.value.set(trayPlain.r, trayPlain.g, trayPlain.b);
    }
    (trayMesh.material as MeshStandardMaterial).dispose();
    trayMesh.material = nextTray;
    // Mid/high: one shared wood material on all pegs (instanceColor keeps per-peg tint).
    // Low: keep the cheap standard material — cutting wood shader cost is the first FPS lever.
    if (!lowTier) {
      const nextPeg = createWoodMaterial(preset, tex, {
        longAxis: 1,
        tint: stickTint('#c47a3a', 0),
        offset: new Vector3(0.13, 0.07, 0.09),
      });
      const pw = nextPeg.userData.wood;
      if (pw) {
        pw.uFade.value = woodFade;
        pw.uPlain.value.set(pegTint.r, pegTint.g, pegTint.b);
      }
      if (pegMesh) pegMesh.material = nextPeg;
      pegMat.dispose();
      pegMat = nextPeg;
    }
  }

  function setWoodFade(u: number): void {
    woodFade = u;
    const tw = trayMesh && (trayMesh.material as MeshStandardMaterial).userData?.wood;
    if (tw) tw.uFade.value = u;
    const pw = pegMat.userData?.wood;
    if (pw) pw.uFade.value = u;
  }

  function syncSelection() {
    if (pegMesh) {
      pegIds.forEach((id, i) => {
        dummy.position.copy(holeWorld(board, id));
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(id === selected ? 0.001 : 1);
        dummy.updateMatrix();
        pegMesh!.setMatrixAt(i, dummy.matrix);
      });
      pegMesh.instanceMatrix.needsUpdate = true;
    }
    if (selected != null && isOccupied(state, selected)) {
      selectedPeg.position.copy(holeWorld(board, selected));
      selectedPeg.visible = true;
    } else {
      selectedPeg.visible = false;
    }
  }

  function refreshOutcome() {
    solved = isWon(state, board, false);
    stuck = !solved && !hasAnyMove(state, table);
    if (solved) {
      if (isWon(state, board, true)) {
        titleExtra = board.goalIsBoardCenter === false ? `目标孔 ${board.holes[board.goalCenter].label}` : '中心称霸';
      } else {
        titleExtra = '一子通关';
      }
      sound.play('pop', 1);
    }
  }

  function tryJump(from: number, to: number): boolean {
    const m = findMove(table, from, to);
    if (!m) {
      sound.play('knock', 0.45);
      return false;
    }
    const prev = cloneState(state);
    if (!applyMove(state, m)) {
      sound.play('knock', 0.45);
      return false;
    }
    undo.push(prev);
    selected = null;
    sound.play('clack', 0.45);
    rebuildPegs();
    refreshOutcome();
    emit();
    return true;
  }

  function useHint() {
    if (hintsLeft <= 0 || solved) return;
    const m = hintMove(board, table, state);
    if (!m) {
      sound.play('knock', 0.4);
      return;
    }
    hintsLeft--;
    selected = m.from;
    syncSelection();
    // flash destination dent (instance color, shared hole material)
    if (holeMesh) {
      const idx = holeIds.indexOf(m.to);
      if (idx >= 0) {
        holeMesh.setColorAt(idx, holeFlashColor);
        if (holeMesh.instanceColor) holeMesh.instanceColor.needsUpdate = true;
        if (holeFlashTimer) window.clearTimeout(holeFlashTimer);
        holeFlashTimer = window.setTimeout(() => {
          if (!holeMesh) return;
          holeMesh.setColorAt(idx, holeColor);
          if (holeMesh.instanceColor) holeMesh.instanceColor.needsUpdate = true;
          holeFlashTimer = 0;
        }, 600);
      }
    }
    emit();
  }

  function mountUi() {
    const boardOpts = def.boards
      .map(
        (b, i) =>
          `<option value="${i}"${i === boardIndex ? ' selected' : ''}>${b.name.zh}</option>`,
      )
      .join('');
    ui.innerHTML = `
      <div class="bar">
        <button id="back" type="button" class="back">← 选关</button>
        <div class="title">${def.name.zh}<span>${board.name.zh}</span></div>
        <div class="stat">步数 <b id="moves">0</b></div>
        <div class="stat">剩余 <b id="pegs">0</b></div>
        <div class="stat">目标 <b id="goalhole"></b></div>
        <button id="hintbtn" type="button">提示 <b id="hintleft">3</b></button>
        <button id="undo" type="button">撤销</button>
        <button id="reset" type="button">重置</button>
        <select id="layout" class="layout-sel">${boardOpts}</select>
      </div>
      <div class="banner" id="banner" hidden><div class="big" id="btitle">通关</div><div class="small"><span id="bmoves"></span> 步 · 剩 1 子</div></div>
      ${hudBottomHtml({
        hint: '点选棋子再点空位跳吃 · 正交跳过邻子 · 剩一子通关；目标孔见界面（法式盘不在正中心）',
        credit: `盘型出处见数据文件 · <a href="${board.sources[0]?.url || '#'}" target="_blank" rel="noopener">参考</a>${board.goalIsBoardCenter === false ? ' · 法式开局非整盘中心空（中心空无解）' : ''}`,
        tierHtml: `画质 ${preset.tier.toUpperCase()}${source === 'auto' ? ' (auto)' : ''} · auto ${auto}`,
      })}
    `;
    ui.querySelector('#back')!.addEventListener('click', () => opts.onBack());
    ui.querySelector('#reset')!.addEventListener('click', () => {
      state = createState(board);
      undo.length = 0;
      hintsLeft = 3;
      solved = false;
      stuck = false;
      selected = null;
      titleExtra = '';
      rebuildPegs();
      emit();
    });
    ui.querySelector('#undo')!.addEventListener('click', () => {
      const prev = undo.pop();
      if (!prev) return;
      state = prev;
      solved = false;
      stuck = false;
      selected = null;
      titleExtra = '';
      rebuildPegs();
      emit();
      sound.play('clack', 0.4);
    });
    ui.querySelector('#hintbtn')!.addEventListener('click', () => useHint());
    ui.querySelector<HTMLSelectElement>('#layout')!.addEventListener('change', (e) => {
      boardIndex = Number((e.target as HTMLSelectElement).value);
      board = def.boards[boardIndex];
      validateBoard(board);
      table = buildMoveTable(board.holes);
      state = createState(board);
      undo.length = 0;
      hintsLeft = 3;
      solved = false;
      stuck = false;
      selected = null;
      titleExtra = '';
      rebuildBoardMesh();
      rebuildPegs();
      mountUi();
      fitView();
      emit();
    });
    const refresh = () => {
      (ui.querySelector('#moves') as HTMLElement).textContent = String(state.moveCount);
      (ui.querySelector('#pegs') as HTMLElement).textContent = String(state.pegs);
      const goalEl = ui.querySelector('#goalhole') as HTMLElement | null;
      if (goalEl) {
        const g = board.holes[board.goalCenter];
        goalEl.textContent = board.goalIsBoardCenter === false ? `${g.label}（非中心）` : `${g.label}·中心`;
      }
      (ui.querySelector('#hintleft') as HTMLElement).textContent = String(hintsLeft);
      const btn = ui.querySelector<HTMLButtonElement>('#hintbtn')!;
      btn.disabled = hintsLeft <= 0 || solved;
      const banner = ui.querySelector<HTMLElement>('#banner')!;
      banner.hidden = !(solved || stuck);
      if (solved) {
        (ui.querySelector('#btitle') as HTMLElement).textContent = titleExtra || '一子通关';
        (ui.querySelector('#bmoves') as HTMLElement).textContent = String(state.moveCount);
      } else if (stuck) {
        (ui.querySelector('#btitle') as HTMLElement).textContent = '无子可跳';
        (ui.querySelector('#bmoves') as HTMLElement).textContent = String(state.moveCount);
      }
    };
    listeners.length = 0;
    listeners.push(refresh);
    refresh();
  }


  const fitView = (): void => {
    const w = Math.max(1, stage.clientWidth);
    const h = Math.max(1, stage.clientHeight);
    camera.aspect = w / h;
    scene.updateMatrixWorld(true);
    const box = new Box3();
    box.expandByObject(boardGroup);
    box.expandByObject(pegGroup);
    if (box.isEmpty()) return;
    const dir = camera.position.clone().sub(controls.target);
    if (dir.lengthSq() < 1e-8) dir.set(0, 13.5, 9.5);
    fitCameraToBounds(camera, controls, box, dir);
  };

  rebuildBoardMesh();
  rebuildPegs();
  mountUi();
  fitView();

  function setPointer(e: PointerEvent) {
    const r = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
  }

  const onPointerUp = (e: PointerEvent) => {
    if (solved) return;
    setPointer(e);
    ray.setFromCamera(pointer, camera);
    if (pegMesh) {
      const pegHits = ray.intersectObject(pegMesh);
      if (pegHits.length && pegHits[0].instanceId != null) {
        const id = pegIds[pegHits[0].instanceId];
        if (selected !== null && selected !== id) {
          selected = id;
          syncSelection();
          return;
        }
        selected = selected === id ? null : id;
        syncSelection();
        sound.play('clack', 0.25);
        return;
      }
    }
    if (holeMesh && selected !== null) {
      const holeHits = ray.intersectObject(holeMesh);
      if (holeHits.length && holeHits[0].instanceId != null) {
        const to = holeIds[holeHits[0].instanceId];
        tryJump(selected, to);
      }
    }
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
  const raiseBacking = () => {
    const target = Math.min(window.devicePixelRatio || 1, preset.pixelRatioCap);
    if (renderer.getPixelRatio() < target) {
      renderer.setPixelRatio(target);
      renderer.setSize(stage.clientWidth, stage.clientHeight, false);
    }
  };
  async function upgradeLook(): Promise<void> {
    try {
      const wood = await import('../render/woodMaterial');
      tex = await wood.loadWoodTextures(preset, renderer.capabilities.getMaxAnisotropy());
      createWoodMaterial = wood.createWoodMaterial;
    } catch (e) {
      console.warn('wood textures unavailable', e);
      markBoot('fullyTextured');
      return;
    }
    woodFade = 0;
    applyWoodInPlace();
    try {
      if (renderer.extensions.has('KHR_parallel_shader_compile')) await renderer.compileAsync(scene, camera);
      else renderer.compile(scene, camera);
    } catch {
      /* compile on first draw */
    }
    await fadeUniform((u) => setWoodFade(u));
    markBoot('fullyTextured');
  }
  const frame = () => {
    if (!running) return;
    controls.update();
    renderer.render(scene, camera);
    if (!firstMarked) {
      firstMarked = true;
      markBoot('firstFrame');
      raiseBacking();
      void upgradeLook();
    }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  (window as unknown as { __game: unknown }).__game = {
    kind: 'kongmingqi',
    def,
    board: () => board.id,
    get state() {
      return {
        moves: state.moveCount,
        pegs: state.pegs,
        solved,
        stuck,
        occupied: board.holes.filter((h) => isOccupied(state, h.id)).map((h) => h.id),
      };
    },
    get hintsLeft() {
      return hintsLeft;
    },
    useHint: () => useHint(),
    reset: () => ui.querySelector<HTMLButtonElement>('#reset')?.click(),
    undo: () => ui.querySelector<HTMLButtonElement>('#undo')?.click(),
    jump: (from: number, to: number) => tryJump(from, to),
    legal: () => legalMoves(state, table),
    quality: preset.tier,
    select: (id: number | null) => {
      selected = id;
      syncSelection();
    },
  };

  return {
    dispose: () => {
      running = false;
      cancelAnimationFrame(raf);
      if (holeFlashTimer) window.clearTimeout(holeFlashTimer);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      ui.innerHTML = '';
      pegGeo.dispose();
      holeGeo.dispose();
      pegMat.dispose();
      holeMat.dispose();
      (selectedPeg.material as MeshStandardMaterial).dispose();
      renderer.dispose();
      renderer.domElement.remove();
      delete (window as unknown as { __game?: unknown }).__game;
      document.title = '3D 传统益智 · 选关';
    },
  };
}
