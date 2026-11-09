import { transformCenterline, wiresClear, type WireCenterline, type RigidPose } from '../ironring';
import { ESTIMATES, pieceLocalCenterline } from './geom';
import { leftPose, rightPoseAt } from './core';

const local = pieceLocalCenterline();

export function worldPiecesAt(t: number): { left: WireCenterline; right: WireCenterline } {
  return {
    left: transformCenterline(local, leftPose()),
    right: transformCenterline(local, rightPoseAt(t)),
  };
}

/** Along the published path: no solid interpenetration. */
export function pathClearAt(t: number): { clear: boolean; minDist: number } {
  const { left, right } = worldPiecesAt(t);
  return wiresClear(left, right, ESTIMATES.wireDiameterCm, 0.92);
}

export function samplePathClear(samples = 24): { ok: boolean; fails: number[]; minDist: number } {
  const fails: number[] = [];
  let minDist = Infinity;
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const r = pathClearAt(t);
    minDist = Math.min(minDist, r.minDist);
    if (!r.clear) fails.push(Number(t.toFixed(4)));
  }
  return { ok: fails.length === 0, fails, minDist };
}

export function fullySeparated(t = 1): boolean {
  const { left, right } = worldPiecesAt(t);
  const lc = centroid(left);
  const rc = centroid(right);
  const d = Math.hypot(lc[0] - rc[0], lc[1] - rc[1], lc[2] - rc[2]);
  return d > ESTIMATES.pieceHeightCm * 0.55 && pathClearAt(t).clear;
}

function centroid(pts: WireCenterline): [number, number, number] {
  let x = 0,
    y = 0,
    z = 0;
  for (const p of pts) {
    x += p[0];
    y += p[1];
    z += p[2];
  }
  const n = pts.length || 1;
  return [x / n, y / n, z / n];
}

function poseWorld(pose: RigidPose): WireCenterline {
  return transformCenterline(local, pose);
}

/**
 * Walk a forced rigid motion from the interlocking start right-pose.
 * Returns whether we hit solid interpenetration before becoming separated,
 * or remain linked (blocked).
 */
function forcedPathBlocked(
  stepPose: (i: number, base: RigidPose) => RigidPose,
  steps = 16,
): { blocked: boolean; detail: string } {
  const left = poseWorld(leftPose());
  const base = rightPoseAt(0);
  for (let i = 1; i <= steps; i++) {
    const pose = stepPose(i, base);
    const right = poseWorld(pose);
    const { clear, minDist } = wiresClear(left, right, ESTIMATES.wireDiameterCm, 0.92);
    const lc = centroid(left);
    const rc = centroid(right);
    const d = Math.hypot(lc[0] - rc[0], lc[1] - rc[1], lc[2] - rc[2]);
    const sep = d > ESTIMATES.pieceHeightCm * 0.55 && clear;
    if (sep) {
      return { blocked: false, detail: `unexpectedly separated at step ${i} minDist=${minDist.toFixed(3)}` };
    }
    if (!clear) {
      return { blocked: true, detail: `collision at step ${i} minDist=${minDist.toFixed(3)}` };
    }
  }
  return { blocked: true, detail: `still linked after ${steps} steps` };
}

/**
 * Negative set: wrong pulls/rotations from the interlocking start.
 * Each must be blocked (cannot fully separate cleanly via that motion).
 */
export function negativeBlocked(): Array<{ name: string; blocked: boolean; detail: string }> {
  const rows: Array<{ name: string; blocked: boolean; detail: string }> = [];

  rows.push({
    name: 'pull-+Y-no-flip',
    ...forcedPathBlocked((i, b) => ({
      position: [b.position[0], b.position[1] + i * 0.12, b.position[2]],
      euler: [...b.euler] as [number, number, number],
    })),
  });

  rows.push({
    name: 'pull--Y',
    ...forcedPathBlocked((i, b) => ({
      position: [b.position[0], b.position[1] - i * 0.12, b.position[2]],
      euler: [...b.euler] as [number, number, number],
    })),
  });

  rows.push({
    name: 'pull-+X',
    ...forcedPathBlocked((i, b) => ({
      position: [b.position[0] + i * 0.12, b.position[1], b.position[2]],
      euler: [...b.euler] as [number, number, number],
    })),
  });

  rows.push({
    name: 'rotate-+Z-then-pull',
    ...forcedPathBlocked((i, b) => ({
      position: [b.position[0], b.position[1] + i * 0.08, b.position[2]],
      euler: [b.euler[0], b.euler[1], b.euler[2] + (i / 16) * Math.PI],
    })),
  });

  rows.push({
    name: 'rotate-+Y-extra-then-pull',
    ...forcedPathBlocked((i, b) => ({
      position: [b.position[0], b.position[1] + i * 0.1, b.position[2]],
      euler: [b.euler[0], b.euler[1] + (i / 16) * Math.PI, b.euler[2]],
    })),
  });

  rows.push({
    name: 'half-flip-X-then-pull',
    ...forcedPathBlocked((i, b) => ({
      position: [b.position[0], b.position[1] + i * 0.1, b.position[2]],
      euler: [b.euler[0] + (i / 16) * (Math.PI * 0.5), b.euler[1], b.euler[2]],
    })),
  });

  return rows;
}
