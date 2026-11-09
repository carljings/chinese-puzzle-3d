import type { HuarongLayout, HuarongMove, HuarongState } from './types';

export const BOARD_W = 4;
export const BOARD_H = 5;

export function createState(layout: HuarongLayout): HuarongState {
  return {
    poses: layout.pieces.map((p) => ({ id: p.id, w: p.w, h: p.h, x: p.x, y: p.y })),
    moveCount: 0,
  };
}

export function cloneState(s: HuarongState): HuarongState {
  return { poses: s.poses.map((p) => ({ ...p })), moveCount: s.moveCount };
}

/** Flat occupancy: -1 empty, else piece index. */
export function occupancy(s: HuarongState, bw = BOARD_W, bh = BOARD_H): Int8Array {
  const g = new Int8Array(bw * bh);
  g.fill(-1);
  s.poses.forEach((p, i) => {
    for (let dy = 0; dy < p.h; dy++)
      for (let dx = 0; dx < p.w; dx++) {
        const idx = (p.y + dy) * bw + (p.x + dx);
        if (g[idx] !== -1) throw new Error(`overlap at ${p.x + dx},${p.y + dy}`);
        g[idx] = i;
      }
  });
  return g;
}

export function findOverlap(s: HuarongState): boolean {
  try {
    occupancy(s);
    return false;
  } catch {
    return true;
  }
}

function canPlace(g: Int8Array, x: number, y: number, w: number, h: number, ignore: number, bw: number, bh: number): boolean {
  if (x < 0 || y < 0 || x + w > bw || y + h > bh) return false;
  for (let dy = 0; dy < h; dy++)
    for (let dx = 0; dx < w; dx++) {
      const v = g[(y + dy) * bw + (x + dx)];
      if (v !== -1 && v !== ignore) return false;
    }
  return true;
}

/** All destinations for one piece (multi-cell slides; 1×1 may turn). */
export function destinations(s: HuarongState, pieceIndex: number, bw = BOARD_W, bh = BOARD_H): Array<{ x: number; y: number }> {
  const g = occupancy(s, bw, bh);
  const p = s.poses[pieceIndex];
  const dests: Array<{ x: number; y: number }> = [];
  const seen = new Set<string>();
  const add = (x: number, y: number) => {
    const k = x + ',' + y;
    if (seen.has(k)) return;
    seen.add(k);
    if (x !== p.x || y !== p.y) dests.push({ x, y });
  };
  if (p.w === 1 && p.h === 1) {
    const q: Array<[number, number]> = [[p.x, p.y]];
    const vis = new Set<string>([p.x + ',' + p.y]);
    while (q.length) {
      const [cx, cy] = q.pop()!;
      for (const [nx, ny] of [
        [cx + 1, cy],
        [cx - 1, cy],
        [cx, cy + 1],
        [cx, cy - 1],
      ] as const) {
        if (nx < 0 || ny < 0 || nx >= bw || ny >= bh) continue;
        const key = nx + ',' + ny;
        if (vis.has(key)) continue;
        const v = g[ny * bw + nx];
        if (v !== -1 && v !== pieceIndex) continue;
        vis.add(key);
        q.push([nx, ny]);
        add(nx, ny);
      }
    }
  } else {
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      let step = 1;
      while (true) {
        const nx = p.x + dx * step;
        const ny = p.y + dy * step;
        if (!canPlace(g, nx, ny, p.w, p.h, pieceIndex, bw, bh)) break;
        add(nx, ny);
        step++;
      }
    }
  }
  return dests;
}

export function pieceIndex(s: HuarongState, id: string): number {
  const i = s.poses.findIndex((p) => p.id === id);
  if (i < 0) throw new Error('unknown piece ' + id);
  return i;
}

/** Apply a relocation if legal. Returns false if blocked. */
export function applyMove(s: HuarongState, move: HuarongMove): boolean {
  const i = pieceIndex(s, move.piece);
  const ok = destinations(s, i).some((d) => d.x === move.x && d.y === move.y);
  if (!ok) return false;
  s.poses[i].x = move.x;
  s.poses[i].y = move.y;
  s.moveCount++;
  return true;
}

/** Slide a piece one cell along (dx,dy) if free. Does NOT bump moveCount (caller counts a drag as one move). */
export function slideOne(s: HuarongState, pieceId: string, dx: number, dy: number): boolean {
  if (!((Math.abs(dx) === 1 && dy === 0) || (dx === 0 && Math.abs(dy) === 1))) return false;
  const i = pieceIndex(s, pieceId);
  const p = s.poses[i];
  const g = occupancy(s);
  const nx = p.x + dx;
  const ny = p.y + dy;
  if (!canPlace(g, nx, ny, p.w, p.h, i, BOARD_W, BOARD_H)) return false;
  p.x = nx;
  p.y = ny;
  return true;
}

/** Move piece to an exact destination if reachable in one relocation. */
export function moveTo(s: HuarongState, pieceId: string, x: number, y: number): boolean {
  return applyMove(s, { piece: pieceId, x, y });
}

export function isSolved(s: HuarongState, exit = { x: 1, y: 3 }): boolean {
  const cao = s.poses.find((p) => p.id === 'cao');
  return !!cao && cao.x === exit.x && cao.y === exit.y;
}

export function encodeState(s: HuarongState): string {
  const others: string[] = [];
  const sols: string[] = [];
  for (const p of s.poses) {
    if (p.id.startsWith('s')) sols.push(`${p.x},${p.y}`);
    else others.push(`${p.id}:${p.x},${p.y}`);
  }
  others.sort();
  sols.sort();
  return others.join('|') + '#' + sols.join('|');
}
