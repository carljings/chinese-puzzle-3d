# ironring — public API (for PRODUCT-86+)

Reusable iron-wire helpers extracted while shipping PRODUCT-81 鸳鸯扣.

## Import
```ts
import {
  makeMetalMaterial,
  makeWireTube,
  resampleCenterline,
  transformCenterline,
  wiresClear,
  loadIronEnv,
  configureIronEnvTexture,
  type WireCenterline,
  type RigidPose,
  type IronEstimates,
} from '../ironring';
```

## Geometry contract
- A piece is a **polyline centerline** in cm (`WireCenterline`).
- World pose is `RigidPose` = translation + Euler XYZ radians.
- Solid radius = `wireDiameterCm / 2`. Two wires **interpenetrate** when
  `minPolylineDistance < wireDiameterCm` (see `wiresClear`).

## Functions
| Symbol | Role |
|---|---|
| `makeMetalMaterial` | `MeshStandardMaterial` metal preset |
| `makeWireTube` | Three.js `TubeGeometry` mesh along a centerline (default 256×16; mesh-only, not collision) |
| `resampleCenterline` | densify for collision / meshing |
| `transformCenterline` | apply rigid pose |
| `wiresClear` | collision predicate |
| `segmentDistance` / `minPolylineDistance` | low-level metrics |
| `loadIronEnv` / `configureIronEnvTexture` | pre-baked CubeUV studio env for low-tier metal (no runtime PMREM); load after first frame and fade `scene.environmentIntensity` |

## Non-goals
- Does **not** own puzzle-specific control points or solution paths.
- Does **not** run free rigid-body physics; games use guided paths + this collision check.
