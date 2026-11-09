/**
 * Pure drag math (no three.js, no DOM) so it can be unit-tested.
 */

/** Default hysteresis: commit the next cell only after 0.65 of a cell past the last committed one. */
export const STEP_THRESHOLD = 0.65;

/**
 * Convert finger travel (in cells, signed, measured from the grab point) into the
 * number of whole cells that should be committed, with hysteresis.
 *
 * Going forward, cell n+1 is committed once travel >= n + threshold.
 * Coming back, cell n is released once travel <= n - threshold.
 * So 0.6 -> 0, 0.7 -> 1, 1.4 -> 1, 3.0 -> 3, and nothing flips at 0.5.
 */
export function stepsForTravel(travel: number, committed: number, threshold = STEP_THRESHOLD): number {
  let n = committed;
  while (travel >= n + threshold) n++;
  while (travel <= n - threshold) n--;
  return n;
}

export type V3 = { x: number; y: number; z: number };

/**
 * Signed distance (in cells) along the drag axis line `linePoint + t * axisDir` (axisDir unit length)
 * of the point closest to the pointer ray `rayOrigin + s * rayDir`. Because it works in 3D it
 * accounts for perspective at the actual grab point and keeps being right several cells away.
 * Returns null when the ray is (almost) parallel to the axis.
 */
export function cellsAlongAxis(rayOrigin: V3, rayDir: V3, linePoint: V3, axisDir: V3, unit: number): number | null {
  const wx = linePoint.x - rayOrigin.x;
  const wy = linePoint.y - rayOrigin.y;
  const wz = linePoint.z - rayOrigin.z;
  const a = axisDir.x * axisDir.x + axisDir.y * axisDir.y + axisDir.z * axisDir.z;
  const b = axisDir.x * rayDir.x + axisDir.y * rayDir.y + axisDir.z * rayDir.z;
  const c = rayDir.x * rayDir.x + rayDir.y * rayDir.y + rayDir.z * rayDir.z;
  const d = axisDir.x * wx + axisDir.y * wy + axisDir.z * wz;
  const e = rayDir.x * wx + rayDir.y * wy + rayDir.z * wz;
  const denom = a * c - b * b;
  if (denom < 1e-6 * a * c) return null;
  const t = (b * e - c * d) / denom;
  return t / unit;
}

/** Fallback when the 3D method is unusable: project the screen travel onto the axis' screen vector. */
export function cellsFromScreen(dx: number, dy: number, cellPxX: number, cellPxY: number): number {
  const l2 = cellPxX * cellPxX + cellPxY * cellPxY;
  if (l2 < 1e-9) return 0;
  return (dx * cellPxX + dy * cellPxY) / l2;
}
