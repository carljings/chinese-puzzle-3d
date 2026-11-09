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
import { loadLuban12 } from '../src/data/loadPuzzle';

const def = loadLuban12();

describe('luban12 data (PRODUCT-83, Altekruse / twelve-piece)', () => {
  it('loads twelve identical SOS pieces and cites Chinese Joinery CC BY 4.0', () => {
    expect(def.id).toBe('luban12');
    expect(def.pieces).toHaveLength(12);
    for (const p of def.pieces) expect(p.voxels.length).toBe(12);
    expect(def.sources?.length).toBeGreaterThan(0);
    expect(def.sources![0].url).toContain('chinesejoinery.com');
    expect(def.sources![0].url).toContain('twelve-piece');
    expect(def.sources![0].licence).toBe('CC BY 4.0');
    expect(def.key).toBe(def.solution[0].piece);
  });

  it('pieces do not overlap in the assembled state', () => {
    expect(findOverlap(createState(def))).toBeNull();
  });

  it('assembled state has at least one legal unit move (playable without group moves)', () => {
    const s = createState(def);
    let n = 0;
    for (let p = 0; p < def.pieces.length; p++)
      for (let a = 0 as Axis; a < 3; a = (a + 1) as Axis)
        for (const d of [1, -1] as Dir[]) if (canMove(s, p, a, d)) n++;
    expect(n).toBeGreaterThan(0);
  });
});

describe('luban12 solution', () => {
  it('replays the searched sequence without interpenetration and fully disassembles', () => {
    const s = createState(def);
    expect(def.solution.length).toBe(18);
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
