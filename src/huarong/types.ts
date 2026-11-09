export interface Localized {
  zh: string;
  en: string;
}

export interface HuarongPieceDef {
  id: string;
  name: Localized;
  w: number;
  h: number;
  x: number;
  y: number;
  tone: string;
}

export interface HuarongMove {
  piece: string;
  x: number;
  y: number;
}

export interface HuarongLayout {
  id: string;
  name: Localized;
  minSteps: number;
  counting: Localized;
  sources: Array<{ title: string; url: string; note?: string }>;
  pieces: HuarongPieceDef[];
  solution: HuarongMove[];
}

export interface HuarongDef {
  id: string;
  name: Localized;
  description?: Localized;
  board: { w: number; h: number; exit: { x: number; y: number; w: number; h: number } };
  unit: number;
  layouts: HuarongLayout[];
}

/** Runtime piece pose. */
export interface PiecePose {
  id: string;
  w: number;
  h: number;
  x: number;
  y: number;
}

export interface HuarongState {
  poses: PiecePose[];
  moveCount: number;
}
