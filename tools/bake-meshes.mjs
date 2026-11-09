// Bake low-poly bevelled meshes for every piece of every puzzle in src/data/puzzles/*.json.
//  - exact polycube SDF; convex edges/corners rounded with radius R, concave (notch) corners kept square
//  - Surface Nets on a fine grid + Newton projection onto the SDF, concave edges snapped back to square
//  - attribute-aware decimation with meshoptimizer to <= MAX_TRIS per piece
//  - normals from the SDF gradient, per-vertex baked self-AO (darkens notch corners)
// Output: public/meshes/<puzzleId>.bin (meshopt-compressed vertex/index streams), keyed by a hash of each piece's voxels. At runtime a piece
// whose voxels changed (data edit) falls back to the sharp runtime geometry, so the data file stays
// the single source of truth. Run: npm run bake  (also runs automatically before dev/build).
import fs from 'fs';
import path from 'path';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const R = 0.08; // bevel radius (cells)
const RES = 32; // samples per cell for the meshing grid
// Two levels of detail: full (mid/high tiers) and a lighter one for the low tier (fewer, larger
// triangles rasterise much faster on weak / software GPUs; the bevel is kept, just coarser).
const LODS = [
  { suffix: '', maxTris: 2400, error: 0.003 }, // hard limit 5000 per acceptance
  { suffix: '.low', maxTris: 300, error: 0.05 },
];
const h = 1 / RES;
const ATTR_W = 0.02;
const GAP = 0.012; // pull every surface in a little so touching pieces read as separate parts

export function voxelHash(voxels) {
  const s = voxels.map((v) => v.join(',')).sort().join(';') + `|R${R}`;
  let x = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 0x01000193) >>> 0; }
  return x.toString(16).padStart(8, '0');
}

