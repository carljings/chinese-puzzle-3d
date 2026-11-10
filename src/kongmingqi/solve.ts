import {
  applyMove,
  cloneState,
  createState,
  findMove,
  isOccupied,
  isWon,
  legalMoves,
} from './core';
import type { BoardDef, Move, PegState } from './types';

/** DFS find any path to one peg (prefer center if preferCenter). */
export function solve(
  board: BoardDef,
  table: Move[],
  start?: PegState,
  opts: { preferCenter?: boolean; maxNodes?: number } = {},
): Move[] | null {
  const preferCenter = opts.preferCenter ?? true;
  const maxNodes = opts.maxNodes ?? 400_000;
  const root = start ? cloneState(start) : createState(board);
  let nodes = 0;
  const path: Move[] = [];

  function dfs(state: PegState): boolean {
    nodes++;
    if (nodes > maxNodes) return false;
    if (state.pegs === 1) {
      if (!preferCenter) return true;
      return isWon(state, board, true);
    }
    const moves = legalMoves(state, table);
    moves.sort((a, b) => {
      const ha = board.holes[a.to];
      const hb = board.holes[b.to];
      const ca = Math.abs(ha.x - 3) + Math.abs(ha.y - 3);
      const cb = Math.abs(hb.x - 3) + Math.abs(hb.y - 3);
      return ca - cb;
    });
    for (const m of moves) {
      const next = cloneState(state);
      applyMove(next, m);
      path.push(m);
      if (dfs(next)) return true;
      path.pop();
    }
    return false;
  }

  if (dfs(root)) return path.slice();
  return null;
}

/** Match current occupied mask against prefixes of the embedded solution. */
export function solutionPrefixIndex(board: BoardDef, table: Move[], state: PegState): number {
  if (!board.solution.length) return -1;
  let s = createState(board);
  if (s.occupied === state.occupied) return 0;
  for (let i = 0; i < board.solution.length; i++) {
    const [from, to] = board.solution[i];
    const m = findMove(table, from, to);
    if (!m || !applyMove(s, m)) return -1;
    if (s.occupied === state.occupied) return i + 1;
  }
  return -1;
}

export function hintMove(board: BoardDef, table: Move[], state: PegState): Move | null {
  const idx = solutionPrefixIndex(board, table, state);
  if (idx >= 0 && idx < board.solution.length) {
    const [from, to] = board.solution[idx];
    const m = findMove(table, from, to);
    if (m && isOccupied(state, m.from) && isOccupied(state, m.over) && !isOccupied(state, m.to)) {
      return m;
    }
  }
  const path = solve(board, table, state, { preferCenter: true, maxNodes: 250_000 });
  if (path && path.length) return path[0];
  const any = solve(board, table, state, { preferCenter: false, maxNodes: 150_000 });
  return any && any.length ? any[0] : null;
}

export function replaySolution(
  board: BoardDef,
  table: Move[],
  solution: Array<[number, number]>,
): PegState {
  const state = createState(board);
  for (const [from, to] of solution) {
    const m = findMove(table, from, to);
    if (!m || !applyMove(state, m)) {
      throw new Error(`bad solution step ${from}->${to} at moves=${state.moveCount}`);
    }
  }
  return state;
}

export function validateBoard(board: BoardDef): void {
  if (board.holes.length < 5) throw new Error('too few holes');
  if (board.startEmpty < 0 || board.startEmpty >= board.holes.length) throw new Error('bad startEmpty');
  if (board.goalCenter < 0 || board.goalCenter >= board.holes.length) throw new Error('bad goalCenter');
}
