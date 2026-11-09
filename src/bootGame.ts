import type { BootHandles } from "./bootTypes";

export type { BootHandles };

/**
 * Thin puzzle router. Intentionally imports no three/scene/game modules so
 * opening one puzzle does not parse any other game's boot chunk.
 */
export async function bootGame(
  puzzleId: string,
  stage: HTMLElement,
  ui: HTMLElement,
  opts: { onBack: () => void },
): Promise<BootHandles> {
  if (puzzleId === "huarongdao" || puzzleId === "huarong") {
    const { bootHuarong } = await import("./huarong/boot");
    return bootHuarong(puzzleId, stage, ui, opts);
  }
  if (puzzleId === "kongmingqi" || puzzleId === "pegsol") {
    const { bootKongming } = await import("./kongmingqi/boot");
    return bootKongming(puzzleId, stage, ui, opts);
  }
  if (puzzleId === "jiulianhuan" || puzzleId === "rings") {
    const { bootJiulian } = await import("./jiulianhuan/boot");
    return bootJiulian(puzzleId, stage, ui, opts);
  }
  if (puzzleId === "yuanyangkou" || puzzleId === "yuanyang") {
    const { bootYuanyang } = await import("./yuanyangkou/boot");
    return bootYuanyang(puzzleId, stage, ui, opts);
  }
  const { bootLuban } = await import("./bootLuban");
  return bootLuban(puzzleId, stage, ui, opts);
}
