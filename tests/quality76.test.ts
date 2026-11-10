/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import fs from 'fs';
import { MeshoptDecoder } from 'meshoptimizer/meshopt_decoder_reference.js';
import { detectAutoTier, PRESETS } from '../src/quality';
import { easeInOutCubic, easeOutCubic, peak, springStep } from '../src/anim/easing';
import { parseBakedMeshes, voxelHash, type MeshDecoder } from '../src/render/meshes';
import { synthWood, variantCount } from '../src/audio/synth';
import { VARIANTS } from '../src/audio/sound';
import { loadLuban6 } from '../src/data/loadPuzzle';
import { buildPieces } from '../src/core/puzzle';

describe('quality tiers', () => {
  it('auto-picks by device', () => {
    expect(detectAutoTier({ userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) Mobile', hardwareConcurrency: 8 })).toBe('low');
    expect(detectAutoTier({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)', hardwareConcurrency: 6 })).toBe('low');
    expect(detectAutoTier({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', hardwareConcurrency: 16, gpu: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))' })).toBe('low');
    expect(detectAutoTier({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', hardwareConcurrency: 4, gpu: 'ANGLE (NVIDIA GeForce GTX 1060)' })).toBe('mid');
    expect(detectAutoTier({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)', hardwareConcurrency: 10, gpu: 'Apple M2' })).toBe('high');
  });
  it('tiers are cumulative (mid adds to low, high adds to mid)', () => {
    const { low, mid, high } = PRESETS;
    expect(low.shadowMapSize).toBe(0);
    expect(low.ao).toBe(0);
    expect(mid.shadowMapSize).toBeGreaterThan(0);
    expect(mid.ao).toBe(0.5);
    expect(mid.bloom && mid.smaa).toBe(true);
    expect(high.ao).toBe(1);
    expect(high.dof).toBe(true);
    expect(low.textureSize).toBeLessThan(mid.textureSize);
    expect(low.pixelRatioCap).toBe(1.5);
    expect(mid.pixelRatioCap).toBe(2);
    expect(high.pixelRatioCap).toBe(2);
  });
});

describe('easing', () => {
  it('curves start at 0 and end exactly at 1', () => {
    for (const f of [easeOutCubic, easeInOutCubic, springStep]) {
      expect(f(0)).toBeCloseTo(0, 9);
      expect(f(1)).toBe(1);
    }
  });
  it('ease-out never overshoots; the key spring overshoots < 20 % of a cell', () => {
    expect(peak(easeOutCubic)).toBeLessThanOrEqual(1);
    const p = peak(springStep);
    expect(p).toBeGreaterThan(1.05);
    expect(p).toBeLessThan(1.2);
  });
});

describe.each(['luban6.bin', 'luban6.low.bin'])('baked bevel meshes %s', (file) => {
  const def = loadLuban6();
  const buf = fs.readFileSync('public/meshes/' + file);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  it('match the data file and stay within 5000 triangles per stick', async () => {
    await MeshoptDecoder.ready;
    const { geoms, header } = parseBakedMeshes(ab, def, def.unit, MeshoptDecoder as unknown as MeshDecoder);
    const pieces = buildPieces(def);
    geoms.forEach((g, i) => {
      expect(g, `piece ${def.pieces[i].id} baked`).not.toBeNull();
      const tris = g!.index!.count / 3;
      expect(tris).toBeLessThanOrEqual(5000);
      expect(header.pieces[i].hash).toBe(voxelHash(def.pieces[i].voxels, header.R));
      // inside the voxel bbox (the bevel only removes material)
      const bb = g!.boundingBox!;
      const pc = pieces[i];
      for (let a = 0; a < 3; a++) {
        expect(bb.min.getComponent(a)).toBeGreaterThanOrEqual(pc.min[a] - 1e-3);
        expect(bb.max.getComponent(a)).toBeLessThanOrEqual(pc.max[a] + 1 + 1e-3);
        // and nearly touching it (gap 0.012)
        expect(bb.min.getComponent(a)).toBeLessThan(pc.min[a] + 0.02);
      }
      // closed surface: every edge shared by exactly two triangles
      const idx = g!.index!.array;
      const edges = new Map<string, number>();
      for (let t = 0; t < idx.length; t += 3)
        for (let e = 0; e < 3; e++) {
          const a = idx[t + e], b = idx[t + ((e + 1) % 3)];
          const k = a < b ? `${a}_${b}` : `${b}_${a}`;
          edges.set(k, (edges.get(k) ?? 0) + 1);
        }
      const bad = [...edges.values()].filter((n) => n !== 2).length;
      if (bad) console.log(def.pieces[i].id, [...edges.entries()].filter(([, n]) => n !== 2));
      expect(bad).toBe(0);
    });
  });
  it('an edited piece falls back to runtime geometry (hash mismatch)', async () => {
    await MeshoptDecoder.ready;
    const edited = JSON.parse(JSON.stringify(def));
    edited.pieces[1].voxels = edited.pieces[1].voxels.slice(1);
    const { geoms } = parseBakedMeshes(ab, edited, def.unit, MeshoptDecoder as unknown as MeshDecoder);
    expect(geoms[1]).toBeNull();
    expect(geoms[0]).not.toBeNull();
  });
});

describe('synthesised wood sounds', () => {
  it('have at least 2 distinct variants per kind, no clipping', () => {
    for (const k of ['clack', 'knock', 'pop'] as const) {
      expect(variantCount(k)).toBeGreaterThanOrEqual(2);
      expect(VARIANTS[k]).toBe(variantCount(k));
      const a = synthWood(k, 0, 44100), b = synthWood(k, 1, 44100);
      let peakA = 0, diff = 0;
      for (let i = 0; i < Math.min(a.length, b.length); i++) {
        peakA = Math.max(peakA, Math.abs(a[i]));
        diff += Math.abs(a[i] - b[i]);
      }
      expect(peakA).toBeLessThanOrEqual(0.71);
      expect(diff / a.length).toBeGreaterThan(0.01);
      expect(a.length / 44100).toBeLessThan(0.6);
    }
  });
});
