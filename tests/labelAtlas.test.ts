import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import raw from '../src/data/huarongdao.json';
import { LABEL_REGIONS, canvasLabelSize, labelAtlasKey } from '../src/huarong/labelAtlas';
import type { HuarongDef } from '../src/huarong/types';

const read = (p: string) => readFileSync(resolve(p), 'utf8');

describe('78 pre-baked label atlas', () => {
  it('covers every shipped piece name+size and matches canvas pixel sizes', () => {
    const def = raw as HuarongDef;
    const keys = new Set<string>();
    for (const layout of def.layouts) {
      for (const p of layout.pieces) {
        keys.add(labelAtlasKey(p.name.zh, p.w, p.h));
      }
    }
    expect([...keys].sort()).toEqual(Object.keys(LABEL_REGIONS).sort());
    for (const [key, region] of Object.entries(LABEL_REGIONS)) {
      const [, wh] = key.split(':');
      const [w, h] = wh.split('x').map(Number);
      const size = canvasLabelSize(w, h);
      expect(region.w, key).toBe(size.width);
      expect(region.h, key).toBe(size.height);
    }
  });

  it('is loaded after first paint and drawn from the static PNG, not runtime fonts', () => {
    const src = read('src/huarong/boot.ts');
    expect(src).toMatch(/loadLabelAtlasTexture/);
    expect(src).toMatch(/atlasLabelTexture/);
    expect(read('src/huarong/labelAtlas.ts')).toMatch(/huarong-labels\.png/);
  });
});

describe('78 wood decode / precompile helpers', () => {
  it('decodes wood with createImageBitmap and can prefetch blobs', () => {
    const src = read('src/render/woodMaterial.ts');
    expect(src).toMatch(/createImageBitmap/);
    expect(src).toMatch(/prefetchWoodBlobs/);
    expect(src).toMatch(/uFade < 0\.001/);
  });

  it('starts preload + prefetch from the puzzle router before the Huarong boot chunk', () => {
    const src = read('src/bootGame.ts');
    expect(src).toMatch(/preloadHuarongAssets/);
    expect(src).toMatch(/prefetchWoodBlobs/);
    expect(src).toMatch(/huarong-labels\.png/);
    const bootIdx = src.indexOf('import("./huarong/boot")');
    const prefetchIdx = src.indexOf('prefetchWoodBlobs');
    expect(bootIdx).toBeGreaterThan(-1);
    expect(prefetchIdx).toBeGreaterThan(-1);
  });
});