function bakePiece(voxelsIn, MAX_TRIS, TARGET_ERROR) {
  const voxels = voxelsIn.map((v) => [v[0], v[1], v[2]]);
  const key = (x, y, z) => `${x},${y},${z}`;
  const vox = new Set(voxels.map((v) => key(...v)));
  const solid = (x, y, z) => vox.has(key(x, y, z));
  const DIRS = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
  const axisOf = (d) => (d[0] ? 0 : d[1] ? 1 : 2);
  const sgn = (d) => d[0] + d[1] + d[2];
  const faces = [];
  for (const v of voxels) for (const d of DIRS) {
    if (solid(v[0]+d[0], v[1]+d[1], v[2]+d[2])) continue;
    const a = axisOf(d);
    faces.push({ a, c: v[a] + (sgn(d) > 0 ? 1 : 0), lo: v.slice(), hi: v.map((x) => x + 1) });
  }
  const edges = new Map();
  for (const v of voxels) for (const n of DIRS) {
    if (solid(v[0]+n[0], v[1]+n[1], v[2]+n[2])) continue;
    for (const m of DIRS) {
      if (axisOf(m) === axisOf(n) || solid(v[0]+m[0], v[1]+m[1], v[2]+m[2])) continue;
      const a1 = axisOf(n), a2 = axisOf(m), t = 3 - a1 - a2;
      const k = [v.join(','), a1, sgn(n), a2, sgn(m)].sort().join('|');
      if (!edges.has(k)) edges.set(k, { a1, s1: sgn(n), p1: v[a1] + (sgn(n) > 0 ? 1 : 0), a2, s2: sgn(m), p2: v[a2] + (sgn(m) > 0 ? 1 : 0), t, t0: v[t], t1: v[t] + 1 });
    }
  }
  const edgeList = [...edges.values()];
  const corners = [];
  for (const v of voxels) for (const sx of [1,-1]) for (const sy of [1,-1]) for (const sz of [1,-1]) {
    if (solid(v[0]+sx,v[1],v[2]) || solid(v[0],v[1]+sy,v[2]) || solid(v[0],v[1],v[2]+sz)) continue;
    corners.push({ p: [v[0] + (sx>0?1:0), v[1] + (sy>0?1:0), v[2] + (sz>0?1:0)], s: [sx, sy, sz] });
  }
  const p = [0, 0, 0];
  function sdf(x, y, z) {
    p[0] = x; p[1] = y; p[2] = z;
    let dmin = Infinity;
    for (const f of faces) {
      let d2 = (p[f.a] - f.c) ** 2;
      if (d2 >= dmin) continue;
      for (let b = 0; b < 3; b++) { if (b === f.a) continue; const q = p[b] < f.lo[b] ? f.lo[b] - p[b] : p[b] > f.hi[b] ? p[b] - f.hi[b] : 0; d2 += q * q; }
      if (d2 < dmin) dmin = d2;
    }
    const inside = solid(Math.floor(x), Math.floor(y), Math.floor(z));
    let f = inside ? -Math.sqrt(dmin) : Math.sqrt(dmin);
    // rounded convex edges/corners: exact 2D/3D rounded-corner distance in their quadrant, applied on
    // both sides of the surface so the field (and its gradient = the normal) stays continuous
    if (Math.abs(f) > R * 1.5) return f;
    for (const e of edgeList) {
      if (p[e.t] < e.t0 || p[e.t] > e.t1) continue;
      const du = (e.p1 - p[e.a1]) * e.s1, dv = (e.p2 - p[e.a2]) * e.s2;
      if (du < -R || dv < -R || du >= R || dv >= R) continue;
      const g = Math.hypot(R - du, R - dv) - R;
      if (g > f) f = g;
    }
    for (const c of corners) {
      const d0 = (c.p[0] - x) * c.s[0], d1 = (c.p[1] - y) * c.s[1], d2 = (c.p[2] - z) * c.s[2];
      if (d0 < -R || d1 < -R || d2 < -R || d0 >= R || d1 >= R || d2 >= R) continue;
      const g = Math.hypot(R - d0, R - d1, R - d2) - R;
      if (g > f) f = g;
    }
    return f;
  }
  // ---- surface nets ----
  const lo = [0,1,2].map((a) => Math.min(...voxels.map((v) => v[a])) - 3 * h);
  const hi = [0,1,2].map((a) => Math.max(...voxels.map((v) => v[a])) + 1 + 3 * h);
  const [nx, ny, nz] = [0,1,2].map((a) => Math.ceil((hi[a] - lo[a]) / h) + 1);
  const off = [1e-4, 1.3e-4, 0.7e-4]; // avoid sampling exactly on voxel planes
  const F = new Float32Array(nx * ny * nz);
  const idx = (i, j, k) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++)
    F[idx(i, j, k)] = sdf(lo[0] + i * h + off[0], lo[1] + j * h + off[1], lo[2] + k * h + off[2]);
  const cellVert = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cidx = (i, j, k) => (k * (ny - 1) + j) * (nx - 1) + i;
  const pos = [];
  const CE = [[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]];
  const c = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let pos0 = 0;
    for (let n = 0; n < 8; n++) { c[n] = F[idx(i + (n & 1), j + ((n >> 1) & 1), k + ((n >> 2) & 1))]; if (c[n] > 0) pos0++; }
    if (pos0 === 0 || pos0 === 8) continue;
    let sx = 0, sy = 0, sz = 0, cnt = 0;
    for (const [a, b] of CE) {
      if ((c[a] > 0) === (c[b] > 0)) continue;
      const t = c[a] / (c[a] - c[b]);
      sx += (a & 1) + (((b & 1) - (a & 1)) * t); sy += ((a >> 1) & 1) + ((((b >> 1) & 1) - ((a >> 1) & 1)) * t); sz += ((a >> 2) & 1) + ((((b >> 2) & 1) - ((a >> 2) & 1)) * t); cnt++;
    }
    cellVert[cidx(i, j, k)] = pos.length / 3;
    pos.push(lo[0] + (i + sx / cnt) * h, lo[1] + (j + sy / cnt) * h, lo[2] + (k + sz / cnt) * h);
  }
  const e = h * 0.25;
  const grad = (x, y, z) => { const g = [sdf(x+e,y,z)-sdf(x-e,y,z), sdf(x,y+e,z)-sdf(x,y-e,z), sdf(x,y,z+e)-sdf(x,y,z-e)]; const l = Math.hypot(...g) || 1; return [g[0]/l, g[1]/l, g[2]/l]; };
  for (let v = 0; v < pos.length; v += 3) {
    let q = [pos[v], pos[v + 1], pos[v + 2]];
    for (let it = 0; it < 4; it++) { const d = sdf(...q); if (Math.abs(d) < 1e-6 || Math.abs(d) > 2 * h) break; const g = grad(...q); q = [q[0] - g[0] * d, q[1] - g[1] * d, q[2] - g[2] * d]; }
    // square concave corners: snap coordinates that sit within ~h of a cell plane, if the result stays on the surface
    for (let a = 0; a < 3; a++) {
      const r = Math.round(q[a]);
      if (Math.abs(q[a] - r) < 0.9 * h && Math.abs(q[a] - r) > 1e-7) { const s = q.slice(); s[a] = r; if (Math.abs(sdf(...s)) < 2e-4) q = s; }
    }
    pos[v] = q[0]; pos[v + 1] = q[1]; pos[v + 2] = q[2];
  }
  const ind = [];
  const cv = (i, j, k) => (i < 0 || j < 0 || k < 0 || i >= nx - 1 || j >= ny - 1 || k >= nz - 1 ? -1 : cellVert[cidx(i, j, k)]);
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const f0 = F[idx(i, j, k)] > 0;
    for (let a = 0; a < 3; a++) {
      const d = [0, 0, 0]; d[a] = 1;
      const f1 = F[idx(i + d[0], j + d[1], k + d[2])] > 0;
      if (f0 === f1) continue;
      const b = (a + 1) % 3, cc = (a + 2) % 3;
      const q = [];
      for (const [ob, oc] of [[0, 0], [-1, 0], [-1, -1], [0, -1]]) { const o = [0, 0, 0]; o[b] = ob; o[cc] = oc; q.push(cv(i + o[0], j + o[1], k + o[2])); }
      if (q.some((x) => x < 0)) continue;
      if (!f0) ind.push(q[0], q[1], q[2], q[0], q[2], q[3]); else ind.push(q[0], q[2], q[1], q[0], q[3], q[2]);
    }
  }
  // weld vertices that the projection/snapping moved onto the same point, drop degenerate triangles
  {
    const map = new Map(); const remapW = new Int32Array(pos.length / 3); const np = [];
    for (let v = 0; v < pos.length / 3; v++) {
      const k = `${Math.round(pos[v*3]*1e5)},${Math.round(pos[v*3+1]*1e5)},${Math.round(pos[v*3+2]*1e5)}`;
      let id = map.get(k);
      if (id === undefined) { id = np.length / 3; map.set(k, id); np.push(pos[v*3], pos[v*3+1], pos[v*3+2]); }
      remapW[v] = id;
    }
    const ni = [];
    for (let t = 0; t < ind.length; t += 3) {
      const a = remapW[ind[t]], b = remapW[ind[t+1]], c2 = remapW[ind[t+2]];
      if (a === b || b === c2 || a === c2) continue;
      ni.push(a, b, c2);
    }
    pos.length = 0; for (const x of np) pos.push(x); ind.length = 0; for (const x of ni) ind.push(x);
  }
  // normals for decimation attributes
  const P = new Float32Array(pos);
  const nv0 = P.length / 3;
  const NA = new Float32Array(nv0 * 3);
  for (let v = 0; v < nv0; v++) { const g = grad(P[v*3], P[v*3+1], P[v*3+2]); NA[v*3] = g[0]; NA[v*3+1] = g[1]; NA[v*3+2] = g[2]; }
  MeshoptSimplifier.useExperimentalFeatures = true;
  let [si, err] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(ind), P, 3, NA, 3, [ATTR_W, ATTR_W, ATTR_W], null, MAX_TRIS * 3, TARGET_ERROR, ['ErrorAbsolute']);
  // drop zero-volume "fins": triangles that appear twice over the same 3 vertices (both cancel)
  {
    const cnt = new Map();
    const keyOf = (t) => [si[t], si[t + 1], si[t + 2]].sort((a, b) => a - b).join('_');
    for (let t = 0; t < si.length; t += 3) cnt.set(keyOf(t), (cnt.get(keyOf(t)) ?? 0) + 1);
    const keep = [];
    for (let t = 0; t < si.length; t += 3) if (cnt.get(keyOf(t)) === 1) keep.push(si[t], si[t + 1], si[t + 2]);
    si = new Uint32Array(keep);
  }
  // compact
  const remap = new Int32Array(nv0).fill(-1);
  const outP = [], outN = [], outAO = [], outI = [];
  for (const i0 of si) {
    if (remap[i0] < 0) {
      remap[i0] = outP.length / 3;
      const x = P[i0*3], y = P[i0*3+1], z = P[i0*3+2];
      const g = grad(x, y, z);
      outP.push(x - g[0] * GAP, y - g[1] * GAP, z - g[2] * GAP); outN.push(...g);
      // SDF ambient occlusion (self-occlusion of the piece: notch corners get darker)
      let occ = 0, w = 1;
      for (const dd of [0.06, 0.14, 0.26, 0.42]) { occ += w * Math.max(0, dd - sdf(x + g[0]*dd, y + g[1]*dd, z + g[2]*dd)) / dd; w *= 0.6; }
      outAO.push(Math.max(0.35, 1 - 0.55 * occ));
    }
    outI.push(remap[i0]);
  }
  return { pos: outP, nor: outN, ao: outAO, ind: outI, rawTris: ind.length / 3, tris: outI.length / 3, err };
}

