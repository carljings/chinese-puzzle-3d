/**
 * Breadth-first search over grid moves. TEST-ONLY helper: used to prove the
 * puzzle data is solvable. Not shipped in the product bundle.
 */
import { applyMove, canMove, cloneState, isSolved, type PuzzleState } from '../src/core/puzzle';
import type { Axis, Dir, Move } from '../src/core/types';

function key(s: PuzzleState): string {
  // Removed pieces no longer matter -> normalise their offsets.
  let k = '';
  for (let i = 0; i < s.pieces.length; i++) {
    k += s.removed[i] ? 'R|' : `${s.offsets[i * 3]},${s.offsets[i * 3 + 1]},${s.offsets[i * 3 + 2]}|`;
  }
  return k;
}

export interface BfsResult {
  path: Move[] | null;
  visited: number;
}

export function bfsSolve(start: PuzzleState, maxStates = 2_000_000, maxOffset = 8): BfsResult {
  const s0 = cloneState(start);
  const seen = new Map<string, { prev: string | null; move: Move | null }>();
  const k0 = key(s0);
  seen.set(k0, { prev: null, move: null });
  let queue: PuzzleState[] = [s0];
  let keys: string[] = [k0];
  while (queue.length) {
    const nextQ: PuzzleState[] = [];
    const nextK: string[] = [];
    for (let qi = 0; qi < queue.length; qi++) {
      const s = queue[qi];
      const sk = keys[qi];
      if (isSolved(s)) {
        const path: Move[] = [];
        let cur: string | null = sk;
        while (cur) {
          const e: { prev: string | null; move: Move | null } = seen.get(cur)!;
          if (e.move) path.push(e.move);
          cur = e.prev;
        }
        return { path: path.reverse(), visited: seen.size };
      }
      for (let p = 0; p < s.pieces.length; p++) {
        if (s.removed[p]) continue;
        for (let a = 0 as Axis; a < 3; a = (a + 1) as Axis) {
          for (const d of [1, -1] as Dir[]) {
            if (Math.abs(s.offsets[p * 3 + a] + d) > maxOffset) continue;
            if (!canMove(s, p, a, d)) continue;
            const n = cloneState(s);
            applyMove(n, p, a, d);
            const nk = key(n);
            if (seen.has(nk)) continue;
            seen.set(nk, { prev: sk, move: { piece: p, axis: a, dir: d } });
            if (seen.size > maxStates) return { path: null, visited: seen.size };
            nextQ.push(n);
            nextK.push(nk);
          }
        }
      }
    }
    queue = nextQ;
    keys = nextK;
  }
  return { path: null, visited: seen.size };
}
