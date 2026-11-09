import { canToggle, cloneState, createState, isCleared, legalMoves, toggle } from './core';
import type { RingsState } from './types';

/** BFS shortest path all-on → all-off; returns sequence of ring indices (0-based). */
export function solveClear(n: number): number[] | null {
  const start = createState(n);
  const goalKey = '0'.repeat(n);
  const startKey = start.on.map((v) => (v ? '1' : '0')).join('');
  if (startKey === goalKey) return [];

  const parent = new Map<string, { prev: string; move: number } | null>();
  parent.set(startKey, null);
  const q: RingsState[] = [start];
  let qi = 0;
  while (qi < q.length) {
    const cur = q[qi++];
    const curKey = cur.on.map((v) => (v ? '1' : '0')).join('');
    if (curKey === goalKey) {
      const path: number[] = [];
      let k: string | null = curKey;
      while (k) {
        const info = parent.get(k);
        if (!info) break;
        path.push(info.move);
        k = info.prev;
      }
      path.reverse();
      return path;
    }
    for (const m of legalMoves(cur)) {
      const next = cloneState(cur);
      toggle(next, m);
      const nk = next.on.map((v) => (v ? '1' : '0')).join('');
      if (parent.has(nk)) continue;
      parent.set(nk, { prev: curKey, move: m });
      q.push(next);
    }
  }
  return null;
}

export function hintMove(state: RingsState): number | null {
  const path = solveClearFrom(state);
  return path && path.length ? path[0] : null;
}

export function solveClearFrom(state: RingsState): number[] | null {
  const n = state.on.length;
  const startKey = state.on.map((v) => (v ? '1' : '0')).join('');
  const goalKey = '0'.repeat(n);
  if (startKey === goalKey) return [];
  const parent = new Map<string, { prev: string; move: number } | null>();
  parent.set(startKey, null);
  const q: RingsState[] = [cloneState(state)];
  let qi = 0;
  while (qi < q.length) {
    const cur = q[qi++];
    const curKey = cur.on.map((v) => (v ? '1' : '0')).join('');
    if (curKey === goalKey) {
      const path: number[] = [];
      let k: string | null = curKey;
      while (k) {
        const info = parent.get(k);
        if (!info) break;
        path.push(info.move);
        k = info.prev;
      }
      path.reverse();
      return path;
    }
    for (const m of legalMoves(cur)) {
      const next = cloneState(cur);
      toggle(next, m);
      const nk = next.on.map((v) => (v ? '1' : '0')).join('');
      if (parent.has(nk)) continue;
      parent.set(nk, { prev: curKey, move: m });
      q.push(next);
    }
  }
  return null;
}

export function replay(n: number, moves: number[]): RingsState {
  const s = createState(n);
  for (const m of moves) {
    if (!toggle(s, m)) throw new Error(`illegal replay at ${s.moveCount} ring ${m + 1}`);
  }
  if (!isCleared(s)) throw new Error('not cleared');
  return s;
}

export { canToggle };
