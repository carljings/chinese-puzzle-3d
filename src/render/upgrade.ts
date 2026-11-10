// Full-look upgrade, loaded lazily after the first frame: bevelled baked meshes, CC0 wood
// textures, the environment light for the tier and the triplanar wood materials.
import { CubeCamera, HalfFloatType, PMREMGenerator, Vector3, WebGLCubeRenderTarget, type DirectionalLight, type HemisphereLight, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { LightProbeGenerator } from 'three/examples/jsm/lights/LightProbeGenerator.js';
import { AXES } from '../core/puzzle';
import type { PuzzleDef } from '../core/types';
import type { QualityPreset } from '../quality';
import { ContactShadow } from './contactShadow';
import { FinaleFx } from './finale';
import { GROUND_Y } from './scene';
import { ensureAoAttribute, loadBakedMeshes } from './meshes';
import type { PieceView, SceneStats } from './scene';
import { createWoodMaterial, loadWoodTextures, stickTint } from './woodMaterial';
import { fadeUniform } from '../bootTiming';

export interface UpgradeCtx {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  container: HTMLElement;
  def: PuzzleDef;
  q: QualityPreset;
  views: PieceView[];
  stats: SceneStats;
  hemi: HemisphereLight;
  sun: DirectionalLight;
  unit: number;
}

export async function applyUpgrade(c: UpgradeCtx): Promise<{ contact: ContactShadow; fx: FinaleFx }> {
  const { renderer: r, scene, def, q, views, stats, hemi, sun, unit } = c;
  const [baked, tex] = await Promise.all([loadBakedMeshes(def, unit, q.tier === 'low' ? '.low' : ''), loadWoodTextures(q, r.capabilities.getMaxAnisotropy())]);
  const room = new RoomEnvironment();
  if (q.pmremEnv) {
    const pmrem = new PMREMGenerator(r);
    scene.environment = pmrem.fromScene(room, 0.04).texture;
    scene.environmentIntensity = 0.42;
    pmrem.dispose();
  } else {
    // low tier: diffuse-only environment as 9 SH coefficients from the same room (one-off, tiny)
    const crt = new WebGLCubeRenderTarget(16, { type: HalfFloatType });
    new CubeCamera(0.1, 100, crt).update(r, room);
    const probe = await LightProbeGenerator.fromCubeRenderTarget(r, crt);
    probe.intensity = 0.5;
    scene.add(probe);
    crt.dispose();
  }
  room.dispose();
  hemi.visible = false;
  sun.intensity = 3.4;
  sun.position.set(7, 12, 5);
  views.forEach((v, i) => {
    const p = def.pieces[i];
    const g = baked?.geoms[i];
    if (g) {
      v.mesh.geometry.dispose();
      v.mesh.geometry = g;
      stats.baked[i] = true;
    } else {
      ensureAoAttribute(v.mesh.geometry); // fallback: flat geometry, AO = 1
    }
    stats.triangles[i] = v.mesh.geometry.index ? v.mesh.geometry.index.count / 3 : v.mesh.geometry.getAttribute('position').count / 3;
    const m = createWoodMaterial(q, tex, {
      longAxis: AXES[p.axis],
      tint: stickTint(p.tone, i),
      offset: new Vector3(0.13 * i + 0.07, 0.29 * i, 0.41 * i + 0.11),
    });
    m.transparent = v.material.transparent;
    m.opacity = v.material.opacity;
    m.depthWrite = v.material.depthWrite;
    m.emissive.copy(v.material.emissive);
    const wood = m.userData.wood;
    if (wood) {
      wood.uFade.value = 0;
      wood.uPlain.value.set(v.baseColor.r, v.baseColor.g, v.baseColor.b);
    }
    v.material.dispose();
    v.material = m;
    v.mesh.material = m;
  });
  // compile before the swap is shown, where supported (avoids a hitch on the next frame)
  try {
    if (r.extensions.has('KHR_parallel_shader_compile')) await r.compileAsync(scene, c.camera);
    else r.compile(scene, c.camera);
  } catch {
    /* fall back to compiling on first draw */
  }
  // contact shadow + finale effects (only needed once the full look is up)
  const low = q.tier === 'low';
  // low tier: smaller target and ground plane (fewer blended pixels), one blur pass, and no redraw
  // while pieces move: it is redrawn once when the motion settles
  const contact = new ContactShadow((low ? 11 : 14) * unit, 7 * unit, q.contactShadowRes, low ? 2.6 : 2.6, 0.72, low ? 1 : 2);
  contact.settleOnly = low;
  contact.group.position.y = GROUND_Y * unit;
  contact.enabled = true;
  contact.dirty = true;
  scene.add(contact.group);
  const fx = new FinaleFx(scene, low ? 90 : 160, !low);
  stats.assetsReadyAt = performance.now();
  await fadeUniform((u) => {
    for (const v of views) {
      const wood = v.material.userData?.wood;
      if (wood) wood.uFade.value = u;
    }
  });
  return { contact, fx };
}
