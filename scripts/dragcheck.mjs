// Drag-distance check: drag key A by an exact number of cells of measured screen distance,
// 7 distances from 0.4 to 3 cells, with mouse (desktop) and touch (phone emulation). A drag must
// never move more steps than round-with-hysteresis allows (0.65 cell threshold, never at 0.5).
// Usage: npm run build && npm run preview, then: CHROME=/path/to/chrome node scripts/dragcheck.mjs
import { chromium } from 'playwright-core';
const URL = process.env.URL || 'http://localhost:4173/';
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const out = {};
for (const mode of ['desktop-mouse', 'mobile-touch']) {
  const touchMode = mode === 'mobile-touch';
  const ctx = await b.newContext(touchMode
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
    : { viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL + (touchMode ? '?q=low' : '?q=high'));
  await page.waitForFunction(() => window.__game && window.__game.fps > 0 && (!window.__game.stats || window.__game.stats.assetsReadyAt > 0), null, { timeout: 60000 });
  await page.waitForTimeout(600);
  const cdp = touchMode ? await ctx.newCDPSession(page) : null;
  const down = async (p) => touchMode ? cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y, id: 0 }] }) : (await page.mouse.move(p.x, p.y), page.mouse.down());
  const move = async (p) => touchMode ? cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x, y: p.y, id: 0 }] }) : page.mouse.move(p.x, p.y);
  const up = async () => touchMode ? cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) : page.mouse.up();
  // Grab point: top face of key A's +x end cell. Path = waypoints in cells along +x.
  const G = [2.5, 1, -1.5];
  const proj = (c) => page.evaluate(([x, y, z]) => window.__game.project(x, y, z), [G[0] + c, G[1], G[2]]);
  const run = async (name, waypoints) => {
    await page.evaluate(() => window.__game.reset()); await page.waitForTimeout(400);
    const p0 = await proj(0);
    await down(p0);
    let prev = 0;
    const pxLens = [];
    for (const w of waypoints) {
      const N = 30;
      for (let i = 1; i <= N; i++) { const c = prev + (w - prev) * i / N; await move(await proj(c)); }
      const pw = await proj(w); pxLens.push(+Math.hypot(pw.x - p0.x, pw.y - p0.y).toFixed(1));
      prev = w;
    }
    await up(); await page.waitForTimeout(500);
    const s = await page.evaluate(() => ({ st: window.__game.state, d: window.__game.lastDrag }));
    out[mode + ' ' + name] = { pieceGrabbed: s.d.piece === 0 ? 'A' : s.d.piece, axis: 'xyz'[s.d.axis], screenPx: pxLens, measuredTravelCells: +s.d.travel.toFixed(3), stepsMoved: s.st.offsets[0], moveCount: s.st.moves };
  };
  // expected steps with 0.65 hysteresis: floor(d + 0.35)
  for (const d of [0.4, 0.6, 0.7, 1.0, 1.4, 2.0, 3.0]) {
    await run(`${d.toFixed(1)} cells`, [d]);
    const r = out[`${mode} ${d.toFixed(1)} cells`];
    r.expectedSteps = Math.floor(d + 0.35);
    r.ok = r.stepsMoved === r.expectedSteps;
  }
  await run('3.0 then back to 1.0', [3.0, 1.0]);
  out[`${mode} 3.0 then back to 1.0`].ok = out[`${mode} 3.0 then back to 1.0`].stepsMoved === 1;
  out[mode + ' errors'] = errors;
  await ctx.close();
}
await b.close();
out.allOk = Object.values(out).every((v) => !v || Array.isArray(v) ? (Array.isArray(v) ? v.length === 0 : true) : v.ok !== false);
console.log(JSON.stringify(out, null, 1));