function main() {
  const dir = 'src/data/puzzles';
  const outDir = 'public/meshes';
  fs.mkdirSync(outDir, { recursive: true });
  for (const lod of LODS) for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    const def = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    const outFile = path.join(outDir, `${def.id}${lod.suffix}.bin`);
    // skip non-voxel puzzle data (e.g. Huarong Dao layouts)
    if (!Array.isArray(def.pieces) || !def.pieces[0] || !def.pieces[0].voxels) {
      console.log('bake: skip non-voxel', file);
      continue;
    }
    const hashes = def.pieces.map((p) => voxelHash(p.voxels));
    if (fs.existsSync(outFile) && !process.argv.includes('--force')) {
      try {
        const buf = fs.readFileSync(outFile);
        const hl = buf.readUInt32LE(0);
        const head = JSON.parse(buf.subarray(4, 4 + hl).toString('utf8'));
        if (JSON.stringify(head.pieces.map((p) => p.hash)) === JSON.stringify(hashes)) { console.log(`bake: ${def.id}${lod.suffix} up to date`); continue; }
      } catch { /* rebake */ }
    }
    const t0 = Date.now();
    const parts = [];
    const head = { version: 2, R, pieces: [] };
    let offset = 0;
    for (const [i, p] of def.pieces.entries()) {
      const m = bakePiece(p.voxels, lod.maxTris, lod.error);
      if (m.tris > 5000) throw new Error(`piece ${p.id}: ${m.tris} triangles > 5000`);
      const nv = m.pos.length / 3;
      // vertex-cache / fetch order, then meshopt codecs (decoded at runtime by three's meshopt_decoder)
      const idx32 = new Uint32Array(m.ind);
      const [remap, unique] = MeshoptEncoder.reorderMesh(idx32, true, false);
      // interleaved 12-byte vertex: int16 x,y,z (1/1024 cell), int16 pad, int8 nx,ny,nz, uint8 ao
      const vb = new ArrayBuffer(unique * 12);
      const dv = new DataView(vb);
      for (let v = 0; v < nv; v++) {
        const o = remap[v] * 12;
        if (remap[v] === 0xffffffff) continue;
        for (let k = 0; k < 3; k++) dv.setInt16(o + k * 2, Math.round(m.pos[v * 3 + k] * 1024), true);
        for (let k = 0; k < 3; k++) dv.setInt8(o + 8 + k, Math.round(m.nor[v * 3 + k] * 127));
        dv.setUint8(o + 11, Math.round(m.ao[v] * 255));
      }
      const ib = new Uint16Array(idx32);
      const encV = MeshoptEncoder.encodeVertexBuffer(new Uint8Array(vb), unique, 12);
      const encI = MeshoptEncoder.encodeIndexBuffer(new Uint8Array(ib.buffer), ib.length, 2);
      const entry = { id: p.id, hash: hashes[i], vertices: unique, triangles: m.tris, rawTriangles: m.rawTris, offsets: [] };
      for (const arr of [encV, encI]) {
        const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
        entry.offsets.push(offset, b.length);
        const pad = (4 - (b.length % 4)) % 4;
        parts.push(b, Buffer.alloc(pad));
        offset += b.length + pad;
      }
      head.pieces.push(entry);
      console.log(`bake: ${def.id}${lod.suffix}/${p.id} ${m.rawTris} -> ${m.tris} tris, ${nv} verts`);
    }
    let hb = Buffer.from(JSON.stringify(head), 'utf8');
    hb = Buffer.concat([hb, Buffer.alloc((4 - (hb.length % 4)) % 4, 0x20)]);
    const lenB = Buffer.alloc(4); lenB.writeUInt32LE(hb.length, 0);
    fs.writeFileSync(outFile, Buffer.concat([lenB, hb, ...parts]));
    console.log(`bake: wrote ${outFile} (${fs.statSync(outFile).size} bytes) in ${Date.now() - t0} ms`);
  }
}
await MeshoptSimplifier.ready;
await MeshoptEncoder.ready;
main();
