import { describe, expect, it } from 'vitest';
import {
  applyMove,
  canMove,
  createState,
  findOverlap,
  isSolved,
  pieceIndex,
  toMove,
  AXES,
} from '../src/core/puzzle';
import type { Axis, Dir } from '../src/core/types';
import { loadLuban9 } from '../src/data/loadPuzzle';

const def = loadLuban9();

describe('luban9 data (PRODUCT-77, small pineapple)', () => {
  it('loads nine pieces with the published voxel counts and cites its source', () => {
    expect(def.id).toBe('luban9');
    expect(def.pieces).toHaveLength(9);
    const counts: Record<string, number> = Object.fromEntries(def.pieces.map((p) => [p.id, p.voxels.length]));
    // Published on chinesejoinery pineapple-small page / pineapplesmall3d module
    expect(counts).toEqual({ A: 18, B: 20, C: 19, E1: 11, D1: 12, F1: 13, D2: 12, D3: 12, E2: 11 });
    expect(def.sources?.length).toBeGreaterThan(0);
    expect(def.sources![0].url).toContain('chinesejoinery.com');
    expect(def.key).toBe('E2');
  });

  it('pieces do not overlap in the assembled state', () => {
    expect(findOverlap(createState(def))).toBeNull();
  });

  it('only the key piece can move from the start state', () => {
    const s = createState(def);
    const key = pieceIndex(def, def.key!);
    const movable: string[] = [];
    for (let p = 0; p < def.pieces.length; p++)
      for (let a = 0 as Axis; a < 3; a = (a + 1) as Axis)
        for (const d of [1, -1] as Dir[])
          if (canMove(s, p, a, d)) movable.push(`${def.pieces[p].id}${'xyz'[a]}${d > 0 ? '+' : '-'}`);
    expect(movable.length).toBeGreaterThan(0);
    expect(movable.every((m) => m.startsWith(def.pieces[key].id))).toBe(true);
  });
});

describe('luban9 solution', () => {
  it('replays the published sequence without interpenetration and fully disassembles', () => {
    const s = createState(def);
    expect(def.solution.length).toBeGreaterThan(0);
    expect(def.solution[0].piece).toBe(def.key);
    def.solution.forEach((m, i) => {
      expect(isSolved(s), `solved too early at step ${i}`).toBe(false);
      const mv = toMove(def, m);
      const r = applyMove(s, mv.piece, mv.axis, mv.dir);
      expect(r.moved, `step ${i + 1} ${m.piece} ${m.axis}${m.dir > 0 ? '+' : '-'} should be legal`).toBe(true);
      expect(findOverlap(s), `overlap after step ${i + 1}`).toBeNull();
    });
    expect(isSolved(s)).toBe(true);
    expect(def.pieces[s.removalOrder[0]].id).toBe(def.key);
  });

  it('reverse-replays the sequence back to the assembled pose without overlap', () => {
    const s = createState(def);
    for (const m of def.solution) {
      const mv = toMove(def, m);
      expect(applyMove(s, mv.piece, mv.axis, mv.dir).moved).toBe(true);
    }
    expect(isSolved(s)).toBe(true);
    // Clear removal flags but keep final offsets, then walk the moves backwards.
    s.removed = s.removed.map(() => false);
    expect(findOverlap(s)).toBeNull();
    for (const m of [...def.solution].reverse()) {
      const pi = pieceIndex(def, m.piece);
      const axis = AXES[m.axis];
      const dir = (-m.dir) as Dir;
      expect(canMove(s, pi, axis, dir), `reverse ${m.piece} ${m.axis}${-m.dir > 0 ? '+' : '-'}`).toBe(true);
      s.offsets[pi * 3 + axis] += dir;
      expect(findOverlap(s)).toBeNull();
    }
    for (let i = 0; i < s.offsets.length; i++) expect(s.offsets[i]).toBe(0);
  });
});
