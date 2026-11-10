import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(resolve(p), 'utf8');

function firstFrameIndex(src: string): number {
  const marks = ["markBoot('firstFrame')", 'markBoot("firstFrame")', "mark('firstFrame')"];
  for (const m of marks) {
    const i = src.indexOf(m);
    if (i >= 0) return i;
  }
  throw new Error('no firstFrame mark in source');
}

describe('first render does not await texture / baked mesh / env work', () => {
  it('78 starts wood decode in parallel and only awaits it after firstFrame', () => {
    const src = read('src/huarong/boot.ts');
    const mark = firstFrameIndex(src);
    expect(src.slice(0, mark)).toMatch(/renderer\.render\(\s*scene,\s*camera\s*\)/);
    expect(src.slice(0, mark)).not.toMatch(/await\s+woodPromise/);
    expect(src.slice(0, mark)).not.toMatch(/await\s+loadWoodTextures/);
    expect(src.indexOf('await Promise.all([woodPromise')).toBeGreaterThan(mark);
    expect(src.slice(0, mark)).not.toMatch(/await\s+atlasPromise/);
    expect(src.slice(0, mark)).not.toMatch(/await\s+loadLabelAtlasTexture/);
    expect(src).toMatch(/loadLabelAtlasTexture/);
    expect(src.indexOf('compileWoodProgram')).toBeGreaterThan(mark);
    // Plain frame must crossfade to wood (debug ?fadePause=1 is the only skip).
    expect(src).not.toMatch(/woodResolvedBeforeFirstFrame\s*\|\|/);
  });

  it('79 loads wood only inside upgradeLook, invoked after firstFrame', () => {
    const src = read('src/kongmingqi/boot.ts');
    const mark = firstFrameIndex(src);
    expect(src.indexOf('void upgradeLook()')).toBeGreaterThan(mark);
    expect(src).not.toMatch(/await\s+upgradeLook/);
    expect(src).toMatch(/await import\('\.\.\/render\/woodMaterial'\)/);
  });

  it('80 applies the prebaked iron env only after firstFrame (no runtime PMREM)', () => {
    const src = read('src/jiulianhuan/boot.ts');
    const mark = firstFrameIndex(src);
    expect(src.indexOf('void applyEnv()')).toBeGreaterThan(mark);
    expect(src).toMatch(/loadIronEnv/);
    expect(src).not.toMatch(/loadWoodTextures|loadBakedMeshes|PMREMGenerator|fromScene\(/);
  });

  it('81 applies environment only after firstFrame (prebaked on low, PMREM on mid/high)', () => {
    const src = read('src/yuanyangkou/boot.ts');
    const mark = firstFrameIndex(src);
    const applyCall = src.indexOf('void applyEnv()');
    expect(applyCall).toBeGreaterThan(mark);
  });

  it('83 / luban starts upgrade after the first-frame rAF is scheduled', () => {
    const src = read('src/bootLuban.ts');
    expect(src.indexOf('handles.upgrade()')).toBeGreaterThan(src.indexOf('requestAnimationFrame(frame)'));
    expect(src.indexOf("markBoot('firstFrame')")).toBeGreaterThan(-1);
    const scene = read('src/render/scene.ts');
    expect(scene).toMatch(/await import\('\.\/upgrade'\)/);
    expect(scene).not.toMatch(/loadWoodTextures|loadBakedMeshes/);
    const upgrade = read('src/render/upgrade.ts');
    expect(upgrade).toMatch(/loadBakedMeshes/);
    expect(upgrade).toMatch(/loadWoodTextures/);
  });
});
