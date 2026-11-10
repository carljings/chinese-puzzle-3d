/**
 * @module ironring
 * Reusable 益智铁 (iron-wire disentanglement) primitives.
 *
 * ## Public API (stable for PRODUCT-86 十字扣)
 * - types: `Vec3`, `WireCenterline`, `RigidPose`, `IronEstimates`
 * - collision: `segmentDistance`, `minPolylineDistance`, `transformCenterline`, `wiresClear`
 * - wire: `makeMetalMaterial`, `makeWireTube`, `resampleCenterline`, `IRONRING_API`
 * - env: `loadIronEnv`, `configureIronEnvTexture` (pre-baked studio, no runtime PMREM)
 *
 * Pieces are rigid polylines; collision treats wires as cylinders of diameter
 * `IronEstimates.wireDiameterCm`. Games own their control-point geometry and
 * guided paths; this module does not invent puzzle shapes.
 */
export type { Vec3, WireCenterline, RigidPose, IronEstimates } from './types';
export {
  dist,
  segmentDistance,
  minPolylineDistance,
  transformCenterline,
  wiresClear,
} from './collision';
export {
  makeMetalMaterial,
  makeWireTube,
  resampleCenterline,
  IRONRING_API,
} from './wire';
export {
  loadIronEnv,
  configureIronEnvTexture,
  IRON_ENV_DEFAULT_INTENSITY,
  IRON_ENV_URL,
} from './env';
