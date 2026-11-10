/** Reusable iron-wire / 益智铁 primitives (PRODUCT-81; API for PRODUCT-86). */

export type Vec3 = [number, number, number];

/** A rigid wire piece: ordered centerline samples in local space (cm). */
export type WireCenterline = Vec3[];

export type RigidPose = {
  /** Translation of local origin in world (cm). */
  position: Vec3;
  /** Intrinsic XYZ Euler radians (local → world). */
  euler: Vec3;
};

export type IronEstimates = {
  /** ESTIMATE — wire diameter (cm). */
  wireDiameterCm: number;
  /** ESTIMATE — overall piece height (cm). */
  pieceHeightCm: number;
  /** ESTIMATE — loop outer diameter (cm). */
  loopOuterDiameterCm: number;
  /** ESTIMATE — working gap at stem crossing (cm, clear aperture). */
  gapWidthCm: number;
  /** ESTIMATE — bend centerline radius of loops (cm). */
  bendRadiusCm: number;
};
