import { describe, expect, it } from 'vitest';
import raw from '../src/data/huarongdao.json';
import type { HuarongDef } from '../src/huarong/types';
import { createState, findOverlap, isSolved, applyMove, occupancy, BOARD_W, BOARD_H } from '../src/huarong/core';
import { solveMinSteps, validateLayout } from '../src/huarong/solve';

const def = raw as HuarongDef;

describe('PRODUCT-78 Huarong Dao layouts', () => {
  it('ships three cited layouts including 横刀立马', () => {
    expect(def.layouts).toHaveLength(3);
    expect(def.layouts.map((l) => l.id)).toEqual(['hengdaolima', 'zhihuiruoding', 'jiangyongcaoying']);
    expect(def.layouts[0].name.zh).toBe('横刀立马');
    for (const l of def.layouts) {
      expect(l.sources.length).toBeGreaterThan(0);
      expect(l.sources[0].url).toMatch(/^https?:\/\//);
      expect(l.solution.length).toBe(l.minSteps);
    }
  });

  it('layouts fit the board with no overlap (2 empty cells)', () => {
    for (const l of def.layouts) {
      validateLayout(l);
      const s = createState(l);
      expect(findOverlap(s)).toBe(false);
      const g = occupancy(s);
      expect([...g].filter((v) => v === -1)).toHaveLength(2);
    }
  });

  it('embedded solutions replay to a solved position without overlap', () => {
    for (const l of def.layouts) {
      const s = createState(l);
      for (const m of l.solution) {
        expect(applyMove(s, m), `${l.id} ${m.piece}->${m.x},${m.y}`).toBe(true);
        expect(findOverlap(s)).toBe(false);
        // pieces stay in board
        for (const p of s.poses) {
          expect(p.x).toBeGreaterThanOrEqual(0);
          expect(p.y).toBeGreaterThanOrEqual(0);
          expect(p.x + p.w).toBeLessThanOrEqual(BOARD_W);
          expect(p.y + p.h).toBeLessThanOrEqual(BOARD_H);
        }
      }
      expect(isSolved(s), l.id).toBe(true);
      expect(s.moveCount).toBe(l.minSteps);
    }
  });
});

describe('PRODUCT-78 BFS shortest paths (counting: one piece relocation = 1 step)', () => {
  it(
    'matches published minima: 横刀立马 81, 指挥若定 70, 将拥曹营 72',
    () => {
      const expectMap: Record<string, number> = {
        hengdaolima: 81,
        zhihuiruoding: 70,
        jiangyongcaoying: 72,
      };
      for (const l of def.layouts) {
        const n = solveMinSteps(l);
        expect(n, l.id).toBe(expectMap[l.id]);
        expect(l.minSteps).toBe(n);
      }
    },
    180_000,
  );
});
