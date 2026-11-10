import { describe, expect, it } from 'vitest';
import { ESTIMATES, pieceLocalCenterline } from '../src/yuanyangkou/geom';
import {
  fullySeparated,
  negativeBlocked,
  pathClearAt,
  samplePathClear,
  worldPiecesAt,
} from '../src/yuanyangkou/collisionCheck';
import { createState, applyDragProgress, rightPoseAt, leftPose } from '../src/yuanyangkou/core';
import { wiresClear, transformCenterline } from '../src/ironring';

describe('PRODUCT-81 鸳鸯扣 estimates + geometry', () => {
  it('marks retail-class ESTIMATE dimensions in the expected ranges', () => {
    // ESTIMATE ranges from RESEARCH.md / photo proportions
    expect(ESTIMATES.wireDiameterCm).toBeGreaterThan(0.15);
    expect(ESTIMATES.wireDiameterCm).toBeLessThan(0.45);
    expect(ESTIMATES.pieceHeightCm).toBeGreaterThan(3);
    expect(ESTIMATES.pieceHeightCm).toBeLessThan(9);
    expect(ESTIMATES.gapWidthCm).toBeGreaterThan(ESTIMATES.wireDiameterCm * 0.8);
    expect(pieceLocalCenterline().length).toBeGreaterThan(20);
  });
});

describe('PRODUCT-81 published solution (positive)', () => {
  it('left fixed + right flip-180-from-below + pull-up path stays clear', () => {
    const { ok, fails, minDist } = samplePathClear(32);
    expect(fails, `interpenetration at t=${fails}`).toEqual([]);
    expect(ok).toBe(true);
    expect(minDist).toBeGreaterThanOrEqual(ESTIMATES.wireDiameterCm * 0.92);
  });

  it('t=1 fully separates; reverse path reassembles to interlocking start', () => {
    expect(fullySeparated(1)).toBe(true);
    // reverse: walk t 1→0, stay clear, end not separated
    for (let i = 32; i >= 0; i--) {
      const t = i / 32;
      expect(pathClearAt(t).clear, `reverse t=${t}`).toBe(true);
    }
    expect(fullySeparated(0)).toBe(false);
    const { left, right } = worldPiecesAt(0);
    // still close / interlocked scale at start
    const r = wiresClear(left, right, ESTIMATES.wireDiameterCm, 0.92);
    expect(r.clear).toBe(true);
  });

  it('guided drag can reach solved', () => {
    let s = createState();
    for (let i = 0; i < 40; i++) s = applyDragProgress(s, 0.03);
    expect(s.solved).toBe(true);
    expect(s.t).toBeGreaterThanOrEqual(0.999);
  });
});

describe('PRODUCT-81 negative blocked set', () => {
  it('sampled wrong pulls/rotations do not clear the puzzle', () => {
    const rows = negativeBlocked();
    expect(rows.length).toBeGreaterThanOrEqual(5);
    for (const row of rows) {
      expect(row.blocked, `${row.name} should be blocked (${row.detail})`).toBe(true);
    }
  });
});

describe('ironring API smoke', () => {
  it('transform + wiresClear agree at left/right rest poses', () => {
    const local = pieceLocalCenterline();
    const L = transformCenterline(local, leftPose());
    const R = transformCenterline(local, rightPoseAt(0));
    const r = wiresClear(L, R, ESTIMATES.wireDiameterCm, 0.92);
    expect(r.clear).toBe(true);
  });
});
