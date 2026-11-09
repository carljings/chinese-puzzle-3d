import type { PuzzleDef } from '../core/types';
import luban6 from './puzzles/luban6.json';
import luban9 from './puzzles/luban9.json';
import luban12 from './puzzles/luban12.json';

/** Light runtime validation so a broken data edit fails loudly. */
export function validatePuzzle(raw: unknown): PuzzleDef {
  const d = raw as PuzzleDef;
  if (!d || typeof d.id !== 'string') throw new Error('puzzle: missing id');
  if (!Array.isArray(d.pieces) || d.pieces.length === 0) throw new Error('puzzle: no pieces');
  const ids = new Set<string>();
  for (const p of d.pieces) {
    if (ids.has(p.id)) throw new Error(`puzzle: duplicate piece id ${p.id}`);
    ids.add(p.id);
    if (!['x', 'y', 'z'].includes(p.axis)) throw new Error(`piece ${p.id}: bad axis`);
    if (!Array.isArray(p.voxels)) throw new Error(`piece ${p.id}: voxels missing`);
    if (!Array.isArray(p.offset) || p.offset.length !== 3) throw new Error(`piece ${p.id}: bad offset`);
  }
  if (!Array.isArray(d.solution)) d.solution = [];
  if (typeof d.unit !== 'number' || d.unit <= 0) d.unit = 1;
  return d;
}

export function loadLuban6(): PuzzleDef {
  return validatePuzzle(structuredClone(luban6));
}

export function loadLuban9(): PuzzleDef {
  return validatePuzzle(structuredClone(luban9));
}

export function loadLuban12(): PuzzleDef {
  return validatePuzzle(structuredClone(luban12));
}

/** Load a registered playable puzzle by catalog / hash id. */
export function loadPuzzle(id: string): PuzzleDef {
  switch (id) {
    case 'luban6':
      return loadLuban6();
    case 'luban9':
      return loadLuban9();
    case 'luban12':
      return loadLuban12();
    default:
      throw new Error(`puzzle not implemented: ${id}`);
  }
}
