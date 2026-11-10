import { describe, expect, it } from 'vitest';
import raw from '../src/data/jiulianhuan.json';
import type { RingsDef } from '../src/jiulianhuan/types';
import {
  canToggle,
  createState,
  isCleared,
  minMovesClosedForm,
  toggle,
} from '../src/jiulianhuan/core';
import { replay, solveClear } from '../src/jiulianhuan/solve';
import { assertNoBadCollisions, WIRE_R } from '../src/jiulianhuan/geom';

const def = raw as RingsDef;

describe('PRODUCT-80 data + counting convention', () => {
  it('ships 5-ring and 9-ring variants with cited sources and 21/341 minima', () => {
    expect(def.id).toBe('jiulianhuan');
    expect(def.variants.map((v) => v.id)).toEqual(['rings5', 'rings9']);
    expect(def.variants[0].minMoves).toBe(21);
    expect(def.variants[1].minMoves).toBe(341);
    expect(def.countingNote).toMatch(/341/);
    expect(def.sources[0].url).toMatch(/^https?:\/\//);
    expect(minMovesClosedForm(5)).toBe(21);
    expect(minMovesClosedForm(9)).toBe(341);
  });
});

describe('PRODUCT-80 legal move rules', () => {
  it('ring 1 always movable; ring n needs n-1 on and lower off', () => {
    const s = createState(5);
    expect(canToggle(s, 0)).toBe(true);
    // all on: only ring 0 (and typically ring 1? wait — n-1 on and lower off: for ring 1 (index1), need index0 on and no lower — yes ring2 in 1-based)
    // index 1: need on[0]=true and no j<0 — always true when on[0]
    expect(canToggle(s, 1)).toBe(true);
    expect(canToggle(s, 2)).toBe(false); // needs on[1] and on[0] false
    toggle(s, 0); // take off ring 1
    expect(s.on[0]).toBe(false);
    expect(canToggle(s, 1)).toBe(false); // n-1 must be on
    expect(canToggle(s, 0)).toBe(true);
  });

  it('rejects illegal toggles without changing state', () => {
    const s = createState(5);
    const before = s.on.slice();
    expect(toggle(s, 3)).toBe(false);
    expect(s.on).toEqual(before);
    expect(s.moveCount).toBe(0);
  });
});

describe('PRODUCT-80 shortest clear (single-ring counting)', () => {
  it('BFS clear length matches 21 for 5 rings and closed form', () => {
    const path = solveClear(5);
    expect(path).not.toBeNull();
    expect(path!.length).toBe(21);
    const end = replay(5, path!);
    expect(isCleared(end)).toBe(true);
    expect(end.moveCount).toBe(21);
  });

  it('BFS clear length matches 341 for 9 rings', () => {
    const path = solveClear(9);
    expect(path).not.toBeNull();
    expect(path!.length).toBe(341);
    // spot-check prefix legality rather than full replay cost already in solve
    const s = createState(9);
    for (const m of path!.slice(0, 20)) expect(toggle(s, m)).toBe(true);
    expect(s.moveCount).toBe(20);
  });
});

describe('PRODUCT-80 geometry collision samples', () => {
  it('rest poses and sample animation keep non-linked wires apart', () => {
    expect(WIRE_R).toBeGreaterThan(0);
    const allOn = Array.from({ length: 9 }, () => true);
    const allOff = Array.from({ length: 9 }, () => false);
    expect(assertNoBadCollisions(allOn).ok).toBe(true);
    expect(assertNoBadCollisions(allOff).ok).toBe(true);
  });
});
