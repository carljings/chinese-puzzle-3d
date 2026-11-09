/** Easing curves (pure, unit-tested). x in [0,1] -> progress, f(0)=0, f(1)=1. */
export const easeOutCubic = (x: number): number => 1 - (1 - x) ** 3;
export const easeInOutCubic = (x: number): number => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);

/**
 * Damped spring step for the key piece: overshoots by ~13 % of the step, settles by x=1 and
 * lands exactly on 1. Only used when the cell beyond the target is free, so the overshoot never
 * enters another piece.
 */
export function springStep(x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const z = 7.5, w = 11.5;
  const raw = 1 - Math.exp(-z * x) * Math.cos(w * x);
  // fade the residual out over the last 25 % so f(1) is exactly 1
  const k = x < 0.75 ? 0 : (x - 0.75) / 0.25;
  return raw + (1 - raw) * k * k;
}

/** Largest value of a curve over [0,1] (used by tests to bound the overshoot). */
export function peak(f: (x: number) => number, n = 2000): number {
  let m = -Infinity;
  for (let i = 0; i <= n; i++) m = Math.max(m, f(i / n));
  return m;
}
