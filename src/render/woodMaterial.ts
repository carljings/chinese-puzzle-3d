import {
  Color,
  LinearSRGBColorSpace,
  Matrix3,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector3,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import type { QualityPreset } from '../quality';

export interface WoodTextures {
  sideAlbedo: Texture;
  endAlbedo: Texture;
  /** Packed normal (RG) + roughness (B). */
  sideNR: Texture;
  endNR: Texture;
}

type WoodSpec = { key: keyof WoodTextures; file: string; srgb: boolean };

export function woodTextureSpecs(q: Pick<QualityPreset, 'textureSize'>): WoodSpec[] {
  const side = q.textureSize === 1024 ? '1k' : '512';
  const end = q.textureSize === 1024 ? '512' : '256';
  const base = `${import.meta.env.BASE_URL}tex/`;
  return [
    { key: 'sideAlbedo', file: `${base}wood_side_albedo_${side}.jpg`, srgb: true },
    { key: 'endAlbedo', file: `${base}wood_end_albedo_${end}.jpg`, srgb: true },
    { key: 'sideNR', file: `${base}wood_side_nr_${side}.jpg`, srgb: false },
    { key: 'endNR', file: `${base}wood_end_nr_${end}.jpg`, srgb: false },
  ];
}

const woodBlobCache = new Map<string, Promise<Blob>>();

function blobFor(url: string): Promise<Blob> {
  let p = woodBlobCache.get(url);
  if (!p) {
    p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`wood texture ${url} failed: ${r.status}`);
      return r.blob();
    });
    woodBlobCache.set(url, p);
  }
  return p;
}

/** Kick off HTTP fetches early (e.g. from the puzzle router) so decode can start sooner. */
export function prefetchWoodBlobs(textureSize: 512 | 1024 = 512): void {
  for (const spec of woodTextureSpecs({ textureSize })) blobFor(spec.file);
}

function configureWoodTexture(t: Texture, srgb: boolean, q: QualityPreset, maxAniso: number): Texture {
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = srgb && q.woodDetail ? SRGBColorSpace : LinearSRGBColorSpace;
  t.anisotropy = Math.min(q.anisotropy, maxAniso);
  t.needsUpdate = true;
  return t;
}

function blobToImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(e);
    };
    img.src = url;
  });
}

async function decodeWoodTexture(url: string, srgb: boolean, q: QualityPreset, maxAniso: number): Promise<Texture> {
  if (typeof fetch !== 'function') {
    const loader = new TextureLoader();
    const t = await loader.loadAsync(url);
    return configureWoodTexture(t, srgb, q, maxAniso);
  }
  const blob = await blobFor(url);
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob, {
        premultiplyAlpha: 'none',
        // Low tier decodes sRGB in the shader; skip the browser conversion (faster, matches TextureLoader+Linear).
        colorSpaceConversion: srgb && q.woodDetail ? 'default' : 'none',
        imageOrientation: 'flipY',
      });
      const t = new Texture(bitmap);
      t.flipY = false;
      return configureWoodTexture(t, srgb, q, maxAniso);
    } catch {
      /* fall through to HTMLImageElement */
    }
  }
  const img = await blobToImage(blob);
  const t = new Texture(img);
  t.flipY = true;
  return configureWoodTexture(t, srgb, q, maxAniso);
}

/** Load the CC0 wood set for a tier (see public/tex/SOURCES.md). Resolves when all four are decoded. */
export async function loadWoodTextures(
  q: QualityPreset,
  maxAniso: number,
  opts?: { onTexture?: (t: Texture) => void },
): Promise<WoodTextures> {
  const specs = woodTextureSpecs(q);
  const entries = await Promise.all(
    specs.map(async (spec) => {
      const t = await decodeWoodTexture(spec.file, spec.srgb, q, maxAniso);
      opts?.onTexture?.(t);
      return [spec.key, t] as const;
    }),
  );
  return Object.fromEntries(entries) as unknown as WoodTextures;
}

/** Permutation that puts the stick's long axis first: q = P * p  ->  q.x = long, q.y/q.z = cross-section. */
function permFor(longAxis: 0 | 1 | 2): Matrix3 {
  const m = new Matrix3();
  const a = longAxis, b = (longAxis + 1) % 3, c = (longAxis + 2) % 3;
  const e = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  e[0 * 3 + a] = 1; // row-major rows
  e[1 * 3 + b] = 1;
  e[2 * 3 + c] = 1;
  m.set(e[0], e[1], e[2], e[3], e[4], e[5], e[6], e[7], e[8]);
  return m;
}

