export type Hole = { id: number; x: number; y: number; label: string };

export type BoardDef = {
  id: string;
  name: { zh: string; en: string };
  /** english33 | french37 */
  shape: string;
  holes: Hole[];
  /** hole id that starts empty (standard central vacancy) */
  startEmpty: number;
  /** preferred victory hole id (center) */
  goalCenter: number;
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
  /** bit i set => hole i occupied */
  occupied: bigint;
  pegs: number;
  moveCount: number;
};
