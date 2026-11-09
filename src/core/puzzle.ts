/**
 * Voxel-grid burr logic. Pure TypeScript, no rendering.
 *
 * - Each piece = set of integer voxels + integer offset.
 * - A piece may move one unit along ±X/±Y/±Z if none of its translated voxels
 *   overlap a voxel of another (non-removed) piece.
 * - A piece is "removed" once its bounding box no longer overlaps the bounding
 *   box of the remaining assembly (it is completely free). Removed pieces no
 *   longer take part in collisions.
 * - Solved = every piece removed (the last remaining piece counts as removed).
 */
import type { Axis, AxisName, Dir, Move, PuzzleDef, Vec3 } from './types';

export const AXES: Record<AxisName, Axis> = { x: 0, y: 1, z: 2 };
export const AXIS_NAMES: AxisName[] = ['x', 'y', 'z'];

export interface Piece {
  id: string;
  /** Flat voxel coordinates: [x0,y0,z0,x1,y1,z1,...] */
  cells: Int32Array;
  /** Local bounding box (min xyz, max xyz). */
  min: [number, number, number];
  max: [number, number, number];
}

export interface PuzzleState {
  readonly pieces: readonly Piece[];
  /** Flat offsets [ox0,oy0,oz0, ox1,...]. Mutable. */
  offsets: Int32Array;
  removed: boolean[];
  /** Order in which pieces were removed (piece indices). */
  removalOrder: number[];
  moveCount: number;
}

// Pack an integer cell into a single number for fast lookups. Range ±512.
const B = 1024;
const H = 512;
export function packCell(x: number, y: number, z: number): number {
  return ((x + H) * B + (y + H)) * B + (z + H);
}

export function buildPieces(def: PuzzleDef): Piece[] {
  return def.pieces.map((p) => {
    const cells = new Int32Array(p.voxels.length * 3);
    const min: [number, number, number] = [Infinity, Infinity, Infinity];
    const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    p.voxels.forEach((v, i) => {
      for (let a = 0; a < 3; a++) {
        const c = v[a];
        if (!Number.isInteger(c)) throw new Error(`piece ${p.id}: voxel ${i} is not integer`);
        cells[i * 3 + a] = c;
        if (c < min[a]) min[a] = c;
        if (c > max[a]) max[a] = c;
      }
    });
    if (p.voxels.length === 0) throw new Error(`piece ${p.id} has no voxels`);
    return { id: p.id, cells, min, max };
  });
}

export function createState(def: PuzzleDef): PuzzleState {
  const pieces = buildPieces(def);
  const offsets = new Int32Array(pieces.length * 3);
  def.pieces.forEach((p, i) => {
    offsets[i * 3] = p.offset[0];
    offsets[i * 3 + 1] = p.offset[1];
    offsets[i * 3 + 2] = p.offset[2];
  });
  return {
    pieces,
    offsets,
    removed: pieces.map(() => false),
    removalOrder: [],
    moveCount: 0,
  };
}

export function cloneState(s: PuzzleState): PuzzleState {
  return {
    pieces: s.pieces,
    offsets: new Int32Array(s.offsets),
    removed: s.removed.slice(),
    removalOrder: s.removalOrder.slice(),
    moveCount: s.moveCount,
  };
}

export function pieceIndex(def: PuzzleDef | PuzzleState, id: string): number {
  const i = def.pieces.findIndex((p) => p.id === id);
  if (i < 0) throw new Error(`unknown piece ${id}`);
  return i;
}

/** Returns the index of the first pair of overlapping voxels, or null. */
export function findOverlap(s: PuzzleState): [number, number] | null {
  const occ = new Map<number, number>();
  for (let i = 0; i < s.pieces.length; i++) {
    if (s.removed[i]) continue;
    const c = s.pieces[i].cells;
    const o = i * 3;
    for (let k = 0; k < c.length; k += 3) {
      const key = packCell(c[k] + s.offsets[o], c[k + 1] + s.offsets[o + 1], c[k + 2] + s.offsets[o + 2]);
      const other = occ.get(key);
      if (other !== undefined) return [other, i];
      occ.set(key, i);
    }
  }
  return null;
}

