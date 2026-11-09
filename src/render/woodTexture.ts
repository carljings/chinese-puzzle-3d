import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';

/** Procedural wood-grain texture (greyscale, tinted by material colour). Grain runs along U. */
export function createWoodTexture(size: number): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d')!;
  const img = g.createImageData(size, size);
  // Deterministic pseudo-random so every load looks the same.
  let seed = 1337;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const waves = Array.from({ length: 5 }, () => ({ f: 1 + rnd() * 3, p: rnd() * 6.28, a: 2 + rnd() * 5 }));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      let w = 0;
      for (const wv of waves) w += Math.sin(u * 6.283 * wv.f + wv.p) * wv.a;
      const v = (y + w) / size;
      const ring = Math.sin(v * 6.283 * 9 + Math.sin(u * 6.283 * 2) * 0.8);
      const fine = Math.sin(v * 6.283 * 55 + u * 3);
      let t = 0.82 + ring * 0.09 + fine * 0.03 + (rnd() - 0.5) * 0.04;
      t = Math.max(0, Math.min(1, t));
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(t * 255);
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new CanvasTexture(c);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
