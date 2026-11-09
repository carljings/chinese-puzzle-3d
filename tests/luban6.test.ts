import { describe, expect, it } from 'vitest';
import {
  applyMove,
  canMove,
  createState,
  findOverlap,
  isSolved,
  pieceIndex,
  resetState,
  toMove,
} from '../src/core/puzzle';
import type { Axis, Dir } from '../src/core/types';
import { loadLuban6 } from '../src/data/loadPuzzle';
import { bfsSolve } from './bfs';

const def = loadLuban6();

describe('luban6 data', () => {
  it('loads six pieces with integer voxels', () => {
    expect(def.id).toBe('luban6');
    expect(def.pieces).toHaveLength(6);
    for (const p of def.pieces) expect(p.voxels.length).toBeGreaterThan(0);
  });

  it('pieces do not overlap in the start state', () => {
    expect(findOverlap(createState(def))).toBeNull();
  });

  it('only the key piece can move from the start state (assembly is locked)', () => {
    const s = createState(def);
    const key = pieceIndex(def, def.key!);
    const movable: string[] = [];
    for (let p = 0; p < 6; p++)
      for (let a = 0 as Axis; a < 3; a = (a + 1) as Axis)
        for (const d of [1, -1] as Dir[]) if (canMove(s, p, a, d)) movable.push(`${def.pieces[p].id}${'xyz'[a]}${d > 0 ? '+' : '-'}`);
    expect(movable.length).toBeGreaterThan(0);
    expect(movable.every((m) => m.startsWith(def.pieces[key].id))).toBe(true);
  });
});

describe('moves', () => {
  it('a wrong move is blocked and leaves state unchanged', () => {
    const s = createState(def);
    const before = Array.from(s.offsets);
    const b = pieceIndex(def, 'B');
    expect(canMove(s, b, 0, 1)).toBe(false);
    expect(applyMove(s, b, 0, 1).moved).toBe(false);
    // Every non-key piece is blocked in every direction.
    for (let p = 0; p < 6; p++) {
      if (def.pieces[p].id === def.key) continue;
      for (let a = 0 as Axis; a < 3; a = (a + 1) as Axis)
        for (const d of [1, -1] as Dir[]) expect(applyMove(s, p, a, d).moved).toBe(false);
    }
    expect(Array.from(s.offsets)).toEqual(before);
    expect(s.moveCount).toBe(0);
  });

  it('moving a piece back reverses the state', () => {
    const s = createState(def);
    const start = Array.from(s.offsets);
    const a = pieceIndex(def, 'A');
    expect(applyMove(s, a, 0, 1).moved).toBe(true);
    expect(Array.from(s.offsets)).not.toEqual(start);
    expect(applyMove(s, a, 0, -1).moved).toBe(true);
    expect(Array.from(s.offsets)).toEqual(start);
    expect(s.removed.every((r) => !r)).toBe(true);
  });

  it('reset restores the start state', () => {
    const s = createState(def);
    for (const m of def.solution.slice(0, 8)) {
      const mv = toMove(def, m);
      applyMove(s, mv.piece, mv.axis, mv.dir);
    }
    expect(s.moveCount).toBeGreaterThan(0);
    resetState(s, def);
    const fresh = createState(def);
    expect(Array.from(s.offsets)).toEqual(Array.from(fresh.offsets));
    expect(s.removed).toEqual(fresh.removed);
    expect(s.moveCount).toBe(0);
  });
});

describe('solution', () => {
  it('the listed disassembly sequence is legal step by step and ends solved, key first', () => {
    const s = createState(def);
    expect(def.solution.length).toBeGreaterThan(0);
    expect(def.solution[0].piece).toBe(def.key);
    def.solution.forEach((m, i) => {
      expect(isSolved(s), `solved too early at step ${i}`).toBe(false);
      const mv = toMove(def, m);
      const r = applyMove(s, mv.piece, mv.axis, mv.dir);
      expect(r.moved, `step ${i + 1} ${m.piece} ${m.axis}${m.dir} should be legal`).toBe(true);
      expect(findOverlap(s), `overlap after step ${i + 1}`).toBeNull();
    });
    expect(isSolved(s)).toBe(true);
    // Key is the first piece to come out.
    expect(def.pieces[s.removalOrder[0]].id).toBe(def.key);
  });

  it('BFS from the start state reaches a solved state', () => {
    const { path, visited } = bfsSolve(createState(def));
    expect(path, `BFS visited ${visited} states without solving`).not.toBeNull();
    // Replay the BFS path to double-check it.
    const s = createState(def);
    for (const m of path!) expect(applyMove(s, m.piece, m.axis, m.dir).moved).toBe(true);
    expect(isSolved(s)).toBe(true);
    console.log(`BFS: solved in ${path!.length} steps, ${visited} states visited`);
  });

  it('a modified data file (shortened stick) still builds a valid state', () => {
    const edited = structuredClone(def);
    // Remove the outermost end voxels of the key -> shorter stick.
    const key = edited.pieces.find((p) => p.id === edited.key)!;
    key.voxels = key.voxels.filter((v) => v[0] !== 2);
    const s = createState(edited);
    expect(s.pieces[0].max[0]).toBe(1);
    expect(findOverlap(s)).toBeNull();
  });
});
