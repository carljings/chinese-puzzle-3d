/** Pure data types for voxel-grid puzzles. No three.js here. */
export type Vec3 = readonly [number, number, number];
export type AxisName = 'x' | 'y' | 'z';
export type Axis = 0 | 1 | 2;
export type Dir = 1 | -1;

export interface LocalizedText {
  zh: string;
  en: string;
}

export interface PieceDef {
  id: string;
  name?: LocalizedText;
  /** Main axis of the stick (used for wood-grain direction only). */
  axis: AxisName;
  /** Wood tone, CSS colour string. */
  tone: string;
  /** Starting offset in grid units. */
  offset: Vec3;
  /** Integer voxel cells (before offset). */
  voxels: Vec3[];
}

export interface MoveDef {
  piece: string;
  axis: AxisName;
  dir: Dir;
}

export interface PuzzleDef {
  id: string;
  name: LocalizedText;
  description?: LocalizedText;
  /** World size of one voxel. */
  unit: number;
  /** Id of the key piece (the one that must move first). */
  key?: string;
  pieces: PieceDef[];
  /** Known disassembly sequence, one grid step per entry. */
  solution: MoveDef[];
  /** Optional citations for the piece geometry / solution (PRODUCT-77+). */
  sources?: Array<{ title: string; url: string; url_en?: string; licence?: string; note?: string }>;
}

export interface Move {
  piece: number;
  axis: Axis;
  dir: Dir;
}
