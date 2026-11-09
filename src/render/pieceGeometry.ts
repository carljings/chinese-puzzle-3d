import { BufferAttribute, BufferGeometry } from 'three';
import type { Piece } from '../core/puzzle';
import { packCell } from '../core/puzzle';

const FACES = [
  // normal, 4 corners (unit cube 0..1)
  { n: [1, 0, 0], c: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { n: [-1, 0, 0], c: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]] },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], c: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]] },
  { n: [0, 0, -1], c: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
] as const;

/**
 * Merge all voxels of one piece into a single geometry, emitting only exterior faces.
 * Voxel (x,y,z) occupies [x,x+1]×[y,y+1]×[z,z+1] scaled by `unit`, minus a tiny gap so
 * neighbouring pieces read as separate parts. UVs run the wood grain along `grainAxis`.
 */
export function buildPieceGeometry(piece: Piece, unit: number, grainAxis: 0 | 1 | 2, gap = 0.015): BufferGeometry {
  const cells = piece.cells;
  const set = new Set<number>();
  for (let k = 0; k < cells.length; k += 3) set.add(packCell(cells[k], cells[k + 1], cells[k + 2]));
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const lo = piece.min;
  const hi = piece.max;
  for (let k = 0; k < cells.length; k += 3) {
    const x = cells[k], y = cells[k + 1], z = cells[k + 2];
    for (const f of FACES) {
      if (set.has(packCell(x + f.n[0], y + f.n[1], z + f.n[2]))) continue;
      const base = pos.length / 3;
      for (const c of f.c) {
        const p = [x + c[0], y + c[1], z + c[2]];
        // shrink toward the piece's outer bbox only (gap between pieces, not inside a piece)
        for (let a = 0; a < 3; a++) {
          if (p[a] === lo[a]) p[a] += gap;
          else if (p[a] === hi[a] + 1) p[a] -= gap;
        }
        pos.push(p[0] * unit, p[1] * unit, p[2] * unit);
        nor.push(f.n[0], f.n[1], f.n[2]);
        // In-plane axes for UV: grain axis on U if it lies in this face.
        const nAxis = f.n[0] ? 0 : f.n[1] ? 1 : 2;
        const others = [0, 1, 2].filter((a) => a !== nAxis);
        let ua = others[0], va = others[1];
        if (others.includes(grainAxis)) {
          ua = grainAxis;
          va = others.find((a) => a !== grainAxis)!;
        }
        uv.push(p[ua] / 6, p[va] / 6 + nAxis * 0.31);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}
