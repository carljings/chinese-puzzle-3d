/** Shared first-screen marks for every game route.\n * Values are milliseconds from navigationStart (performance.timeOrigin / performance.now()). */
export type BootTimings = {
  firstFrame?: number;
  fullyTextured?: number;
  fadeDuration?: number;
  assetsReadyAt?: number;
};

declare global {
  interface Window {
    __bootTimings?: BootTimings;
    __bootTiming?: BootTimings;
  }
}

export function bootTimings(): BootTimings {
  const t = (window.__bootTimings ??= window.__bootTiming ??= {});
  window.__bootTiming = t;
  window.__bootTimings = t;
  return t;
}

export function markBoot(name: 'firstFrame' | 'fullyTextured' | 'assetsReadyAt', at = performance.now()): number {
  const t = bootTimings();
  if (t[name] == null) t[name] = at;
  try {
    performance.mark(name);
  } catch {
    /* ignore duplicate marks */
  }
  return at;
}

/** Animate a 0..1 parameter over `ms`. The running rAF loop paints each step. */
export function fadeUniform(set: (u: number) => void, ms = 200): Promise<number> {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const step = (now: number) => {
      const u = Math.min(1, (now - t0) / ms);
      set(u);
      if (u < 1) requestAnimationFrame(step);
      else {
        const dur = now - t0;
        bootTimings().fadeDuration = dur;
        resolve(dur);
      }
    };
    requestAnimationFrame(step);
  });
}
