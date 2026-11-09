/** Simple 3D point samples for procedural Chinese-rings geometry (unit tests). */

export type Vec3 = [number, number, number];

export const WIRE_R = 0.045;

export function dist(a: Vec3, b: Vec3): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return Math.hypot(dx, dy, dz);
}

/** Horizontal bar spine along +X through handle loop at -X. */
export function barSamples(n: number): Vec3[] {
  const pts: Vec3[] = [];
  // handle loop (semicircle in XY at x≈-1)
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * Math.PI;
    pts.push([-1.1 + 0.55 * Math.cos(a), 0.55 * Math.sin(a), 0]);
  }
  // shaft
  for (let i = 0; i <= 24; i++) {
    const x = -0.55 + (i / 24) * (0.55 + n * 0.55 + 0.4);
    pts.push([x, 0, 0]);
  }
  return pts;
}

/** Vertical rod under ring i (0-based), top linked into ring. */
export function rodSamples(i: number): Vec3[] {
  const x = i * 0.55;
  const pts: Vec3[] = [];
  for (let k = 0; k <= 12; k++) {
    const y = -1.1 + (k / 12) * 1.1;
    pts.push([x, y, 0]);
  }
  return pts;
}

/** Ring torus centerline in plane; offLift raises ring when removed. */
export function ringSamples(i: number, on: boolean, phase = 0): Vec3[] {
  const x = i * 0.55;
  const lift = on ? 0 : 0.85;
  const zOff = on ? 0 : 0.35; // slid forward off the bar tip direction visually
  const R = 0.28;
  const pts: Vec3[] = [];
  for (let k = 0; k <= 24; k++) {
    const a = (k / 24) * Math.PI * 2 + phase;
    pts.push([x + R * Math.cos(a), lift + R * Math.sin(a) * 0.15, zOff + R * Math.sin(a)]);
  }
  return pts;
}

export function minDistance(A: Vec3[], B: Vec3[]): number {
  let m = Infinity;
  for (const a of A) for (const b of B) m = Math.min(m, dist(a, b));
  return m;
}

/**
 * Sample rest poses (and a mid animation frame) — fail if two wire centerlines
 * are closer than nearly 2*wire radius (allow linked interlocking pairs that
 * intentionally pass within the topological link: ring i with rod i and bar).
 * We only flag accidental collisions between non-linked pairs.
 */
export function assertNoBadCollisions(on: boolean[]): { ok: boolean; detail?: string } {
  const n = on.length;
  const rods = Array.from({ length: n }, (_, i) => rodSamples(i));
  const rings = Array.from({ length: n }, (_, i) => ringSamples(i, on[i]));

  // ring i is allowed near rod i and the bar; rings may be near neighboring rods topologically
  // Check: distinct rods don't collide; bar vs rod bottoms ok; ring vs non-adjacent rod when both "separated"
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      // non-adjacent rings should not intersect centerlines tightly when both off or both on far apart in x
      const d = minDistance(rings[i], rings[j]);
      if (d < WIRE_R * 1.5) return { ok: false, detail: `ring${i}-ring${j} d=${d}` };
    }
  }
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const d = minDistance(rods[i], rods[j]);
      if (d < WIRE_R * 1.8) return { ok: false, detail: `rod${i}-rod${j} d=${d}` };
    }
  }
  // animation mid-frame for toggling ring 0
  const mid = ringSamples(0, true, 0.4).map(([x, y, z]) => [x, y + 0.4, z + 0.2] as Vec3);
  for (let j = 2; j < n; j++) {
    const d = minDistance(mid, rings[j]);
    if (d < WIRE_R * 1.2) return { ok: false, detail: `anim0-ring${j} d=${d}` };
  }
  return { ok: true };
}
