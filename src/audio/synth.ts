/**
 * Procedural wood sounds (synthesised here, no recorded samples => no licence question).
 * Modal synthesis: a short filtered noise "contact" plus a few exponentially decaying partials
 * tuned like a small hardwood block. Each kind has several variants that are picked at random.
 */
export type SoundKind = 'clack' | 'knock' | 'pop';

interface Mode {
  f: number; // Hz
  a: number; // amplitude
  d: number; // decay time constant (s)
}

const VARIANTS: Record<SoundKind, Mode[][]> = {
  // a step that lands: bright, short
  clack: [
    [{ f: 1180, a: 1, d: 0.028 }, { f: 2310, a: 0.55, d: 0.018 }, { f: 3520, a: 0.3, d: 0.011 }, { f: 610, a: 0.35, d: 0.04 }],
    [{ f: 1340, a: 1, d: 0.025 }, { f: 2780, a: 0.5, d: 0.016 }, { f: 4100, a: 0.25, d: 0.01 }, { f: 700, a: 0.3, d: 0.035 }],
    [{ f: 1010, a: 1, d: 0.032 }, { f: 2050, a: 0.6, d: 0.02 }, { f: 3150, a: 0.28, d: 0.012 }, { f: 520, a: 0.4, d: 0.045 }],
  ],
  // blocked: duller, lower knock
  knock: [
    [{ f: 420, a: 1, d: 0.05 }, { f: 860, a: 0.45, d: 0.03 }, { f: 1490, a: 0.2, d: 0.016 }],
    [{ f: 380, a: 1, d: 0.055 }, { f: 790, a: 0.5, d: 0.032 }, { f: 1620, a: 0.18, d: 0.015 }],
  ],
  // key pulled free: hollow pop
  pop: [
    [{ f: 760, a: 1, d: 0.07 }, { f: 1530, a: 0.35, d: 0.04 }, { f: 2290, a: 0.15, d: 0.02 }],
    [{ f: 690, a: 1, d: 0.075 }, { f: 1400, a: 0.4, d: 0.042 }, { f: 2100, a: 0.16, d: 0.022 }],
  ],
};

export function variantCount(kind: SoundKind): number {
  return VARIANTS[kind].length;
}

/** Deterministic PRNG so every variant is reproducible (and testable). */
function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) / 4294967296) * 2 - 1;
  };
}

export function synthWood(kind: SoundKind, variant: number, sampleRate: number): Float32Array<ArrayBuffer> {
  const modes = VARIANTS[kind][variant % VARIANTS[kind].length];
  const maxD = Math.max(...modes.map((m) => m.d));
  const n = Math.ceil(sampleRate * (maxD * 7 + 0.01));
  const out = new Float32Array(n);
  const rnd = rng(1000 * (kind.length + 1) + variant * 7919);
  // contact transient: 3 ms of noise through a one-pole band-ish filter
  let lp = 0;
  const nT = Math.floor(sampleRate * 0.003);
  for (let i = 0; i < nT; i++) {
    lp += 0.35 * (rnd() - lp);
    const env = 1 - i / nT;
    out[i] += (rnd() - lp) * 0.45 * env * env;
  }
  for (const m of modes) {
    const ph = Math.abs(rnd()) * Math.PI;
    for (let i = 0; i < n; i++) {
      const t = i / sampleRate;
      out[i] += m.a * Math.exp(-t / m.d) * Math.sin(2 * Math.PI * m.f * t + ph);
    }
  }
  // soft attack (0.4 ms) to avoid a click, then normalise to -3 dBFS
  const att = Math.max(1, Math.floor(sampleRate * 0.0004));
  for (let i = 0; i < att; i++) out[i] *= i / att;
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i]));
  const g = 0.7 / (peak || 1);
  for (let i = 0; i < n; i++) out[i] *= g;
  return out;
}

/** 16-bit mono WAV (used by scripts/export-sounds to keep listenable evidence). */
export function toWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF');
  v.setUint32(4, 36 + samples.length * 2, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, 'data');
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
  return new Uint8Array(buf);
}
