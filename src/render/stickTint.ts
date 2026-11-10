import { Color, LinearSRGBColorSpace } from 'three';

/** Slight per-stick colour variation derived from the data file's tone (cherry, lighter/darker). */
export function stickTint(tone: string, index: number): Color {
  const c = new Color(tone);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  const b = Math.min(0.85, Math.max(0.42, 0.62 + 0.9 * (hsl.l - 0.5)));
  const warm = 0.03 * Math.sin(index * 2.3);
  return new Color().setRGB(b * (1 + warm), b * 0.8, b * (0.62 - warm), LinearSRGBColorSpace);
}
