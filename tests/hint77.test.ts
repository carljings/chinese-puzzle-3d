import { describe, expect, it } from 'vitest';
import { loadLuban9 } from '../src/data/loadPuzzle';
import { Game } from '../src/game';

function stubHandles(n: number) {
  const views = Array.from({ length: n }, () => ({
    material: { emissive: { setRGB: () => {} } },
    bounceT: 0,
    pos: { set: () => {}, copy: () => {} },
    target: { copy: () => {} },
    group: { rotation: { set: () => {} }, position: { x: 0, y: 0, z: 0 } },
  }));
  return {
    views,
    unit: 1,
    camera: {
      position: {
        distanceTo: () => 18,
        copy: () => ({ multiplyScalar: () => {} }),
        setFromSpherical: () => {},
        add: () => {},
        sub: () => {},
      },
      aspect: 1,
      updateProjectionMatrix: () => {},
    },
    controls: { target: { copy: () => {}, x: 0, y: 0, z: 0 }, update: () => {}, getAzimuthalAngle: () => 0, getPolarAngle: () => 0, getDistance: () => 18 },
    contact: null,
    fx: null,
    shake: { t: 0, dur: 0, amp: 0 },
    stats: {},
    render: () => {},
    upgrade: async () => {},
    fitView: () => {},
    dispose: () => {},
    renderer: {},
    scene: {},
  } as any;
}

describe('PRODUCT-77 hints', () => {
  it('gives 3 hints that highlight the key first, then run out; reset restores them', () => {
    const def = loadLuban9();
    const game = new Game(def, stubHandles(def.pieces.length));
    expect(game.hintsLeft).toBe(Game.HINTS_PER_GAME);
    expect(game.nextHintPiece()).toBe(def.pieces.findIndex((p) => p.id === def.key));
    expect(game.useHint()).toBe(true);
    expect(game.hintsLeft).toBe(2);
    expect(game.useHint()).toBe(true);
    expect(game.useHint()).toBe(true);
    expect(game.hintsLeft).toBe(0);
    expect(game.useHint()).toBe(false);
    game.reset();
    expect(game.hintsLeft).toBe(3);
  });
});
