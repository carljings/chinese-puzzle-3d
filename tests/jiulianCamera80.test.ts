import { describe, expect, it } from 'vitest';
import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { distanceToFitBox, fitCameraToBounds } from '../src/render/scene';

/** Axis-aligned extents of the 9-ring frame + handle + rods (matches boot.ts geometry). */
function jiulianNineBox(): Box3 {
  const spacing = 0.55;
  const n = 9;
  const box = new Box3();
  // handle loop centered at (-1.15, 0.15, 0), radius 0.5, tube 0.045
  box.expandByPoint(new Vector3(-1.15 - 0.545, 0.15 - 0.545, -0.045));
  box.expandByPoint(new Vector3(-1.15 + 0.545, 0.15 + 0.545, 0.045));
  // bar tip
  box.expandByPoint(new Vector3((n - 1) * spacing + 0.85 + 0.042, 0.15 + 0.042, 0.042));
  // rod bottoms and last ring torus
  box.expandByPoint(new Vector3(0, -1.15 - 0.038, 0));
  box.expandByPoint(new Vector3((n - 1) * spacing, 0.15 + 0.325, 0.325));
  box.expandByPoint(new Vector3((n - 1) * spacing, 0.15 - 0.325, -0.325));
  return box;
}

function stubControls() {
  return {
    target: new Vector3((8 * 0.55) / 2, 0.1, 0),
    minDistance: 0,
    maxDistance: 0,
    update() {},
  };
}

describe('jiulian fit-to-bounds camera (PRODUCT-80)', () => {
  const box = jiulianNineBox();
  const sizes = [
    { w: 390, h: 844 },
    { w: 1024, h: 768 },
    { w: 1280, h: 800 },
  ];

  it('portrait 390x844 requires a longer distance than landscape 1280x800', () => {
    const cam = new PerspectiveCamera(40, 1, 0.1, 400);
    cam.aspect = 390 / 844;
    const dPort = distanceToFitBox(cam, box);
    cam.aspect = 1280 / 800;
    const dLand = distanceToFitBox(cam, box);
    expect(dPort).toBeGreaterThan(dLand);
  });

  it.each(sizes)('fits all 9 rings + handle inside the HUD-aware frustum at $w x $h', ({ w, h }) => {
    const cam = new PerspectiveCamera(40, w / h, 0.1, 400);
    cam.position.set(2.2, 2.8, 6.5);
    const controls = stubControls();
    const dir = cam.position.clone().sub(controls.target);
    fitCameraToBounds(cam, controls as never, box, dir);

    const corners = [
      new Vector3(box.min.x, box.min.y, box.min.z),
      new Vector3(box.min.x, box.min.y, box.max.z),
      new Vector3(box.min.x, box.max.y, box.min.z),
      new Vector3(box.min.x, box.max.y, box.max.z),
      new Vector3(box.max.x, box.min.y, box.min.z),
      new Vector3(box.max.x, box.min.y, box.max.z),
      new Vector3(box.max.x, box.max.y, box.min.z),
      new Vector3(box.max.x, box.max.y, box.max.z),
    ];
    for (const c of corners) {
      const ndc = c.clone().project(cam);
      expect(ndc.z).toBeGreaterThan(0);
      expect(ndc.z).toBeLessThan(1);
      expect(Math.abs(ndc.x)).toBeLessThan(0.95);
      // leave room for the top bar (~16%) and bottom HUD (~22%)
      expect(ndc.y).toBeGreaterThan(-0.72);
      expect(ndc.y).toBeLessThan(0.8);
    }
  });
});
