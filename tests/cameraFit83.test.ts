import { describe, expect, it } from 'vitest';
import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { distanceToFitBox } from '../src/render/scene';

describe('fit-to-bounds camera (PRODUCT-83 HUD-aware)', () => {
  const box = new Box3(new Vector3(-5, -3, -5), new Vector3(5, 3, 5));

  it('portrait requires a longer camera distance than landscape for the same model', () => {
    const cam = new PerspectiveCamera(40, 1, 0.1, 400);
    cam.aspect = 412 / 823;
    const dPort = distanceToFitBox(cam, box);
    cam.aspect = 1280 / 800;
    const dLand = distanceToFitBox(cam, box);
    expect(dPort).toBeGreaterThan(dLand);
    expect(dPort).toBeGreaterThan(1);
  });

  it('narrower portrait (390x844) backs off at least as far as 412x823', () => {
    const cam = new PerspectiveCamera(40, 1, 0.1, 400);
    cam.aspect = 390 / 844;
    const a = distanceToFitBox(cam, box);
    cam.aspect = 412 / 823;
    const b = distanceToFitBox(cam, box);
    expect(a).toBeGreaterThanOrEqual(b * 0.98);
  });
});
