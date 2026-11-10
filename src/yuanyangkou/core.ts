/**
 * Guided-path state for 鸳鸯扣.
 *
 * Published solution (Douyin 7629890241386383375 transcript):
 *   1. Hold LEFT fixed
 *   2. Flip RIGHT 180° from below
 *   3. Pull out upward
 * Reverse for reassembly.
 *
 * Progress t ∈ [0,1] parametrizes that path. Drag is projected onto t.
 *
 * Rest poses / pivot are ESTIMATE values photo-guided and collision-tuned
 * (see tests; all marked ESTIMATE).
 */
import type { RigidPose, Vec3 } from '../ironring';
import { ESTIMATES } from './geom';

export type DuckState = {
  /** 0 = interlocked start, 1 = fully separated. */
  t: number;
  moveCount: number;
  solved: boolean;
};

export function createState(): DuckState {
  return { t: 0, moveCount: 0, solved: false };
}

export function cloneState(s: DuckState): DuckState {
  return { ...s };
}

/** Left piece stays fixed for the published solution. */
export function leftPose(): RigidPose {
  // ESTIMATE — photo5 shallow V / interlock framing
  return { position: [-0.35, 0, 0], euler: [0, 0, 0.12] };
}

/** ESTIMATE interlocking rest for the right piece (collision-tuned). */
const REST_POS: Vec3 = [0.75, -0.4, 0.2]; // ESTIMATE
const REST_EULER: Vec3 = [0, Math.PI, 0.12]; // ESTIMATE — rotY π faces congruent note
/** ESTIMATE flip pivot Y (from below). */
const PIVOT_Y = 0; // ESTIMATE

/**
 * Right piece pose along the published path.
 * Phase A (0–0.5): flip 180° about +X from below.
 * Phase B (0.5–1): pull upward (+Y) and slightly outward.
 */
export function rightPoseAt(t: number): RigidPose {
  const u = Math.min(1, Math.max(0, t));
  const flipEnd = 0.5;

  if (u <= flipEnd) {
    const a = u / flipEnd;
    const angle = a * Math.PI; // 180° from below
    const rel: Vec3 = [REST_POS[0], REST_POS[1] - PIVOT_Y, REST_POS[2]];
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return {
      position: [rel[0], c * rel[1] - s * rel[2] + PIVOT_Y, s * rel[1] + c * rel[2]],
      euler: [REST_EULER[0] + angle, REST_EULER[1], REST_EULER[2]],
    };
  }

  const b = (u - flipEnd) / (1 - flipEnd);
  const after = rightPoseAt(flipEnd);
  const lift = b * (ESTIMATES.pieceHeightCm * 1.1); // ESTIMATE pull-out distance
  const out = b * 0.6; // ESTIMATE lateral clear
  return {
    position: [after.position[0] + out, after.position[1] + lift, after.position[2]],
    euler: after.euler,
  };
}

export function isSeparated(t: number): boolean {
  return t >= 0.999;
}

/** Clamp drag delta into progress change (guided path). */
export function applyDragProgress(state: DuckState, dProgress: number): DuckState {
  const next = Math.min(1, Math.max(0, state.t + dProgress));
  const moved = Math.abs(next - state.t) > 1e-6;
  return {
    t: next,
    moveCount: state.moveCount + (moved ? 1 : 0),
    solved: isSeparated(next),
  };
}

export function resetState(): DuckState {
  return createState();
}
