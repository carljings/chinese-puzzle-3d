import { describe, expect, it } from 'vitest';
import { Box3, PerspectiveCamera, Vector3 } from 'three';
import raw from '../src/data/kongmingqi.json';
import type { KongmingDef } from '../src/kongmingqi/types';
import { distanceToFitBox, fitCameraToBounds } from '../src/render/scene';

const CELL = 1.05;
const def = raw as KongmingDef;

function boardBox(holes: { x: number; y: number }[]): Box3 {
  const xs = holes.map((h) => h.x);
  const ys = holes.map((h) => h.y);
  const w = (Math.max(...xs) - Math.min(...xs) + 1.6) * CELL;
  const d = (Math.max(...ys) - Math.min(...ys) + 1.6) * CELL;
  const box = new Box3();
  // tray + pegs / rim (matches boot.ts boardSpan + peg height)
  box.expandByPoint(new Vector3(-w / 2, -0.22, -d / 2));
  box.expandByPoint(new Vector3(w / 2, 0.85, d / 2));
  return box;
}

function stubControls(camera: PerspectiveCamera) {
  const controls = {
    target: new Vector3(0, 0, 0),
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
  const cam = new PerspectiveCamera(42, w / h, 0.1, 400);
  cam.position.set(0, 13.5, 9.5);
  const controls = stubControls(cam);
  const dir = cam.position.clone().sub(controls.target);
  fitCameraToBounds(cam, controls as never, box, dir);
  cam.updateMatrixWorld(true);
  return cam;
}

describe('kongming fit-to-bounds camera (PRODUCT-79)', () => {
  const sizes = [
    { w: 390, h: 844 },
    { w: 412, h: 823 },
    { w: 1024, h: 768 },
    { w: 1280, h: 800 },
  ];

  for (const board of def.boards) {
    const box = boardBox(board.holes);

    it(`${board.id}: portrait 390x844 backs off farther than 1280x800`, () => {
      const cam = new PerspectiveCamera(42, 1, 0.1, 400);
      cam.aspect = 390 / 844;
      const dPort = distanceToFitBox(cam, box);
      cam.aspect = 1280 / 800;
      const dLand = distanceToFitBox(cam, box);
      expect(dPort).toBeGreaterThan(dLand);
    });

    it.each(sizes)(`${board.id}: keeps tray and pegs inside the frustum at $w x $h`, ({ w, h }) => {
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
  }
});
