/**
 * Iron-wire mesh helpers — reusable for PRODUCT-86 (十字扣) etc.
 *
 * API surface:
 * - `makeMetalMaterial(color?, metalness?, roughness?)` → MeshStandardMaterial
 * - `makeWireTube(centerline, radiusCm, material, tubularSegments?, radialSegments?)` → Mesh
 * - `resampleCenterline(pts, count)` → evenly spaced samples
 *
 * Segment defaults are high enough for smooth bends and a round cross-section.
 * Collision code never uses these meshes — only the polyline centerline.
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
  metalness = 0.94,
  roughness = 0.18,
): MeshStandardMaterial {
  return new MeshStandardMaterial({
    color,
    metalness,
    roughness,
    envMapIntensity: 1.45,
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

/**
 * Tube mesh along a centerline.
 * Defaults (256 × 16) keep triangle counts reasonable (~8k tris/piece);
 * callers may pass LOD (e.g. 192×12 low, 320×20 high).
 * Does not mutate the collision polyline.
 */
export function makeWireTube(
  centerline: WireCenterline,
  radiusCm: number,
  material: MeshStandardMaterial,
  tubularSegments = 256,
  radialSegments = 16,
): Mesh {
  const pts = centerline.map((p) => new Vector3(p[0], p[1], p[2]));
  const curve = new CatmullRomCurve3(pts, false, 'centripetal');
  const geo = new TubeGeometry(curve, tubularSegments, radiusCm, radialSegments, false);
  const mesh = new Mesh(geo, material);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

export const IRONRING_API = {
  makeMetalMaterial,
  makeWireTube,
  resampleCenterline,
} as const;
