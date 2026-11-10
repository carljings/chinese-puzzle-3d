// Multi-touch check, 8 cases: pinch out/in with the first finger on empty space (drift 0 / 36 px)
// or on a stick (drift 4 / 15 px). A pinch must only zoom:
// azimuth/polar unchanged, distance changes, no piece moves.
// Usage: npm run build && npm run preview, then: CHROME=/path/to/chrome OUT=/tmp node scripts/pinch.mjs
import { chromium } from 'playwright-core';
const URL = process.env.URL || 'http://localhost:4173/';
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.goto(URL + '?q=low');
await page.waitForFunction(() => window.__game && window.__game.fps > 0 && (!window.__game.stats || window.__game.stats.assetsReadyAt > 0), null, { timeout: 60000 });
await page.waitForTimeout(800);
const cdp = await ctx.newCDPSession(page);
const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i, radiusX: 5, radiusY: 5, force: 1 })) });
const cam = () => page.evaluate(() => window.__game.camera());
const sleep = (ms) => page.waitForTimeout(ms);
const results = {};
const deg = (r) => +(r * 180 / Math.PI).toFixed(3);
const cases = [];
for (const dir of ['out', 'in']) for (const drift of [0, 36]) cases.push({ name: `empty-space pinch-${dir} drift ${drift}px`, onPiece: false, dir, drift });
for (const dir of ['out', 'in']) for (const drift of [4, 15]) cases.push({ name: `on-piece pinch-${dir} drift ${drift}px`, onPiece: true, dir, drift });
for (const c of cases) {
  await page.evaluate(() => window.__game.reset()); await sleep(600);
  const before = await cam();
  const st0 = await page.evaluate(() => window.__game.state);
  let f1;
  if (c.onPiece) { const p = await page.evaluate(() => window.__game.project(2.5, 1, -1.5)); f1 = [p.x, p.y]; } else f1 = [80, 700];
  await touch('touchStart', [f1]);
  // first finger drifts (as a real finger does before the 2nd lands)
  const n = c.drift ? 6 : 0;
  for (let i = 0; i < n; i++) { f1 = [f1[0] + c.drift / n, f1[1] - c.drift / (2 * n)]; await touch('touchMove', [f1]); await sleep(16); }
  let f2 = c.onPiece ? [f1[0] - 110, f1[1] + 120] : [f1[0] + 120, f1[1] - 60];
  await touch('touchStart', [f1, f2]);
  const s = c.dir === 'out' ? 1 : -1;
  for (let i = 0; i < 15; i++) {
    const v1 = [f1[0] - f2[0], f1[1] - f2[1]]; const L = Math.hypot(...v1); const k = 3 * s / L;
    f1 = [f1[0] + v1[0] * k, f1[1] + v1[1] * k]; f2 = [f2[0] - v1[0] * k, f2[1] - v1[1] * k];
    await touch('touchMove', [f1, f2]); await sleep(16);
  }
  // finger 2 lifts first, finger 1 keeps moving a bit, then lifts
  await touch('touchMove', [f1]);
  for (let i = 0; i < 4; i++) { f1 = [f1[0] + 5, f1[1]]; await touch('touchMove', [f1]); await sleep(16); }
  await touch('touchEnd', []);
  await sleep(1200);
  const after = await cam();
  const st1 = await page.evaluate(() => window.__game.state);
  const r = {
    before: { azimuthDeg: deg(before.azimuth), polarDeg: deg(before.polar), distance: +before.distance.toFixed(3) },
    after: { azimuthDeg: deg(after.azimuth), polarDeg: deg(after.polar), distance: +after.distance.toFixed(3) },
    dAzimuthDeg: deg(after.azimuth - before.azimuth), dPolarDeg: deg(after.polar - before.polar),
    piecesUnchanged: JSON.stringify(st0.offsets) === JSON.stringify(st1.offsets) && st0.moves === st1.moves,
  };
  r.zoomed = c.dir === 'out' ? after.distance < before.distance - 0.05 : after.distance > before.distance + 0.05;
  r.ok = Math.abs(r.dAzimuthDeg) < 0.05 && Math.abs(r.dPolarDeg) < 0.05 && r.piecesUnchanged && r.zoomed;
  results[c.name] = r;
}
// control: single-finger drag on empty space must still rotate
await page.evaluate(() => window.__game.reset()); await sleep(600);
const c0 = await cam();
let f = [80, 700]; await touch('touchStart', [f]);
for (let i = 0; i < 15; i++) { f = [f[0] + 10, f[1]]; await touch('touchMove', [f]); await sleep(16); }
await touch('touchEnd', []); await sleep(1000);
const c1 = await cam();
results.oneFingerRotate_dAzimuthDeg = +((c1.azimuth - c0.azimuth) * 180 / Math.PI).toFixed(3);
await page.screenshot({ path: (process.env.OUT || '.') + '/pinch.png' });
results.errors = errors;
results.allOk = cases.every((c) => results[c.name].ok) && Math.abs(results.oneFingerRotate_dAzimuthDeg) > 1 && errors.length === 0;
console.log(JSON.stringify(results, null, 1));
await b.close();
