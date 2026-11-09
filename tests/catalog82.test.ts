import { describe, expect, it } from 'vitest';
import { CATALOG, findEntry, playableIds } from '../src/data/catalog';
import { parseHash } from '../src/router';

describe('PRODUCT-82 catalog', () => {
  it('lists exactly 10 toys in the agreed order', () => {
    expect(CATALOG).toHaveLength(10);
    expect(CATALOG.map((c) => c.name.zh)).toEqual([
      '六根鲁班锁',
      '九根鲁班锁',
      '十二根鲁班锁',
      '八角球',
      '华容道',
      '孔明棋',
      '七巧板',
      '九连环',
      '鸳鸯扣',
      '十字扣',
    ]);
  });

  it('only the six-stick lock is playable for now', () => {
    expect(playableIds()).toEqual(['luban6']);
    for (const e of CATALOG) {
      if (e.id === 'luban6') expect(e.status).toBe('playable');
      else expect(e.status).toBe('coming');
    }
  });

  it('every entry has id, blurb, accent and glyph (data-driven)', () => {
    const ids = new Set<string>();
    for (const e of CATALOG) {
      expect(e.id).toMatch(/^[a-z][a-z0-9-]*$/);
      expect(ids.has(e.id)).toBe(false);
      ids.add(e.id);
      expect(e.name.zh.length).toBeGreaterThan(0);
      expect(e.blurb.length).toBeGreaterThan(4);
      expect(e.accent).toMatch(/^#/);
      expect(e.glyph.length).toBeGreaterThan(0);
    }
  });

  it('findEntry looks up by id', () => {
    expect(findEntry('luban6')?.name.zh).toBe('六根鲁班锁');
    expect(findEntry('missing')).toBeUndefined();
  });
});

describe('PRODUCT-82 hash router', () => {
  it('empty / pound-only hash → picker', () => {
    expect(parseHash('').kind).toBe('picker');
    expect(parseHash('#').kind).toBe('picker');
    expect(parseHash('#/').kind).toBe('picker');
  });

  it('playable deep-link opens the game', () => {
    const r = parseHash('#luban6');
    expect(r).toEqual({ kind: 'game', id: 'luban6', entry: findEntry('luban6') });
    expect(parseHash('#/luban6').kind).toBe('game');
  });

  it('coming-soon or unknown ids fall back to picker (no 404)', () => {
    expect(parseHash('#luban9').kind).toBe('picker');
    expect(parseHash('#nope').kind).toBe('picker');
  });
});
