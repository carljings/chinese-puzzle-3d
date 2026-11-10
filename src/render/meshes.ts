import { BufferAttribute, BufferGeometry } from 'three';
import type { PuzzleDef } from '../core/types';

/** Same hash as tools/bake-meshes.mjs (FNV-1a over the sorted voxel list + bevel radius). */
export function voxelHash(voxels: ReadonlyArray<ReadonlyArray<number>>, r: number): string {
  const s = voxels.map((v) => v.join(',')).sort().join(';') + `|R${r}`;
  let x = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    x ^= s.charCodeAt(i);
    x = Math.imul(x, 0x01000193) >>> 0;
  }
  return x.toString(16).padStart(8, '0');
}

export interface BakedHeader {
  version: number;
  R: number;
  pieces: Array<{ id: string; hash: string; vertices: number; triangles: number; rawTriangles: number; offsets: number[] }>;
}

/**
 * Parse public/meshes/<id>.bin. Returns one geometry per piece (in piece order), or null for a
 * piece whose voxels no longer match the bake (edited data) — the caller then keeps the sharp
 * runtime geometry, so the JSON stays the single source of truth.
 */
export interface MeshDecoder {
  decodeVertexBuffer(target: Uint8Array, count: number, size: number, source: Uint8Array, filter?: string): void;
  decodeIndexBuffer(target: Uint8Array, count: number, size: number, source: Uint8Array): void;
}

export function parseBakedMeshes(buf: ArrayBuffer, def: PuzzleDef, unit: number, MeshoptDecoder: MeshDecoder): { geoms: Array<BufferGeometry | null>; header: BakedHeader } {
  const dv = new DataView(buf);
  const hl = dv.getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))) as BakedHeader;
  if (header.version !== 2) throw new Error('unsupported mesh bake version ' + header.version);
  const base = 4 + hl;
  const geoms = def.pieces.map((p) => {
    const e = header.pieces.find((q) => q.id === p.id);
    if (!e || e.hash !== voxelHash(p.voxels, header.R)) return null;
    const nv = e.vertices;
    const [vo, vl, io, il] = e.offsets;
    // interleaved 12-byte vertices: int16 xyz + pad, int8 normal xyz, uint8 ao
    const vtx = new Uint8Array(nv * 12);
    MeshoptDecoder.decodeVertexBuffer(vtx, nv, 12, new Uint8Array(buf, base + vo, vl));
    const idx = new Uint16Array(e.triangles * 3);
    MeshoptDecoder.decodeIndexBuffer(new Uint8Array(idx.buffer), idx.length, 2, new Uint8Array(buf, base + io, il));
    // expand to plain float attributes: packed 3-component byte formats hit slow conversion paths
    // in some WebGL backends (measured ~10x slower draws in SwiftShader)
    const q16 = new Int16Array(vtx.buffer);
    const i8 = new Int8Array(vtx.buffer);
    const pos = new Float32Array(nv * 3);
    const nor = new Float32Array(nv * 3);
    const ao = new Float32Array(nv);
    const s = unit / 1024;
    for (let v = 0; v < nv; v++) {
      for (let k = 0; k < 3; k++) {
        pos[v * 3 + k] = q16[v * 6 + k] * s;
        nor[v * 3 + k] = Math.max(-1, i8[v * 12 + 8 + k] / 127);
      }
      ao[v] = vtx[v * 12 + 11] / 255;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('normal', new BufferAttribute(nor, 3));
    g.setAttribute('ao', new BufferAttribute(ao, 1));
    g.setIndex(new BufferAttribute(idx, 1));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    g.userData.baked = true;
    return g;
  });
  return { geoms, header };
}

export async function loadBakedMeshes(def: PuzzleDef, unit: number, lod: '' | '.low' = ''): Promise<ReturnType<typeof parseBakedMeshes> | null> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}meshes/${def.id}${lod}.bin`);
    if (!res.ok) return null;
    // Decoder is loaded lazily so it is not part of the first-frame bundle. We use meshoptimizer's
    // pure-JS reference decoder: the WASM one is blocked by a strict CSP (script-src 'self' without
    // 'wasm-unsafe-eval', as on carljings.top), and our buffers are tiny (~25-60 KB) so JS is fast enough.
    const [buf, mod] = await Promise.all([res.arrayBuffer(), import('meshoptimizer/meshopt_decoder_reference.js')]);
    await mod.MeshoptDecoder.ready;
    return parseBakedMeshes(buf, def, unit, mod.MeshoptDecoder as unknown as MeshDecoder);
  } catch {
    return null;
  }
}

/** Give a runtime (sharp) geometry the attributes the wood shader expects. */
export function ensureAoAttribute(g: BufferGeometry): BufferGeometry {
  if (!g.getAttribute('ao')) g.setAttribute('ao', new BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(1), 1));
  return g;
}