export interface WoodOptions {
  longAxis: 0 | 1 | 2;
  /** Per-stick tint (linear RGB multiplier). */
  tint: Color;
  /** Per-stick texture offset (texture units) so no two sticks share the same figure. */
  offset: Vector3;
  /** Texture repeat per world unit. */
  scale?: number;
}

const VERT_DECL = /* glsl */ `
attribute float ao;
varying float vAO;
varying vec3 vObjPos;
varying vec3 vObjN;
`;
const FRAG_DECL = /* glsl */ `
uniform sampler2D uSideA;
uniform sampler2D uSideNR;
uniform sampler2D uEndA;
uniform sampler2D uEndNR;
uniform mat3 uPerm;
uniform vec3 uOff;
uniform vec3 uTint;
uniform float uScale;
uniform float uNormalScale;
uniform float uFade;
uniform vec3 uPlain;
uniform mat3 normalMatrix;
varying float vAO;
varying vec3 vObjPos;
varying vec3 vObjN;
vec3 woodN;
float woodRough;
`;
// Triplanar in the stick's own frame: the two faces parallel to the long axis use the side-grain
// map with U along the stick (grain follows the long axis); the two end faces use the end-grain map.
// Weights come from the smooth baked normal, so the rounded bevels blend without seams.
const FRAG_MAP = /* glsl */ `
{
if (uFade < 0.001) {
    diffuseColor.rgb = uPlain;
    woodRough = 0.72;
    woodN = normalize(vObjN);
  } else {
    vec3 q = uPerm * vObjPos * uScale + uOff;
  vec3 nq = normalize(uPerm * vObjN);
  vec3 w = pow(abs(nq), vec3(5.0));
  w /= (w.x + w.y + w.z);
  // drop negligible projections so flat faces (most pixels) fetch one albedo + one normal map only
  w = max(w - 0.02, 0.0);
  w /= (w.x + w.y + w.z);
  vec3 alb = vec3(0.0);
  vec3 nb = nq;
  woodRough = 0.0;
  if (w.y > 0.0) {            // faces whose normal is cross axis 1: side grain, U along the stick
    vec2 uv = vec2(q.x, q.z);
    vec3 t = texture2D(uSideNR, uv).rgb;
    vec2 d = (t.rg * 2.0 - 1.0) * uNormalScale;
    alb += texture2D(uSideA, uv).rgb * w.y;
    woodRough += t.b * w.y;
    nb += w.y * vec3(d.x, 0.0, d.y);
  }
  if (w.z > 0.0) {            // faces whose normal is cross axis 2
    vec2 uv = vec2(q.x, q.y + 0.37);
    vec3 t = texture2D(uSideNR, uv).rgb;
    vec2 d = (t.rg * 2.0 - 1.0) * uNormalScale;
    alb += texture2D(uSideA, uv).rgb * w.z;
    woodRough += t.b * w.z;
    nb += w.z * vec3(d.x, d.y, 0.0);
  }
  if (w.x > 0.0) {            // end faces: end-grain map
    vec2 uv = vec2(q.y, q.z);
    vec3 t = texture2D(uEndNR, uv).rgb;
    vec2 d = (t.rg * 2.0 - 1.0) * uNormalScale;
    alb += texture2D(uEndA, uv).rgb * w.x;
    woodRough += t.b * w.x;
    nb += w.x * vec3(0.0, d.x, d.y);
  }
  diffuseColor.rgb = mix(uPlain, diffuseColor.rgb * alb * uTint, uFade);
  // UDN-style blend in the stick frame, then back to object space
  woodN = normalize(mix(vObjN, transpose(uPerm) * nb, uFade));
  woodRough = mix(0.72, woodRough, uFade);
  }
}
`;

// Low tier: the dominant projection only -> one albedo + one packed normal/roughness fetch per
// pixel (no triplanar blend), albedo decoded from sRGB in the shader. Same maps, same relief.
const FRAG_MAP_CHEAP = /* glsl */ `
{
if (uFade < 0.001) {
    diffuseColor.rgb = uPlain;
    woodRough = 0.72;
    woodN = normalize(vObjN);
  } else {
    vec3 q = uPerm * vObjPos * uScale + uOff;
  vec3 nq = normalize(uPerm * vObjN);
  vec3 a = abs(nq);
  vec3 alb;
  vec3 t;
  vec3 nb = nq;
  if (a.x >= a.y && a.x >= a.z) {          // end faces: end-grain maps
    vec2 uv = q.yz;
    alb = texture2D(uEndA, uv).rgb;
    t = texture2D(uEndNR, uv).rgb;
    vec2 d = (t.rg * 2.0 - 1.0) * uNormalScale;
    nb += vec3(0.0, d.x, d.y);
  } else {                                 // side faces: side grain, U along the stick
    bool y = a.y >= a.z;
    vec2 uv = y ? q.xz : vec2(q.x, q.y + 0.37);
    alb = texture2D(uSideA, uv).rgb;
    t = texture2D(uSideNR, uv).rgb;
    vec2 d = (t.rg * 2.0 - 1.0) * uNormalScale;
    nb += y ? vec3(d.x, 0.0, d.y) : vec3(d.x, d.y, 0.0);
  }
  alb = alb * (alb * (alb * 0.305306 + 0.682171) + 0.012523); // sRGB -> linear (texture stored as raw sRGB)
  diffuseColor.rgb = mix(uPlain, diffuseColor.rgb * alb * uTint, uFade);
  woodRough = mix(0.72, t.b, uFade);
  woodN = normalize(mix(vObjN, transpose(uPerm) * nb, uFade));
  }
}
`;

