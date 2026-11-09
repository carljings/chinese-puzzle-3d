/**
 * 鸳鸯扣 wire centerlines — traced from published photo references.
 *
 * Photo refs (cite only; assets in docs/ for local build, not redistributed upstream):
 * - docs/yuanyang-ref-separated-a.jpg / -b.jpg — Abnormalcube stills
 *   https://abnormalcube.blogspot.com/2021/12/puzzle-and-perplex-mandarin-duck.html
 * - docs/yuanyang-ref-overview.jpg — same post (interlocked + separated)
 *
 * Topology (photos): two congruent musical-note wires —
 * vertical stem, top nearly-closed loop (left of stem), bottom loop (right of stem)
 * with horizontal tail crossing the stem through a working gap.
 * Every numeric dimension below is an ESTIMATE from photo proportions + retail class
 * (≈2 mm wire, ≈4–6 cm piece — RESEARCH.md factory listings).
 */
import type { IronEstimates, Vec3, WireCenterline } from '../ironring';

/** All values marked ESTIMATE — photo-traced, not measured CAD. */
export const ESTIMATES: IronEstimates & {
  /** ESTIMATE — stem length between loop centers (cm). */
  stemLengthCm: number;
  /** ESTIMATE — horizontal tail length past stem (cm). */
  tailLengthCm: number;
  /** ESTIMATE — top-loop vs bottom-loop outer diameter ratio. */
  bottomLoopScale: number;
} = {
  wireDiameterCm: 0.22, // ESTIMATE — retail pocket set ~2–2.5 mm (research ~2 mm)
  pieceHeightCm: 4.8, // ESTIMATE — ~4–6 cm retail class
  loopOuterDiameterCm: 1.2, // ESTIMATE — ~ photo loop vs height
  gapWidthCm: 0.36, // ESTIMATE — aperture at stem crossing ≳ wire dia (photos)
  bendRadiusCm: 0.48, // ESTIMATE — loop centerline radius
  stemLengthCm: 2.4, // ESTIMATE
  tailLengthCm: 0.75, // ESTIMATE
  bottomLoopScale: 1.0, // ESTIMATE
};

/**
 * Local-space centerline for one piece.
 * Stem along +Y; top loop to −X; bottom loop to +X; tail crosses stem in −X
 * with Z-offset modeling the photo gap (front/back cross).
 */
export function pieceLocalCenterline(est = ESTIMATES): WireCenterline {
  const R = est.bendRadiusCm; // ESTIMATE
  const half = est.stemLengthCm / 2; // ESTIMATE
  // Centerline Z separation at the stem crossing ≈ gap opening (ESTIMATE).
  const zGap = est.gapWidthCm; // ESTIMATE
  const tail = est.tailLengthCm; // ESTIMATE
  const Rb = R * est.bottomLoopScale; // ESTIMATE
  const pts: Vec3[] = [];

  // --- Top free end (near stem, lifted in +Z) → around top loop → onto stem ---
  // Top loop center: (−R, +half, 0). a=0 at stem (0, half).
  // Traverse a: 0.15π → 2π−0.05π so free end sits just off the stem with gap.
  for (let i = 0; i <= 18; i++) {
    const a = Math.PI * 0.12 + (i / 18) * (Math.PI * 1.78);
    const x = -R + R * Math.cos(a);
    const y = half + R * Math.sin(a);
    // Near free-end (early i) raise Z so gap at stem crossing is open.
    const z = i < 4 ? zGap * (1 - i / 4) : 0;
    pts.push([x, y, z]);
  }

  // --- Stem down (already near (0, half) after loop; continue to bottom) ---
  for (let i = 1; i <= 10; i++) {
    const t = i / 10;
    pts.push([0, half - t * est.stemLengthCm, 0]);
  }

  // --- Bottom loop (center +Rb, −half) then horizontal tail across stem ---
  // Enter from stem (a ≈ π) going through +X side then around to cross stem.
  for (let i = 0; i <= 20; i++) {
    const a = Math.PI + (i / 20) * (Math.PI * 1.55); // from stem side around
    const x = Rb + Rb * Math.cos(a);
    const y = -half + Rb * Math.sin(a);
    // Raise Z as we approach the stem crossing (later samples)
    const z = i > 14 ? -zGap * ((i - 14) / 6) : 0;
    pts.push([x, y, z]);
  }

  // Tail extending past stem toward −X (photo)
  const last = pts[pts.length - 1]!;
  pts.push([last[0] - tail * 0.4, last[1], -zGap]);
  pts.push([-tail, -half, -zGap]);

  return pts;
}

export function pieceRadius(est = ESTIMATES): number {
  return est.wireDiameterCm / 2; // ESTIMATE-derived
}
