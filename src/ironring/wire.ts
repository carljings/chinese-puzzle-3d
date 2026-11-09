/**
 * Iron-wire mesh helpers — reusable for PRODUCT-86 (十字扣) etc.
 *
 * API surface:
 * - `makeMetalMaterial(color?, metalness?, roughness?)` → MeshStandardMaterial
 * - `makeWireTube(centerline, radiusCm, material, tubularSegments?)` → Mesh
 * - `resampleCenterline(pts, count)` → evenly spaced samples
 */
import {
  CatmullRomCurve3,
  Mesh,
  MeshStandardMaterial,
  TubeGeometry,
  Vector3,
} from 'three';
import type { Vec3, WireCenterline } from './types';

export function makeMetalMaterial(
  color = '#c8d0d8',
  metalness = 0.92,
  roughness = 0.28,
): MeshStandardMaterial {
  return new MeshStandardMaterial({
    color,
    metalness,
    roughness,
    envMapIntensity: 1.25,
  });
}

export function resampleCenterline(pts: WireCenterline, count: number): WireCenterline {
  if (pts.length < 2) return pts.slice() as WireCenterline;
  const curve = new CatmullRomCurve3(
    pts.map((p) => new Vector3(p[0], p[1], p[2])),
    false,
    'centripetal',
  );
  return curve.getPoints(count).map((v) => [v.x, v.y, v.z] as Vec3);
}

export function makeWireTube(
  centerline: WireCenterline,
  radiusCm: number,
  material: MeshStandardMaterial,
  tubularSegments = 64,
  radialSegments = 10,
): Mesh {
  const pts = centerline.map((p) => new Vector3(p[0], p[1], p[2]));
  const curve = new CatmullRomCurve3(pts, false, 'centripetal');
  const geo = new TubeGeometry(curve, tubularSegments, radiusCm, radialSegments, false);
  return new Mesh(geo, material);
}

export const IRONRING_API = {
  makeMetalMaterial,
  makeWireTube,
  resampleCenterline,
} as const;
