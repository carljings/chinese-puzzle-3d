export type Hole = { id: number; x: number; y: number; label: string };

export type BoardDef = {
  id: string;
  name: { zh: string; en: string };
  /** english33 | french37 */
  shape: string;
  holes: Hole[];
  /** hole id that starts empty */
  startEmpty: number;
  /** preferred victory hole id (may equal board center or an edge finish) */
  goalCenter: number;
  /** true when goalCenter is the geometric board center */
  goalIsBoardCenter?: boolean;
  sources: Array<{ title: string; url: string; note?: string }>;
  /** verified single-jump solution: [fromId, toId][] */
  solution: Array<[number, number]>;
};

export type KongmingDef = {
  id: string;
  name: { zh: string; en: string };
  boards: BoardDef[];
};

export type Move = { from: number; over: number; to: number };

export type PegState = {
  occupied: bigint;
  pegs: number;
  moveCount: number;
};
