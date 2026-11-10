import type { BootHandles } from "./bootTypes";

export type { BootHandles };

function peekWoodTextureSize(): 512 | 1024 {
  try {
    const q = new URLSearchParams(location.search).get("q");
    if (q === "mid" || q === "high") return 1024;
    if (q === "low") return 512;
    const s = localStorage.getItem("cp3d.quality");
    if (s === "mid" || s === "high") return 1024;
  } catch {
    /* private mode */
  }
  return 512;
}

/** Start wood JPG + label-atlas HTTP fetches before the Huarong boot chunk parses. */
function preloadHuarongAssets(): void {
  if (typeof document === "undefined") return;
  const size = peekWoodTextureSize();
  const side = size === 1024 ? "1k" : "512";
  const end = size === 1024 ? "512" : "256";
  const base = `${import.meta.env.BASE_URL}tex/`;
  const files = [
    `${base}wood_side_albedo_${side}.jpg`,
    `${base}wood_end_albedo_${end}.jpg`,
    `${base}wood_side_nr_${side}.jpg`,
    `${base}wood_end_nr_${end}.jpg`,
    `${base}huarong-labels.png`,
  ];
  for (const href of files) {
    if (document.querySelector(`link[rel="preload"][href="${href}"]`)) continue;
    const link = document.createElement("link");
    link.rel = "preload";
    link.as = "image";
    link.href = href;
    document.head.appendChild(link);
  }
}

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
    // Start wood JPGs / label atlas and the woodMaterial chunk in parallel with
    // the Huarong boot parse (low-tier / SwiftShader is the first-screen path).
    preloadHuarongAssets();
    const bootP = import("./huarong/boot");
    void import("./render/woodMaterial").then((m) => m.prefetchWoodBlobs(peekWoodTextureSize()));
    const { bootHuarong } = await bootP;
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
