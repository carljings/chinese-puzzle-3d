# env/iron-studio.png

Pre-filtered CubeUV studio lighting for low-tier 益智铁 (iron-wire) puzzles.

- Generated at bake time by `tools/bake-iron-env.mjs` from a procedural
  studio (warm key / cool fill / overhead lamp / warm floor). No third-party
  HDR is bundled.
- Layout matches three.js r170 `PMREMGenerator` CubeUV (cubeSize 32 → 336×128).
- Stored as 8-bit linear PNG. Runtime loader sets `CubeUVReflectionMapping`
  so `WebGLCubeUVMaps` will not run PMREM again.
- To regenerate: `node tools/bake-iron-env.mjs` (needs Chrome / puppeteer-core
  or playwright-core). The checked-in PNG is the source of truth for builds.
