import { BOARD_H, BOARD_W, cloneState, createState, destinations, encodeState, isSolved, occupancy } from './core';
import type { HuarongLayout, HuarongMove, HuarongState } from './types';

/**
 * Shortest-path BFS.
 * Counting: relocating one piece through empty cells = 1 step
 * (multi-cell axis slides; 1×1 may turn). Matches published 横刀立马 = 81.
 */
export function solveMinSteps(layout: HuarongLayout): number {
  const path = solvePath(layout);
  return path ? path.length : -1;
}

export function solvePath(layout: HuarongLayout): HuarongMove[] | null {
  const start = createState(layout);
  const startKey = encodeState(start);
  const queue: HuarongState[] = [start];
  const parent = new Map<string, string | null>();
  const moveOf = new Map<string, HuarongMove | null>();
  const stateOf = new Map<string, HuarongState>();
  parent.set(startKey, null);
  moveOf.set(startKey, null);
  stateOf.set(startKey, start);

  let qi = 0;
  while (qi < queue.length) {
    const cur = queue[qi++];
    const curKey = encodeState(cur);
    if (isSolved(cur)) {
      const path: HuarongMove[] = [];
      let k: string | null = curKey;
      while (k && moveOf.get(k)) {
        path.push(moveOf.get(k)!);
        k = parent.get(k) ?? null;
      }
      path.reverse();
      return path;
    }
    for (let i = 0; i < cur.poses.length; i++) {
      const dests = destinations(cur, i);
      for (const d of dests) {
        const nxt = cloneState(cur);
        nxt.poses[i].x = d.x;
        nxt.poses[i].y = d.y;
        nxt.moveCount = cur.moveCount + 1;
        const key = encodeState(nxt);
        if (parent.has(key)) continue;
        parent.set(key, curKey);
        moveOf.set(key, { piece: cur.poses[i].id, x: d.x, y: d.y });
        stateOf.set(key, nxt);
        queue.push(nxt);
      }
    }
  }
  return null;
}

/** Sanity: layout has no overlap and fits the board. */
export function validateLayout(layout: HuarongLayout): void {
  const s = createState(layout);
  occupancy(s, BOARD_W, BOARD_H);
  let cells = 0;
  for (const p of s.poses) {
    if (p.x < 0 || p.y < 0 || p.x + p.w > BOARD_W || p.y + p.h > BOARD_H) throw new Error(`oob ${p.id}`);
    cells += p.w * p.h;
  }
  if (cells !== BOARD_W * BOARD_H - 2) throw new Error(`expected 18 filled cells, got ${cells}`);
}
