import type { RingsState } from './types';

export function createState(n: number): RingsState {
  return { on: Array.from({ length: n }, () => true), moveCount: 0 };
}

export function cloneState(s: RingsState): RingsState {
  return { on: s.on.slice(), moveCount: s.moveCount };
}

/** Ring index 0 = first ring (always movable). */
export function canToggle(state: RingsState, index: number): boolean {
  if (index < 0 || index >= state.on.length) return false;
  if (index === 0) return true;
  // ring n (1-based) movable only if n-1 is on and all below n-1 are off
  if (!state.on[index - 1]) return false;
  for (let j = 0; j < index - 1; j++) {
    if (state.on[j]) return false;
  }
  return true;
}

export function legalMoves(state: RingsState): number[] {
  const out: number[] = [];
  for (let i = 0; i < state.on.length; i++) if (canToggle(state, i)) out.push(i);
  return out;
}

export function toggle(state: RingsState, index: number): boolean {
  if (!canToggle(state, index)) return false;
  state.on[index] = !state.on[index];
  state.moveCount += 1;
  return true;
}

export function isCleared(state: RingsState): boolean {
  return state.on.every((v) => !v);
}

export function onCount(state: RingsState): number {
  return state.on.reduce((a, v) => a + (v ? 1 : 0), 0);
}

/** Closed form: single-ring moves to clear n rings (OEIS A000975 / Baguenaudier). */
export function minMovesClosedForm(n: number): number {
  if (n <= 0) return 0;
  // odd: (2^{n+1}-1)/3 ; even: (2^{n+1}-2)/3  ≡ floor(2^{n+1}/3)
  return Math.floor(2 ** (n + 1) / 3);
}
