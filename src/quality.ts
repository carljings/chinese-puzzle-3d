/**
 * Quality tiers. Auto-picked by device; override with ?q=low|mid|high or the settings panel
 * (persisted in localStorage). Every tier keeps the bevelled meshes, PBR wood, environment light,
 * contact shadow and all motion / sound; higher tiers only add GPU-heavy extras.
 */
export type QualityTier = 'low' | 'mid' | 'high';
export type QualitySource = 'url' | 'saved' | 'auto';

export interface QualityPreset {
  tier: QualityTier;
  /** MSAA on the default framebuffer (only used when there is no post chain). */
  antialias: boolean;
  pixelRatioCap: number;
  /** Side-grain texture size; end grain is half of it. */
  textureSize: 512 | 1024;
  /** Physical material with clearcoat (else Standard). */
  clearcoat: boolean;
  /** PMREM room environment (else a 9-coefficient SH light probe baked from the same room). */
  pmremEnv: boolean;
  /** Real-time soft shadow map size (0 = off). */
  shadowMapSize: number;
  contactShadowRes: number;
  /** Ambient occlusion pass: 0 = off, 0.5 = half resolution, 1 = full resolution. */
  ao: 0 | 0.5 | 1;
  bloom: boolean;
  dof: boolean;
  smaa: boolean;
  anisotropy: number;
  /** Triplanar blend of the wood maps (smooth across bevels). Off = dominant projection only: one
   *  albedo + one packed normal/roughness fetch per pixel. The fragment shader is the main GPU cost
   *  on weak/software GPUs; every tier keeps colour + normal + roughness maps. */
  woodDetail: boolean;
}

export const PRESETS: Record<QualityTier, QualityPreset> = {
  low: { tier: 'low', antialias: false, pixelRatioCap: 1.5, textureSize: 512, clearcoat: false, pmremEnv: false, shadowMapSize: 0, contactShadowRes: 128, ao: 0, bloom: false, dof: false, smaa: false, anisotropy: 1, woodDetail: false },
  mid: { tier: 'mid', antialias: false, pixelRatioCap: 2, textureSize: 1024, clearcoat: true, pmremEnv: true, shadowMapSize: 1024, contactShadowRes: 512, ao: 0.5, bloom: true, dof: false, smaa: true, anisotropy: 4, woodDetail: true },
  high: { tier: 'high', antialias: false, pixelRatioCap: 2, textureSize: 1024, clearcoat: true, pmremEnv: true, shadowMapSize: 2048, contactShadowRes: 512, ao: 1, bloom: true, dof: true, smaa: true, anisotropy: 8, woodDetail: true },
};

export const TIERS: QualityTier[] = ['low', 'mid', 'high'];
const KEY = 'cp3d.quality';

export interface DeviceInfo {
  userAgent: string;
  hardwareConcurrency?: number;
  coarsePointer?: boolean;
  /** UNMASKED_RENDERER_WEBGL string when available. */
  gpu?: string;
}

/** Phones / tablets / software rasterisers -> low; desktops with < 8 threads -> mid; else high. */
export function detectAutoTier(d: DeviceInfo): QualityTier {
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(d.userAgent) || !!d.coarsePointer;
  const gpu = (d.gpu || '').toLowerCase();
  const weakGpu = /swiftshader|llvmpipe|software|mali-[4t]|adreno \(tm\) [345]\d\d|powervr|intel\(r\) hd graphics [2-5]/.test(gpu);
  if (mobile || weakGpu) return 'low';
  const cores = d.hardwareConcurrency || 4;
  return cores >= 8 ? 'high' : 'mid';
}

/** Renderer string of an existing WebGL context (no extra context is created). */
export function gpuString(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
  } catch {
    return '';
  }
}

export function savedTier(): QualityTier | 'auto' {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'low' || v === 'mid' || v === 'high' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

export function saveTier(t: QualityTier | 'auto'): void {
  try {
    if (t === 'auto') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, t);
  } catch {
    /* private mode */
  }
}

export function resolveQuality(gpu: string, search: string = location.search): { preset: QualityPreset; source: QualitySource; auto: QualityTier } {
  const q = new URLSearchParams(search).get('q');
  const auto = detectAutoTier({
    userAgent: navigator.userAgent,
    hardwareConcurrency: navigator.hardwareConcurrency,
    coarsePointer: typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches,
    gpu,
  });
  if (q === 'low' || q === 'mid' || q === 'high') return { preset: PRESETS[q], source: 'url', auto };
  const s = savedTier();
  if (s !== 'auto') return { preset: PRESETS[s], source: 'saved', auto };
  return { preset: PRESETS[auto], source: 'auto', auto };
}