// Low tier, FPS path: albedo grain only (one texture fetch, geometry normals). Colour
// stays the same; bump/roughness maps are the first shading cost we drop when a
// product misses the 54 FPS target on software GL. Mid/high are unchanged.
const FRAG_MAP_ALBEDO = /* glsl */ `
{
if (uFade < 0.001) {
    diffuseColor.rgb = uPlain;
    woodRough = 0.72;
    woodN = normalize(vObjN);
  } else {
    vec3 q = uPerm * vObjPos * uScale + uOff;
  vec3 nq = normalize(uPerm * vObjN);
  vec3 a = abs(nq);
  vec3 alb;
  if (a.x >= a.y && a.x >= a.z) {
    alb = texture2D(uEndA, q.yz).rgb;
  } else {
    bool y = a.y >= a.z;
    vec2 uv = y ? q.xz : vec2(q.x, q.y + 0.37);
    alb = texture2D(uSideA, uv).rgb;
  }
  alb = alb * (alb * (alb * 0.305306 + 0.682171) + 0.012523);
  diffuseColor.rgb = mix(uPlain, diffuseColor.rgb * alb * uTint, uFade);
  woodRough = mix(0.72, 0.55, uFade);
  woodN = vObjN;
  }
}
`;

/**
 * Wood material: MeshStandard (low) or MeshPhysical + clearcoat (mid/high), patched with a
 * triplanar side/end-grain shader, packed normal+roughness maps and the baked per-vertex AO.
 */
export function createWoodMaterial(q: QualityPreset, tex: WoodTextures, o: WoodOptions): MeshStandardMaterial {
  const detail = q.woodDetail;
  const albedoOnly = q.tier === 'low' && !detail;
  const common = { color: 0xffffff, roughness: 1, metalness: 0 };
  const mat: MeshStandardMaterial = q.clearcoat
    ? new MeshPhysicalMaterial({ ...common, clearcoat: 0.22, clearcoatRoughness: 0.32, sheen: 0.12, sheenRoughness: 0.8, sheenColor: new Color('#ffd2a8') })
    : new MeshStandardMaterial(common);
  mat.envMapIntensity = 0.85;
  const uniforms = {
    uSideA: { value: tex.sideAlbedo },
    uSideNR: { value: tex.sideNR },
    uEndA: { value: tex.endAlbedo },
    uEndNR: { value: tex.endNR },
    uPerm: { value: permFor(o.longAxis) },
    uOff: { value: o.offset.clone() },
    uTint: { value: new Vector3(o.tint.r, o.tint.g, o.tint.b) },
    uScale: { value: o.scale ?? 0.2 },
    uNormalScale: { value: 1.3 },
    uFade: { value: 1 },
    uPlain: { value: new Vector3() },
  };
  mat.userData.wood = uniforms;
  mat.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_DECL)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAO = ao; vObjPos = position; vObjN = normal;');
    let f = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_DECL);
    f = f
      .replace('#include <map_fragment>', albedoOnly ? FRAG_MAP_ALBEDO : detail ? FRAG_MAP : FRAG_MAP_CHEAP)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * woodRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normalMatrix * woodN);');
    s.fragmentShader = f.replace(
        '#include <aomap_fragment>',
        `reflectedLight.indirectDiffuse *= vAO;
         reflectedLight.indirectSpecular *= vAO;
         reflectedLight.directDiffuse *= mix(1.0, vAO, 0.45);`,
      );
  };
  mat.customProgramCacheKey = () => `wood-${q.clearcoat ? 'phys' : 'std'}-${albedoOnly ? 'albedo' : detail ? 'full' : 'cheap'}`;
  return mat;
}

export { stickTint } from './stickTint';
