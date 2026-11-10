import { describe, expect, it } from 'vitest';
import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { distanceToFitBox, fitCameraToBounds } from '../src/render/scene';

const SPACING = 0.55;
const N = 9;

/** Axis-aligned extents of the 9-ring frame + handle + rods (matches boot.ts geometry). */
function jiulianNineBox(): Box3 {
  const box = new Box3();
  // handle loop centered at (-1.15, 0.15, 0), radius 0.5, tube 0.045
  box.expandByPoint(new Vector3(-1.15 - 0.545, 0.15 - 0.545, -0.045));
  box.expandByPoint(new Vector3(-1.15 + 0.545, 0.15 + 0.545, 0.045));
  // bar tip
  box.expandByPoint(new Vector3((N - 1) * SPACING + 0.85 + 0.042, 0.15 + 0.042, 0.042));
  // rod bottoms and last ring torus
  box.expandByPoint(new Vector3(0, -1.15 - 0.038, 0));
  box.expandByPoint(new Vector3((N - 1) * SPACING, 0.15 + 0.325, 0.325));
  box.expandByPoint(new Vector3((N - 1) * SPACING, 0.15 - 0.325, -0.325));
  return box;
}

function stubControls(camera: PerspectiveCamera) {
  const controls = {
    target: new Vector3(((N - 1) * SPACING) / 2, 0.1, 0),
    minDistance: 0,
    maxDistance: 0,
    update() {
      camera.lookAt(controls.target);
      camera.updateMatrixWorld(true);
    },
  };
  return controls;
}

function fitAt(w: number, h: number, box: Box3) {
  const cam = new PerspectiveCamera(40, w / h, 0.1, 400);
  cam.position.set(2.2, 2.8, 6.5);
  const controls = stubControls(cam);
  const dir = cam.position.clone().sub(controls.target);
  fitCameraToBounds(cam, controls as never, box, dir);
  cam.updateMatrixWorld(true);
  return cam;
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

  it.each(sizes)('keeps the 9-ring AABB inside the frustum at $w x $h', ({ w, h }) => {
    const cam = fitAt(w, h, box);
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
      expect(ndc.z).toBeGreaterThanOrEqual(-1);
      expect(ndc.z).toBeLessThanOrEqual(1);
      expect(Math.abs(ndc.x)).toBeLessThan(1);
      expect(Math.abs(ndc.y)).toBeLessThan(1);
    }
  });

  it.each(sizes)('keeps handle, last ring and rod bottoms above the HUD at $w x $h', ({ w, h }) => {
    const cam = fitAt(w, h, box);
    const points = [
      new Vector3(-1.15 - 0.545, 0.15, 0), // leftmost handle
      new Vector3(-1.15, 0.15 + 0.545, 0), // top of handle
      new Vector3(-1.15, 0.15 - 0.545, 0), // bottom of handle
      new Vector3((N - 1) * SPACING + 0.85 + 0.042, 0.15, 0), // bar tip
      new Vector3((N - 1) * SPACING, 0.15, 0.325), // last ring
      new Vector3(0, -1.15 - 0.038, 0), // first rod bottom
      new Vector3((N - 1) * SPACING, -1.15 - 0.038, 0), // last rod bottom
    ];
    for (const p of points) {
      const ndc = p.clone().project(cam);
      expect(Math.abs(ndc.x)).toBeLessThan(0.95);
      // HUD occupies roughly the bottom 22% of the frame
      expect(ndc.y).toBeGreaterThan(-0.72);
      expect(ndc.y).toBeLessThan(0.84);
    }
  });
});
