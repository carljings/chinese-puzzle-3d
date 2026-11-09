import { describe, expect, it } from 'vitest';
import { cellsAlongAxis, cellsFromScreen, stepsForTravel } from '../src/input/dragMath';

const last = (a: number[]) => a[a.length - 1];

/** Simulate a drag: feed travel samples, return committed cells after each. */
function drag(samples: number[]): number[] {
  let n = 0;
  return samples.map((t) => (n = stepsForTravel(t, n)));
}

describe('stepsForTravel (hysteresis 0.65)', () => {
  it('maps a straight drag to whole cells without overshoot', () => {
    expect(stepsForTravel(3.0, 0)).toBe(3);
    expect(stepsForTravel(1.4, 0)).toBe(1);
    expect(stepsForTravel(0.6, 0)).toBe(0);
    expect(stepsForTravel(0.7, 0)).toBe(1);
    expect(stepsForTravel(0.5, 0)).toBe(0); // never at 0.5
    expect(stepsForTravel(2.64, 0)).toBe(2);
    expect(stepsForTravel(2.65, 0)).toBe(3);
  });

  it('is the same when travel arrives in many small samples', () => {
    const fine = (end: number) => Array.from({ length: 101 }, (_, i) => (end * i) / 100);
    expect(last(drag(fine(3.0)))).toBe(3);
    expect(last(drag(fine(1.4)))).toBe(1);
    expect(last(drag(fine(0.6)))).toBe(0);
    expect(last(drag(fine(0.7)))).toBe(1);
  });

  it('is symmetric in the negative direction', () => {
    expect(stepsForTravel(-3.0, 0)).toBe(-3);
    expect(stepsForTravel(-1.4, 0)).toBe(-1);
    expect(stepsForTravel(-0.6, 0)).toBe(0);
    expect(stepsForTravel(-0.7, 0)).toBe(-1);
  });

  it('reverses with the same 0.65 margin and does not jitter near a boundary', () => {
    // out to 3, then back
    expect(drag([1, 2, 3, 2.5, 2.36])).toEqual([1, 2, 3, 3, 3]);
    expect(stepsForTravel(2.35, 3)).toBe(2);
    expect(stepsForTravel(1.0, 3)).toBe(1); // back to exactly 1 cell -> 1
    expect(stepsForTravel(0.0, 3)).toBe(0); // all the way back -> start
    expect(stepsForTravel(-0.7, 3)).toBe(-1); // and past the start
    // wiggling around 0.5-0.65 does not toggle
    expect(drag([0.66, 0.5, 0.4, 0.5, 0.66, 0.36])).toEqual([1, 1, 1, 1, 1, 1]);
    expect(drag([0.66, 0.34])).toEqual([1, 0]);
  });
});

describe('cellsAlongAxis', () => {
  it('measures travel along the axis line including perspective', () => {
    // camera at (0,0,10) looking toward -z; axis = x through (0,0,0)
    const o = { x: 0, y: 0, z: 10 };
    const p = { x: 0, y: 0, z: 0 };
    const ax = { x: 1, y: 0, z: 0 };
    const toward = (x: number, y: number, z: number) => {
      const d = { x: x - o.x, y: y - o.y, z: z - o.z };
      const l = Math.hypot(d.x, d.y, d.z);
      return { x: d.x / l, y: d.y / l, z: d.z / l };
    };
    expect(cellsAlongAxis(o, toward(3, 0, 0), p, ax, 1)).toBeCloseTo(3, 6);
    expect(cellsAlongAxis(o, toward(-1.4, 0, 0), p, ax, 1)).toBeCloseTo(-1.4, 6);
    expect(cellsAlongAxis(o, toward(3, 0, 0), p, ax, 2)).toBeCloseTo(1.5, 6);
    // ray pointing exactly along the axis -> unusable
    expect(cellsAlongAxis({ x: -5, y: 0, z: 0 }, ax, p, ax, 1)).toBeNull();
  });

  it('cellsFromScreen projects screen travel onto one cell', () => {
    expect(cellsFromScreen(90, 0, 30, 0)).toBeCloseTo(3);
    expect(cellsFromScreen(30, 40, 30, 40)).toBeCloseTo(1);
    expect(cellsFromScreen(-42, 0, 30, 0)).toBeCloseTo(-1.4);
  });
});
