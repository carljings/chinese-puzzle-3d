import {
  Color,
  DirectionalLight,
  EdgesGeometry,
  Group,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShadowMaterial,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { AXES, type PuzzleState } from '../core/puzzle';
import type { PuzzleDef } from '../core/types';
import type { QualityPreset } from '../quality';
import { buildPieceGeometry } from './pieceGeometry';
import { createWoodTexture } from './woodTexture';

export const DEFAULT_CAMERA = new Vector3(9.5, 9, 12.5);
export const DEFAULT_TARGET = new Vector3(0, 0, 0);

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

export interface SceneHandles {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  controls: OrbitControls;
  views: PieceView[];
  unit: number;
  dispose(): void;
}

export function createScene(container: HTMLElement, def: PuzzleDef, state: PuzzleState, q: QualityPreset): SceneHandles {
  const renderer = new WebGLRenderer({ antialias: q.antialias, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatioCap));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = q.shadows;
  renderer.shadowMap.type = PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color('#efe6d6');

  const camera = new PerspectiveCamera(40, container.clientWidth / container.clientHeight, 0.1, 200);
  camera.position.copy(DEFAULT_CAMERA);
  fitCameraToAspect(camera);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(DEFAULT_TARGET);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.enablePan = false;
  controls.minDistance = 6;
  controls.maxDistance = 45;
  controls.update();

  scene.add(new HemisphereLight('#fff6e8', '#6b5440', 1.6));
  const sun = new DirectionalLight('#ffffff', 2.2);
  sun.position.set(6, 14, 8);
  if (q.shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -14;
    sc.right = sc.top = 14;
    sc.near = 1;
    sc.far = 40;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.02;
    const ground = new Mesh(new PlaneGeometry(60, 60), new ShadowMaterial({ opacity: 0.18 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -4.2 * def.unit;
    ground.receiveShadow = true;
    scene.add(ground);
  }
  scene.add(sun);

  const wood = createWoodTexture(q.textureSize);
  const edgeMat = new LineBasicMaterial({ color: '#2a170a', transparent: true, opacity: 0.75 });
  const unit = def.unit;
  const views: PieceView[] = def.pieces.map((p, i) => {
    const geom = buildPieceGeometry(state.pieces[i], unit, AXES[p.axis]);
    const material = new MeshStandardMaterial({ color: p.tone, map: wood, roughness: 0.72, metalness: 0 });
    const mesh = new Mesh(geom, material);
    mesh.castShadow = q.shadows;
    mesh.receiveShadow = q.shadows;
    mesh.userData.pieceIndex = i;
    const group = new Group();
    group.add(mesh);
    if (q.edgeLines) group.add(new LineSegments(new EdgesGeometry(geom, 20), edgeMat));
    const pos = new Vector3(state.offsets[i * 3], state.offsets[i * 3 + 1], state.offsets[i * 3 + 2]);
    group.position.copy(pos).multiplyScalar(unit);
    scene.add(group);
    return { index: i, group, mesh, material, baseColor: new Color(p.tone), pos, target: pos.clone(), bounceDir: new Vector3(), bounceT: 0 };
  });

  const onResize = () => {
    renderer.setSize(container.clientWidth, container.clientHeight);
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', onResize);

  return {
    renderer,
    scene,
    camera,
    controls,
    views,
    unit,
    dispose() {
      window.removeEventListener('resize', onResize);
      renderer.dispose();
    },
  };
}

/** On narrow (portrait) screens, back the camera off so the whole lock fits. */
export function fitCameraToAspect(camera: PerspectiveCamera): void {
  const aspect = camera.aspect || 1;
  const k = aspect < 1 ? 1 / Math.max(aspect, 0.45) ** 0.85 : 1;
  camera.position.copy(DEFAULT_CAMERA).multiplyScalar(k);
  camera.updateProjectionMatrix();
}
