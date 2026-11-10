import type { SoundKind } from './synth';

/** Variants per kind (kept in sync with synth.ts by a unit test; synth itself is loaded lazily). */
export const VARIANTS: Record<SoundKind, number> = { clack: 3, knock: 2, pop: 2 };

export interface SoundLogEntry {
  t: number; // performance.now()
  kind: SoundKind;
  variant: number;
  rate: number;
  gain: number;
  /** false when muted or audio unavailable (the call is still logged). */
  played: boolean;
}

/**
 * Tiny WebAudio player. The context is created lazily on the first user gesture (autoplay
 * rules); buffers are synthesised once. Every play() call is logged for automated checks.
 */
export class Sound {
  enabled = true;
  readonly log: SoundLogEntry[] = [];
  private ctx: AudioContext | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private lastVariant = new Map<SoundKind, number>();
  private synth: typeof import('./synth') | null = null;

  constructor() {
    try {
      this.enabled = localStorage.getItem('cp3d.sound') !== 'off';
    } catch {
      /* ignore */
    }
    const unlock = () => {
      this.ensure();
      if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
    };
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    try {
      localStorage.setItem('cp3d.sound', on ? 'on' : 'off');
    } catch {
      /* ignore */
    }
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    try {
      this.ctx = new AC();
    } catch {
      return null;
    }
    void import('./synth').then((m) => {
      this.synth = m;
      this.prewarm();
    });
    return this.ctx;
  }

  /** Synthesise all variants one per idle slot, so the first clack never costs a frame. */
  private prewarm(): void {
    const todo: [SoundKind, number][] = [];
    for (const k of Object.keys(VARIANTS) as SoundKind[]) for (let v = 0; v < VARIANTS[k]; v++) todo.push([k, v]);
    const idle: (cb: () => void) => void =
      typeof requestIdleCallback === 'function' ? (cb) => requestIdleCallback(cb, { timeout: 2000 }) : (cb) => setTimeout(cb, 50);
    const step = () => {
      const t = todo.shift();
      if (!t) return;
      this.buffer(t[0], t[1]);
      idle(step);
    };
    idle(step);
  }

  private buffer(kind: SoundKind, variant: number): AudioBuffer | null {
    const ctx = this.ctx;
    if (!ctx || !this.synth) return null;
    const k = `${kind}:${variant}`;
    let b = this.buffers.get(k);
    if (!b) {
      const data = this.synth.synthWood(kind, variant, ctx.sampleRate);
      b = ctx.createBuffer(1, data.length, ctx.sampleRate);
      b.copyToChannel(data, 0);
      this.buffers.set(k, b);
    }
    return b;
  }

  /** Play a random variant (never the same one twice in a row) with slight pitch/level jitter. */
  play(kind: SoundKind, gain = 1, delay = 0): void {
    const n = VARIANTS[kind];
    let v = Math.floor(Math.random() * n);
    if (n > 1 && v === this.lastVariant.get(kind)) v = (v + 1) % n;
    this.lastVariant.set(kind, v);
    const rate = 0.95 + Math.random() * 0.1;
    const g = gain * (0.85 + Math.random() * 0.15);
    const ctx = this.enabled ? this.ctx : null;
    const entry: SoundLogEntry = { t: performance.now() + delay * 1000, kind, variant: v, rate: +rate.toFixed(3), gain: +g.toFixed(3), played: false };
    this.log.push(entry);
    if (this.log.length > 500) this.log.shift();
    if (!ctx || ctx.state !== 'running') return;
    const b = this.buffer(kind, v);
    if (!b) return;
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.playbackRate.value = rate;
    const gn = ctx.createGain();
    gn.gain.value = g * 0.8;
    src.connect(gn).connect(ctx.destination);
    src.start(ctx.currentTime + delay);
    entry.played = true;
  }
}
