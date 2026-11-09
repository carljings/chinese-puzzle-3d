import type { Vec3, WireCenterline, RigidPose } from './types';

export function dist(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** Closest distance between two finite 3D segments. */
export function segmentDistance(p0: Vec3, p1: Vec3, q0: Vec3, q1: Vec3): number {
  const u: Vec3 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  const v: Vec3 = [q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]];
  const w: Vec3 = [p0[0] - q0[0], p0[1] - q0[1], p0[2] - q0[2]];
  const a = u[0] * u[0] + u[1] * u[1] + u[2] * u[2];
  const b = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const c = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
  const d = u[0] * w[0] + u[1] * w[1] + u[2] * w[2];
  const e = v[0] * w[0] + v[1] * w[1] + v[2] * w[2];
  const D = a * c - b * b;
  let sc: number, sN: number, sD = D;
  let tc: number, tN: number, tD = D;
  if (D < 1e-12) {
    sN = 0;
    sD = 1;
    tN = e;
    tD = c;
  } else {
    sN = b * e - c * d;
    tN = a * e - b * d;
    if (sN < 0) {
      sN = 0;
      tN = e;
      tD = c;
    } else if (sN > sD) {
      sN = sD;
      tN = e + b;
      tD = c;
    }
  }
  if (tN < 0) {
    tN = 0;
    sN = -d < 0 ? 0 : -d > a ? a : -d;
    sD = a;
  } else if (tN > tD) {
    tN = tD;
    const tmp = -d + b;
    sN = tmp < 0 ? 0 : tmp > a ? a : tmp;
    sD = a;
  }
  sc = Math.abs(sD) < 1e-12 ? 0 : sN / sD;
  tc = Math.abs(tD) < 1e-12 ? 0 : tN / tD;
  const dx = w[0] + sc * u[0] - tc * v[0];
  const dy = w[1] + sc * u[1] - tc * v[1];
  const dz = w[2] + sc * u[2] - tc * v[2];
  return Math.hypot(dx, dy, dz);
}

export function minPolylineDistance(A: WireCenterline, B: WireCenterline): number {
  let m = Infinity;
  for (let i = 0; i < A.length - 1; i++) {
    for (let j = 0; j < B.length - 1; j++) {
      m = Math.min(m, segmentDistance(A[i], A[i + 1], B[j], B[j + 1]));
    }
  }
  return m;
}

function rotX(v: Vec3, a: number): Vec3 {
  const c = Math.cos(a), s = Math.sin(a);
  return [v[0], c * v[1] - s * v[2], s * v[1] + c * v[2]];
}
function rotY(v: Vec3, a: number): Vec3 {
  const c = Math.cos(a), s = Math.sin(a);
  return [c * v[0] + s * v[2], v[1], -s * v[0] + c * v[2]];
}
function rotZ(v: Vec3, a: number): Vec3 {
  const c = Math.cos(a), s = Math.sin(a);
  return [c * v[0] - s * v[1], s * v[0] + c * v[1], v[2]];
}

/** Apply RigidPose (euler XYZ intrinsic) to a local centerline. */
export function transformCenterline(local: WireCenterline, pose: RigidPose): WireCenterline {
  const [ex, ey, ez] = pose.euler;
  const [px, py, pz] = pose.position;
  return local.map((p) => {
    let q = rotX(p, ex);
    q = rotY(q, ey);
    q = rotZ(q, ez);
    return [q[0] + px, q[1] + py, q[2] + pz] as Vec3;
  });
}

/**
 * Two solid wires interpenetrate if centerline distance < wireDiameter
 * (cylinder radius sum). Returns true if CLEAR (no interpenetration).
 */
export function wiresClear(
  A: WireCenterline,
  B: WireCenterline,
  wireDiameterCm: number,
  /** Allow slightly closer than 1.0× diameter for numerical / linked-gap cases. */
  factor = 0.98,
): { clear: boolean; minDist: number } {
  const minDist = minPolylineDistance(A, B);
  return { clear: minDist >= wireDiameterCm * factor, minDist };
}
