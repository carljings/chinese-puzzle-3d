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
    const { bootHuarong } = await import('./huarong/boot');
    return bootHuarong(puzzleId, stage, ui, opts);
  }
  const { bootLuban } = await import('./bootLuban');
  return bootLuban(puzzleId, stage, ui, opts);
}
