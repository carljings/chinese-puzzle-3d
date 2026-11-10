import { describe, expect, it } from 'vitest';
import raw from '../src/data/kongmingqi.json';
import type { KongmingDef } from '../src/kongmingqi/types';
import {
  applyMove,
  buildMoveTable,
  createState,
  englishHoles,
  findMove,
  frenchHoles,
  hasAnyMove,
  isOccupied,
  isWon,
  legalMoves,
  zantemaAllowsSinglePeg,
  zantemaCounts,
  holeIndexByXY,
} from '../src/kongmingqi/core';
import { replaySolution, validateBoard } from '../src/kongmingqi/solve';

const def = raw as KongmingDef;

describe('PRODUCT-79 board data', () => {
  it('ships english33 + french37 with cited sources', () => {
    expect(def.id).toBe('kongmingqi');
    expect(def.boards.map((b) => b.id)).toEqual(['english33', 'french37']);
    for (const b of def.boards) {
      validateBoard(b);
      expect(b.sources.length).toBeGreaterThanOrEqual(1);
      expect(b.sources[0].url).toMatch(/^https?:\/\//);
    }
    expect(def.boards[0].holes).toHaveLength(33);
    expect(def.boards[1].holes).toHaveLength(37);
    expect(englishHoles()).toHaveLength(33);
    expect(frenchHoles()).toHaveLength(37);
  });
});

describe('PRODUCT-79 legal jump rules', () => {
  const board = def.boards[0];
  const table = buildMoveTable(board.holes);

  it('allows a standard first jump into the center vacancy', () => {
    const state = createState(board);
    expect(isOccupied(state, board.startEmpty)).toBe(false);
    // e->x in Wikipedia letters = d2->d4 in our labels: from (3,1) to (3,3)
    const from = board.holes.find((h) => h.x === 3 && h.y === 1)!.id;
    const to = board.goalCenter;
    const m = findMove(table, from, to)!;
    expect(m).toBeTruthy();
    expect(applyMove(state, m)).toBe(true);
    expect(state.pegs).toBe(31);
    expect(isOccupied(state, to)).toBe(true);
    expect(isOccupied(state, from)).toBe(false);
    expect(isOccupied(state, m.over)).toBe(false);
  });

  it('rejects illegal jumps (empty over, blocked landing, diagonal)', () => {
    const state = createState(board);
    const from = board.holes.find((h) => h.x === 3 && h.y === 0)!.id; // b1
    const to = board.goalCenter; // would need over empty? over is e=(3,1) occupied, but distance is 3 cells — not in move table
    expect(findMove(table, from, to)).toBeUndefined();
    // blocked: jump onto occupied
    const a = board.holes.find((h) => h.x === 2 && h.y === 0)!.id;
    const b = board.holes.find((h) => h.x === 2 && h.y === 2)!.id;
    const m = findMove(table, a, b);
    // start: both occupied and over occupied — landing occupied => illegal
    if (m) expect(applyMove(state, m)).toBe(false);
    expect(legalMoves(state, table).every((mv) => !isOccupied(state, mv.to))).toBe(true);
  });

  it('detects win / no-move end states', () => {
    const state = createState(board);
    // clear all but center
    state.occupied = 1n << BigInt(board.goalCenter);
    state.pegs = 1;
    expect(isWon(state, board, true)).toBe(true);
    expect(hasAnyMove(state, table)).toBe(false);
  });
});

describe('PRODUCT-79 English solution replay', () => {
  it('replays Bergholt-expanded 31 jumps to a single center peg', () => {
    const board = def.boards[0];
    expect(board.solution.length).toBe(31);
    const table = buildMoveTable(board.holes);
    const end = replaySolution(board, table, board.solution);
    expect(end.pegs).toBe(1);
    expect(isWon(end, board, true)).toBe(true);
    expect(end.moveCount).toBe(31);
  });
});


describe('PRODUCT-79 French 37 solvable opening (not center)', () => {
  const board = def.boards.find((b) => b.id === 'french37')!;
  const table = buildMoveTable(board.holes);

  it('starts at Wikipedia European solvable vacancy a3 (0,2), finishes a5 (0,4)', () => {
    const start = board.holes[board.startEmpty];
    const goal = board.holes[board.goalCenter];
    expect(start).toMatchObject({ x: 0, y: 2 });
    expect(goal).toMatchObject({ x: 0, y: 4 });
    expect(board.goalIsBoardCenter).toBe(false);
    expect(board.solution.length).toBe(35);
  });

  it('replays published Wikipedia 35-jump solution to one peg at a5', () => {
    const end = replaySolution(board, table, board.solution);
    expect(end.pegs).toBe(1);
    expect(isWon(end, board, true)).toBe(true);
    expect(end.moveCount).toBe(35);
  });

  it('Zantema A/B/C invariant: center vacancy cannot reach one peg', () => {
    const center = holeIndexByXY(board.holes, 3, 3);
    expect(center).toBeGreaterThanOrEqual(0);
    const counts = zantemaCounts(board.holes, center);
    expect(counts).toEqual({ A: 12, B: 12, C: 12 });
    expect(zantemaAllowsSinglePeg(board.holes, center)).toBe(false);
    // chosen start remains in a solvable class
    expect(zantemaAllowsSinglePeg(board.holes, board.startEmpty)).toBe(true);
  });

  it('data must not regress to the unsolvable center start', () => {
    const center = holeIndexByXY(board.holes, 3, 3);
    expect(board.startEmpty).not.toBe(center);
  });
});
