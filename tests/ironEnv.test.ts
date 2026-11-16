import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ClampToEdgeWrapping,
  CubeUVReflectionMapping,
  LinearFilter,
  LinearSRGBColorSpace,
  Texture,
} from 'three';
import {
  IRON_ENV_DEFAULT_INTENSITY,
  IRON_ENV_URL,
  configureIronEnvTexture,
} from '../src/ironring/env';

describe('pre-baked iron-wire environment (益智铁)', () => {
  it('ships a small CubeUV studio atlas', () => {
    const p = resolve('public', IRON_ENV_URL);
    expect(existsSync(p), p).toBe(true);
    const bytes = statSync(p).size;
    expect(bytes).toBeGreaterThan(800);
    expect(bytes).toBeLessThan(40_000);
    const png = readFileSync(p);
    expect(png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true);
  });

  it('marks the atlas as prefiltered CubeUV so three.js skips runtime PMREM', () => {
    const tex = new Texture();
    tex.flipY = true;
    tex.generateMipmaps = true;
    configureIronEnvTexture(tex);
    expect(tex.mapping).toBe(CubeUVReflectionMapping);
    expect(tex.flipY).toBe(false);
    expect(tex.generateMipmaps).toBe(false);
    expect(tex.minFilter).toBe(LinearFilter);
    expect(tex.magFilter).toBe(LinearFilter);
    expect(tex.wrapS).toBe(ClampToEdgeWrapping);
    expect(tex.colorSpace).toBe(LinearSRGBColorSpace);
    expect(IRON_ENV_DEFAULT_INTENSITY).toBeGreaterThan(0.5);
    expect(IRON_ENV_DEFAULT_INTENSITY).toBeLessThan(2);
  });

  it('81 low-tier boot loads the prebaked env after firstFrame', () => {
    const src = readFileSync(resolve('src/yuanyangkou/boot.ts'), 'utf8');
    expect(src).toMatch(/loadIronEnv/);
    expect(src).not.toMatch(/first-frame lights are the final look/);
    expect(src.indexOf('void applyEnv()')).toBeGreaterThan(src.indexOf("markBoot('firstFrame')"));
  });

  it('80 boot loads the prebaked env after firstFrame', () => {
    const src = readFileSync(resolve('src/jiulianhuan/boot.ts'), 'utf8');
    expect(src).toMatch(/loadIronEnv/);
    expect(src.indexOf('void applyEnv()')).toBeGreaterThan(src.indexOf("markBoot('firstFrame')"));
  });

  it('80 uses the same ACES tone mapping and material env intensity as 81 low-tier', () => {
    const src80 = readFileSync(resolve('src/jiulianhuan/boot.ts'), 'utf8');
    const src81 = readFileSync(resolve('src/yuanyangkou/boot.ts'), 'utf8');
    const metal = readFileSync(resolve('src/ironring/wire.ts'), 'utf8');
    expect(src80).toMatch(/ACESFilmicToneMapping/);
    expect(src81).toMatch(/ACESFilmicToneMapping/);
    expect(src80).toMatch(/toneMappingExposure = 1\.08/);
    expect(src81).toMatch(/toneMappingExposure = 1\.08/);
    expect(src80).toMatch(/envMapIntensity:\s*1\.45/);
    expect(metal).toMatch(/envMapIntensity:\s*1\.45/);
    expect(src80).toMatch(/IRON_ENV_DEFAULT_INTENSITY/);
  });
});
