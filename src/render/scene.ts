import {
  ACESFilmicToneMapping,
  Box3,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  LinearSRGBColorSpace,
  Mesh,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShadowMaterial,
  Sphere,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { AXES, type PuzzleState } from '../core/puzzle';
import type { PuzzleDef } from '../core/types';
import type { QualityPreset } from '../quality';
import type { ContactShadow } from './contactShadow';
import type { FinaleFx } from './finale';
import { buildPieceGeometry } from './pieceGeometry';
import type { PostChain } from './post';

export const DEFAULT_CAMERA = new Vector3(9.5, 9, 12.5);
export const DEFAULT_TARGET = new Vector3(0, 0, 0);
/** Lowest point of the assembled lock is y = -3; the floor sits just below it. */
export const GROUND_Y = -3.06;
const PAPER = new Color('#efe6d6');
/** Linear colour that lands on PAPER after ACES (used when tone mapping runs in the output pass). */
const PAPER_PRE_ACES = new Color().setRGB(1.615, 1.118, 0.642, LinearSRGBColorSpace);

export interface PieceView {
  index: number;
  group: Group;
  mesh: Mesh;
  material: MeshStandardMaterial;
  baseColor: Color;
  /** Current animated position (grid units). */
  pos: Vector3;
  /** Target position (grid units). */
  target: Vector3;
  /** Bounce animation: direction and remaining time. */
  bounceDir: Vector3;
  bounceT: number;
}

export interface SceneStats {
  firstFrameAt: number;
  assetsReadyAt: number;
  postReadyAt: number;
  baked: boolean[];
  triangles: number[];
  textureSize: number;
}

export interface SceneHandles {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  controls: OrbitControls;
  views: PieceView[];
  unit: number;
  /** Created by upgrade() (lazy chunk); null until then. */
  contact: ContactShadow | null;
  fx: FinaleFx | null;
  stats: SceneStats;
  /** Screen shake: remaining time (s) and amplitude (world units). */
  shake: { t: number; dur: number; amp: number };
  /** Render one frame (contact shadow if dirty, post chain if loaded, camera shake). */
  render(dt: number): void;
  /** Load baked meshes, wood textures, environment and (mid/high) the post chain. */
  upgrade(): Promise<void>;
  /** Refit camera so the assembled model is fully visible (HUD-aware, portrait + landscape). */
  fitView(): void;
  dispose(): void;
}

export function createScene(container: HTMLElement, def: PuzzleDef, state: PuzzleState, q: QualityPreset, renderer?: WebGLRenderer): SceneHandles {
  renderer ??= new WebGLRenderer({ antialias: q.antialias, powerPreference: 'high-performance' });
  // First paint at 1x so the first WebGL frame matches V1.0's pixel budget (Slow 4G first-screen
  // budget is tight). main.ts raises this to min(devicePixelRatio, cap) right after that frame;
  // gameplay (and the tester's sharpness complaint) then runs at 1.5 / 2.
  renderer.setPixelRatio(1);
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = q.shadowMapSize > 0;
  renderer.shadowMap.type = PCFSoftShadowMap;
  if (!renderer.domElement.parentElement) container.appendChild(renderer.domElement);

  const scene = new Scene();
  scene.background = PAPER.clone();

  const camera = new PerspectiveCamera(40, container.clientWidth / container.clientHeight, 0.1, 200);
  camera.position.copy(DEFAULT_CAMERA);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(DEFAULT_TARGET);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.enablePan = false;
  controls.minDistance = 6;
  controls.maxDistance = 45;
  controls.update();

  // First-frame lighting (replaced by the environment once upgrade() runs).
  const hemi = new HemisphereLight('#fff6e8', '#6b5440', 1.6);
  scene.add(hemi);
  const sun = new DirectionalLight('#fff3e2', 2.2);
  sun.position.set(6, 14, 8);
  scene.add(sun);
  if (q.shadowMapSize > 0) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
    sun.shadow.radius = 4;
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -10;
    sc.right = sc.top = 10;
    sc.near = 2;
    sc.far = 40;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    const ground = new Mesh(new PlaneGeometry(60, 60), new ShadowMaterial({ opacity: 0.2 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = GROUND_Y * def.unit - 0.002;
    ground.receiveShadow = true;
    scene.add(ground);
  }

  const unit = def.unit;
  const views: PieceView[] = def.pieces.map((p, i) => {
    const geom = buildPieceGeometry(state.pieces[i], unit, AXES[p.axis]);
    // flat first-frame material: no textures, compiles fast
    const material = new MeshStandardMaterial({ color: p.tone, roughness: 0.7, metalness: 0 });
    const mesh = new Mesh(geom, material);
    mesh.castShadow = mesh.receiveShadow = q.shadowMapSize > 0;
    mesh.layers.enable(1); // ContactShadow.LAYER: objects that cast the contact shadow
    mesh.userData.pieceIndex = i;
    const group = new Group();
    group.add(mesh);
    const pos = new Vector3(state.offsets[i * 3], state.offsets[i * 3 + 1], state.offsets[i * 3 + 2]);
    group.position.copy(pos).multiplyScalar(unit);
    scene.add(group);
    return { index: i, group, mesh, material, baseColor: new Color(p.tone), pos, target: pos.clone(), bounceDir: new Vector3(), bounceT: 0 };
  });

  const stats: SceneStats = {
    firstFrameAt: 0,
    assetsReadyAt: 0,
    postReadyAt: 0,
    baked: views.map(() => false),
    triangles: views.map((v) => (v.mesh.geometry.index ? v.mesh.geometry.index.count / 3 : 0)),
    textureSize: q.textureSize,
  };
  let post: PostChain | null = null;
  const shake = { t: 0, dur: 0.3, amp: 0 };
  const shakeOff = new Vector3();

  const homeBox = new Box3();
  const fitView = (): void => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    camera.aspect = w / h;
    scene.updateMatrixWorld(true);
    if (homeBox.isEmpty()) {
      for (const v of views) homeBox.expandByObject(v.group);
    }
    const dir = camera.position.clone().sub(controls.target);
    fitCameraToBounds(camera, controls, homeBox, dir);
  };

  const onResize = () => {
    renderer!.setSize(container.clientWidth, container.clientHeight);
    camera.aspect = container.clientWidth / Math.max(container.clientHeight, 1);
    camera.updateProjectionMatrix();
    post?.setSize(container.clientWidth, container.clientHeight);
    fitView();
  };
  window.addEventListener('resize', onResize);
  fitView();

  async function upgrade(): Promise<void> {
    // everything needed only for the full look lives in a lazy chunk, keeping the first frame light
    const { applyUpgrade } = await import('./upgrade');
    const extras = await applyUpgrade({ renderer: renderer!, scene, camera, container, def, q, views, stats, hemi, sun, unit });
    handles.contact = extras.contact;
    handles.fx = extras.fx;
    if (q.ao > 0 || q.bloom || q.dof || q.smaa) {
      const { createPost } = await import('./post');
      post = createPost(renderer!, scene, camera, q);
      post.setSize(container.clientWidth, container.clientHeight);
      scene.background = PAPER_PRE_ACES.clone();
      stats.postReadyAt = performance.now();
    }
  }

  const handles: SceneHandles = {
    renderer,
    scene,
    camera,
    controls,
    views,
    unit,
    contact: null,
    fx: null,
    stats,
    shake,
    upgrade,
    fitView,
    render(dt: number) {
      const r = renderer!;
      const { contact, fx } = handles;
      fx?.update(dt);
      if (shake.t > 0) {
        shake.t = Math.max(0, shake.t - dt);
        const k = (shake.t / shake.dur) ** 2 * shake.amp;
        shakeOff.set((Math.random() - 0.5) * 2 * k, (Math.random() - 0.5) * 2 * k, (Math.random() - 0.5) * 2 * k);
        camera.position.add(shakeOff);
      } else shakeOff.set(0, 0, 0);
      contact?.update(r, scene, dt);
      if (post) {
        post.setFlash(fx ? fx.flash : 0);
        post.setFocus(camera.position.distanceTo(controls.target));
        post.render(dt);
      } else r.render(scene, camera);
      camera.position.sub(shakeOff);
      if (!stats.firstFrameAt) stats.firstFrameAt = performance.now();
    },
    dispose() {
      window.removeEventListener('resize', onResize);
      renderer!.dispose();
    },
  };
  return handles;
}

/**
 * Distance that places `box` fully inside the camera frustum, leaving
 * vertical room for the top bar and bottom HUD (portrait and landscape).
 */
export function distanceToFitBox(camera: PerspectiveCamera, box: Box3): number {
  const sphere = new Sphere();
  box.getBoundingSphere(sphere);
  const padding = 1.14;
  const radius = Math.max(sphere.radius, 0.05) * padding;
  const aspect = Math.max(camera.aspect || 1, 0.05);
  const vFov = (camera.fov * Math.PI) / 180;
  const usableY = Math.max(0.45, 1 - 0.16 - 0.22);
  const vFovUse = 2 * Math.atan(Math.tan(vFov / 2) * usableY);
  const hFovUse = 2 * Math.atan(Math.tan(vFov / 2) * aspect * 0.9);
  const half = Math.min(vFovUse, hFovUse) / 2;
  return radius / Math.sin(half);
}

/** Fit camera + orbit target so the assembled model is fully visible. */
export function fitCameraToBounds(
  camera: PerspectiveCamera,
  controls: OrbitControls,
  box: Box3,
  direction?: Vector3,
): void {
  const sphere = new Sphere();
  box.getBoundingSphere(sphere);
  const radius = Math.max(sphere.radius, 0.05) * 1.14;
  const dist = distanceToFitBox(camera, box);
  const dir = (direction ?? camera.position.clone().sub(controls.target)).clone();
  if (dir.lengthSq() < 1e-8) dir.copy(DEFAULT_CAMERA).sub(DEFAULT_TARGET);
  dir.normalize();
  controls.target.copy(sphere.center);
  camera.position.copy(sphere.center).addScaledVector(dir, dist);
  camera.near = Math.max(0.05, dist - radius * 3);
  camera.far = dist + radius * 6;
  camera.updateProjectionMatrix();
  controls.minDistance = Math.max(0.5, radius * 0.55);
  controls.maxDistance = Math.max(controls.minDistance + 1, dist * 3);
  controls.update();
}

/** Fallback aspect scaler when no bounding box is available. Prefer fitCameraToBounds. */
export function fitCameraToAspect(camera: PerspectiveCamera): void {
  const aspect = camera.aspect || 1;
  const k = aspect < 1 ? 1 / Math.max(aspect, 0.45) ** 0.85 : 1;
  camera.position.copy(DEFAULT_CAMERA).multiplyScalar(k);
  camera.updateProjectionMatrix();
}
