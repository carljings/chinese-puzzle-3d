import type { BoardDef, Hole, Move, PegState } from './types';

export function englishHoles(): Hole[] {
  const holes: Hole[] = [];
  let id = 0;
  const files = 'abcdefg';
  for (let y = 0; y < 7; y++) {
    for (let x = 0; x < 7; x++) {
      const onCross = (x >= 2 && x <= 4) || (y >= 2 && y <= 4);
      if (!onCross) continue;
      holes.push({ id, x, y, label: `${files[x]}${y + 1}` });
      id++;
    }
  }
  return holes;
}

/** French / European 37-hole diamond. */
export function frenchHoles(): Hole[] {
  const holes: Hole[] = [];
  let id = 0;
  const files = 'abcdefg';
  for (let y = 0; y < 7; y++) {
    for (let x = 0; x < 7; x++) {
      let ok = false;
      if ((y === 0 || y === 6) && x >= 2 && x <= 4) ok = true;
      else if ((y === 1 || y === 5) && x >= 1 && x <= 5) ok = true;
      else if (y >= 2 && y <= 4) ok = true;
      if (!ok) continue;
      holes.push({ id, x, y, label: `${files[x]}${y + 1}` });
      id++;
    }
  }
  return holes;
}

export function holeIndexByXY(holes: Hole[], x: number, y: number): number {
  const h = holes.find((q) => q.x === x && q.y === y);
  return h ? h.id : -1;
}

export function buildMoveTable(holes: Hole[]): Move[] {
  const moves: Move[] = [];
  const dirs: Array<[number, number]> = [
    [2, 0],
    [-2, 0],
    [0, 2],
    [0, -2],
  ];
  for (const h of holes) {
    for (const [dx, dy] of dirs) {
      const to = holeIndexByXY(holes, h.x + dx, h.y + dy);
      const over = holeIndexByXY(holes, h.x + dx / 2, h.y + dy / 2);
      if (to >= 0 && over >= 0) moves.push({ from: h.id, over, to });
    }
  }
  return moves;
}

export function createState(board: BoardDef): PegState {
  let occupied = 0n;
  for (const h of board.holes) {
    if (h.id !== board.startEmpty) occupied |= 1n << BigInt(h.id);
  }
  return { occupied, pegs: board.holes.length - 1, moveCount: 0 };
}

export function isOccupied(state: PegState, id: number): boolean {
  return ((state.occupied >> BigInt(id)) & 1n) === 1n;
}

export function cloneState(s: PegState): PegState {
  return { occupied: s.occupied, pegs: s.pegs, moveCount: s.moveCount };
}

export function applyMove(state: PegState, move: Move): boolean {
  if (!isOccupied(state, move.from) || !isOccupied(state, move.over) || isOccupied(state, move.to)) {
    return false;
  }
  state.occupied &= ~(1n << BigInt(move.from));
  state.occupied &= ~(1n << BigInt(move.over));
  state.occupied |= 1n << BigInt(move.to);
  state.pegs -= 1;
  state.moveCount += 1;
  return true;
}

export function legalMoves(state: PegState, table: Move[]): Move[] {
  return table.filter(
    (m) => isOccupied(state, m.from) && isOccupied(state, m.over) && !isOccupied(state, m.to),
  );
}

export function isWon(state: PegState, board: BoardDef, requireCenter = false): boolean {
  if (state.pegs !== 1) return false;
  if (!requireCenter) return true;
  return isOccupied(state, board.goalCenter);
}

export function hasAnyMove(state: PegState, table: Move[]): boolean {
  return legalMoves(state, table).length > 0;
}

export function findMove(table: Move[], from: number, to: number): Move | undefined {
  return table.find((m) => m.from === from && m.to === to);
}

/** Wikipedia / Hans Zantema A·B·C diagonal labels for the European 7×7 embedding. */
const ZANTEMA_ABC: Array<Array<'A' | 'B' | 'C' | null>> = [
  [null, null, 'A', 'B', 'C', null, null],
  [null, 'A', 'B', 'C', 'A', 'B', null],
  ['A', 'B', 'C', 'A', 'B', 'C', 'A'],
  ['B', 'C', 'A', 'B', 'C', 'A', 'B'],
  ['C', 'A', 'B', 'C', 'A', 'B', 'C'],
  [null, 'B', 'C', 'A', 'B', 'C', null],
  [null, null, 'A', 'B', 'C', null, null],
];

export function zantemaCounts(holes: Hole[], emptyId: number): { A: number; B: number; C: number } {
  const c = { A: 0, B: 0, C: 0 };
  for (const h of holes) {
    if (h.id === emptyId) continue;
    const lab = ZANTEMA_ABC[h.y]?.[h.x];
    if (!lab) throw new Error(`hole (${h.x},${h.y}) outside Zantema map`);
    c[lab]++;
  }
  return c;
}

/**
 * Zantema invariant: each move flips the parity of A, B, and C counts together.
 * Starting with all three counts the same parity (e.g. center vacancy 12/12/12)
 * can never reach a single peg (parities 1/0/0).
 */
export function zantemaAllowsSinglePeg(holes: Hole[], emptyId: number): boolean {
  const c = zantemaCounts(holes, emptyId);
  const pa = c.A % 2;
  const pb = c.B % 2;
  const pc = c.C % 2;
  return !(pa === pb && pb === pc);
}
