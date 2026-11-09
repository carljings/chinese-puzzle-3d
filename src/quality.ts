/** Quality tiers. Select with ?q=low|high, default auto. */
export type QualityTier = 'high' | 'low';

export interface QualityPreset {
  tier: QualityTier;
  antialias: boolean;
  shadows: boolean;
  shadowMapSize: number;
  pixelRatioCap: number;
  /** Draw dark edge lines on pieces. */
  edgeLines: boolean;
  /** Wood texture resolution (px). */
  textureSize: number;
}

export const PRESETS: Record<QualityTier, QualityPreset> = {
  high: { tier: 'high', antialias: true, shadows: true, shadowMapSize: 1024, pixelRatioCap: 2, edgeLines: true, textureSize: 512 },
  low: { tier: 'low', antialias: false, shadows: false, shadowMapSize: 0, pixelRatioCap: 1, edgeLines: true, textureSize: 256 },
};

export function detectAutoTier(nav: Pick<Navigator, 'userAgent' | 'hardwareConcurrency'> = navigator, coarse = matchMediaCoarse()): QualityTier {
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent) || coarse;
  const cores = nav.hardwareConcurrency || 4;
  return mobile || cores <= 4 ? 'low' : 'high';
}

function matchMediaCoarse(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
}

export function resolveQuality(search: string = location.search): { preset: QualityPreset; source: 'url' | 'auto' } {
  const q = new URLSearchParams(search).get('q');
  if (q === 'low' || q === 'high') return { preset: PRESETS[q], source: 'url' };
  return { preset: PRESETS[detectAutoTier()], source: 'auto' };
}
