export type RingsVariant = {
  id: string;
  name: { zh: string; en: string };
  ringCount: number;
  /** minimum single-ring moves to clear all-on → all-off */
  minMoves: number;
  sources: Array<{ title: string; url: string; note?: string }>;
};

export type RingsDef = {
  id: string;
  name: { zh: string; en: string };
  ruleNote: string;
  countingNote: string;
  variants: RingsVariant[];
  sources: Array<{ title: string; url: string; note?: string }>;
};

/** on[i] = ring (i+1) is on the bar */
export type RingsState = {
  on: boolean[];
  moveCount: number;
};
