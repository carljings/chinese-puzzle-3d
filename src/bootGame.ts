import type { BootHandles } from './bootTypes';

export type { BootHandles };

/**
 * Thin puzzle router. Intentionally imports no three/scene/game modules so
 * opening a custom puzzle (华容道) does not parse the Luban boot chunk.
 */
export async function bootGame(
  puzzleId: string,
  stage: HTMLElement,
  ui: HTMLElement,
  opts: { onBack: () => void },
): Promise<BootHandles> {
  if (puzzleId === 'huarongdao' || puzzleId === 'huarong') {
    // Start the wood module + low-tier JPGs in parallel with the Huarong boot chunk
    // (SwiftShader / auto-low is the first-screen path we are timing).
    const bootP = import('./huarong/boot');
    void import('./render/woodMaterial').then((m) => m.prefetchWoodBlobs(512));
    const { bootHuarong } = await bootP;
    return bootHuarong(puzzleId, stage, ui, opts);
  }
  const { bootLuban } = await import('./bootLuban');
  return bootLuban(puzzleId, stage, ui, opts);
}