// Reused scratch set to avoid per-call allocations during dragging.
const scratch = new Set<number>();

export function canMove(s: PuzzleState, piece: number, axis: Axis, dir: Dir): boolean {
  if (s.removed[piece]) return false;
  scratch.clear();
  for (let i = 0; i < s.pieces.length; i++) {
    if (i === piece || s.removed[i]) continue;
    const c = s.pieces[i].cells;
    const o = i * 3;
    for (let k = 0; k < c.length; k += 3) {
      scratch.add(packCell(c[k] + s.offsets[o], c[k + 1] + s.offsets[o + 1], c[k + 2] + s.offsets[o + 2]));
    }
  }
  const c = s.pieces[piece].cells;
  const o = piece * 3;
  const dx = axis === 0 ? dir : 0;
  const dy = axis === 1 ? dir : 0;
  const dz = axis === 2 ? dir : 0;
  for (let k = 0; k < c.length; k += 3) {
    if (scratch.has(packCell(c[k] + s.offsets[o] + dx, c[k + 1] + s.offsets[o + 1] + dy, c[k + 2] + s.offsets[o + 2] + dz))) {
      return false;
    }
  }
  return true;
}

function boxesDisjoint(s: PuzzleState, piece: number): boolean {
  let any = false;
  const rmin = [Infinity, Infinity, Infinity];
  const rmax = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < s.pieces.length; i++) {
    if (i === piece || s.removed[i]) continue;
    any = true;
    const p = s.pieces[i];
    for (let a = 0; a < 3; a++) {
      rmin[a] = Math.min(rmin[a], p.min[a] + s.offsets[i * 3 + a]);
      rmax[a] = Math.max(rmax[a], p.max[a] + s.offsets[i * 3 + a]);
    }
  }
  if (!any) return true;
  const p = s.pieces[piece];
  for (let a = 0; a < 3; a++) {
    const lo = p.min[a] + s.offsets[piece * 3 + a];
    const hi = p.max[a] + s.offsets[piece * 3 + a];
    if (hi < rmin[a] || lo > rmax[a]) return true;
  }
  return false;
}

export interface MoveResult {
  moved: boolean;
  /** Pieces that became removed by this move (in order). */
  removed: number[];
}

/** Move one grid step if legal. Mutates state. */
export function applyMove(s: PuzzleState, piece: number, axis: Axis, dir: Dir): MoveResult {
  if (!canMove(s, piece, axis, dir)) return { moved: false, removed: [] };
  s.offsets[piece * 3 + axis] += dir;
  s.moveCount++;
  const removed: number[] = [];
  if (boxesDisjoint(s, piece)) {
    s.removed[piece] = true;
    s.removalOrder.push(piece);
    removed.push(piece);
  }
  // If only one piece is left it is free too.
  const left = s.removed.reduce((n, r) => n + (r ? 0 : 1), 0);
  if (left === 1) {
    const last = s.removed.indexOf(false);
    s.removed[last] = true;
    s.removalOrder.push(last);
    removed.push(last);
  }
  return { moved: true, removed };
}

export function isSolved(s: PuzzleState): boolean {
  return s.removed.every(Boolean);
}

export function resetState(s: PuzzleState, def: PuzzleDef): void {
  const fresh = createState(def);
  s.offsets.set(fresh.offsets);
  s.removed = fresh.removed;
  s.removalOrder = [];
  s.moveCount = 0;
}

export function toMove(def: PuzzleDef, m: { piece: string; axis: AxisName; dir: Dir }): Move {
  return { piece: pieceIndex(def, m.piece), axis: AXES[m.axis], dir: m.dir };
}

export function pieceOffset(s: PuzzleState, piece: number): Vec3 {
  return [s.offsets[piece * 3], s.offsets[piece * 3 + 1], s.offsets[piece * 3 + 2]];
}
