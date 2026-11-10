import { SRGBColorSpace, Texture } from 'three';

/** Packed layout of `public/tex/huarong-labels.png` (512×512, y-down from the top). */
export const LABEL_ATLAS_SIZE = 512;

export interface LabelRegion {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const LABEL_REGIONS: Record<string, LabelRegion> = {
  '曹操:2x2': { x: 0, y: 0, w: 256, h: 256 },
  '关羽:2x1': { x: 256, y: 0, w: 256, h: 128 },
  '卒:1x1': { x: 256, y: 128, w: 128, h: 128 },
  '张飞:1x2': { x: 0, y: 256, w: 128, h: 256 },
  '赵云:1x2': { x: 128, y: 256, w: 128, h: 256 },
  '马超:1x2': { x: 256, y: 256, w: 128, h: 256 },
  '黄忠:1x2': { x: 384, y: 256, w: 128, h: 256 },
};

export function labelAtlasKey(text: string, cellsW: number, cellsH: number): string {
  return `${text.slice(0, 2)}:${cellsW}x${cellsH}`;
}

export function canvasLabelSize(cellsW: number, cellsH: number): { width: number; height: number } {
  const pxPerCell = 128;
  return {
    width: Math.min(256, Math.max(128, Math.round(cellsW * pxPerCell))),
    height: Math.min(256, Math.max(128, Math.round(cellsH * pxPerCell))),
  };
}

/** Dark #2a1810 characters on a #f3e6cc patch — same look as the runtime canvas fallback. */
export function drawHuarongLabel(
  g: CanvasRenderingContext2D,
  text: string,
  width: number,
  height: number,
): void {
  const name = text.slice(0, 2);
  g.clearRect(0, 0, width, height);
  const pad = Math.round(Math.min(width, height) * 0.08);
  const rw = width - pad * 2;
  const rh = height - pad * 2;
  const r = Math.min(rw, rh) * 0.12;
  g.fillStyle = '#f3e6cc';
  g.beginPath();
  g.moveTo(pad + r, pad);
  g.lineTo(pad + rw - r, pad);
  g.quadraticCurveTo(pad + rw, pad, pad + rw, pad + r);
  g.lineTo(pad + rw, pad + rh - r);
  g.quadraticCurveTo(pad + rw, pad + rh, pad + rw - r, pad + rh);
  g.lineTo(pad + r, pad + rh);
  g.quadraticCurveTo(pad, pad + rh, pad, pad + rh - r);
  g.lineTo(pad, pad + r);
  g.quadraticCurveTo(pad, pad, pad + r, pad);
  g.closePath();
  g.fill();
  g.strokeStyle = '#8a6a4a88';
  g.lineWidth = Math.max(2, Math.round(Math.min(width, height) * 0.02));
  g.stroke();
  const fontPx = Math.floor(Math.min(rw, rh) * (name.length <= 1 ? 0.72 : 0.56));
  g.font = `700 ${fontPx}px "Noto Sans CJK SC","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.strokeStyle = '#fff6e8';
  g.lineWidth = Math.max(3, Math.round(fontPx * 0.08));
  g.strokeText(name, width / 2, height / 2 + 1);
  g.fillStyle = '#2a1810';
  g.fillText(name, width / 2, height / 2 + 1);
}

export function labelAtlasUrl(): string {
  return `${import.meta.env.BASE_URL}tex/huarong-labels.png`;
}

const atlasCloneCache = new Map<string, Texture>();

/** Load the pre-baked atlas (createImageBitmap when available). Does not need a renderer. */
export async function loadLabelAtlasTexture(): Promise<Texture> {
  const url = labelAtlasUrl();
  let image: ImageBitmap | HTMLImageElement;
  let flipY = true;
  if (typeof fetch === 'function') {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`label atlas ${url} failed: ${res.status}`);
    const blob = await res.blob();
    if (typeof createImageBitmap === 'function') {
      try {
        image = await createImageBitmap(blob, {
          premultiplyAlpha: 'none',
          imageOrientation: 'flipY',
        });
        flipY = false;
      } catch {
        image = await blobToImage(blob);
        flipY = true;
      }
    } else {
      image = await blobToImage(blob);
      flipY = true;
    }
  } else {
    throw new Error('label atlas requires fetch');
  }
  const t = new Texture(image);
  t.flipY = flipY;
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 2;
  t.needsUpdate = true;
  return t;
}

function blobToImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const obj = URL.createObjectURL(blob);
    img.onload = () => {
      URL.revokeObjectURL(obj);
      resolve(img);
    };
    img.onerror = (e) => {
      URL.revokeObjectURL(obj);
      reject(e);
    };
    img.src = obj;
  });
}

/** Per-piece view into the shared atlas image (cloned Texture with offset/repeat). */
export function atlasLabelTexture(atlas: Texture, text: string, cellsW: number, cellsH: number): Texture {
  const key = labelAtlasKey(text, cellsW, cellsH);
  const hit = atlasCloneCache.get(key);
  if (hit) return hit;
  const region = LABEL_REGIONS[key];
  if (!region) throw new Error(`no label atlas region for ${key}`);
  const t = atlas.clone();
  t.repeat.set(region.w / LABEL_ATLAS_SIZE, region.h / LABEL_ATLAS_SIZE);
  // Atlas is packed y-down from the top of the PNG. Three.js UVs have v=0 at the
  // bottom of the image once flipY has been applied (TextureLoader convention).
  t.offset.set(region.x / LABEL_ATLAS_SIZE, 1 - (region.y + region.h) / LABEL_ATLAS_SIZE);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 2;
  t.needsUpdate = true;
  atlasCloneCache.set(key, t);
  return t;
}
