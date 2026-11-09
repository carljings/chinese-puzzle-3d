// Multi-touch check: pinch (first finger on empty space, or on a stick) must only zoom:
// azimuth/polar unchanged, distance changes, no piece moves.
// Usage: npm run build && npm run preview, then: CHROME=/path/to/chrome OUT=/tmp node scripts/pinch.mjs
import { chromium } from 'playwright-core';
const URL = process.env.URL || 'http://localhost:4173/';
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.goto(URL + '?q=low');
await page.waitForFunction(() => window.__game && window.__game.fps > 0, null, { timeout: 20000 });
await page.waitForTimeout(800);
const cdp = await ctx.newCDPSession(page);
const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i, radiusX: 5, radiusY: 5, force: 1 })) });
const cam = () => page.evaluate(() => window.__game.camera());
const sleep = (ms) => page.waitForTimeout(ms);
const results = {};
for (const variant of ['pinch-out', 'pinch-in']) {
  await page.evaluate(() => window.__game.reset()); await sleep(600);
  const before = await cam();
  // finger 1 lands on empty space and drifts (as a real finger does before the 2nd lands)
  let f1 = [80, 700];
  await touch('touchStart', [f1]);
  for (let i = 0; i < 6; i++) { f1 = [f1[0] + 6, f1[1] - 3]; await touch('touchMove', [f1]); await sleep(16); }
  // finger 2 lands, then spread / pinch symmetrically around their midpoint
  let f2 = [f1[0] + 120, f1[1] - 60];
  await touch('touchStart', [f1, f2]);
  const s = variant === 'pinch-out' ? 1 : -1;
  for (let i = 0; i < 15; i++) {
    const k = s > 0 ? 4 : 2; f1 = [f1[0] - k * s, f1[1] + (k / 2) * s]; f2 = [f2[0] + k * s, f2[1] - (k / 2) * s];
    await touch('touchMove', [f1, f2]); await sleep(16);
  }
  // finger 2 lifts first, finger 1 keeps moving a bit, then lifts
  await touch('touchMove', [f1]); // releases finger 2 (CDP: changed points are released)
  for (let i = 0; i < 4; i++) { f1 = [f1[0] + 5, f1[1]]; await touch('touchMove', [f1]); await sleep(16); }
  await touch('touchEnd', []);
  await sleep(1200); // let damping settle
  const after = await cam();
  const deg = (r) => +(r * 180 / Math.PI).toFixed(3);
  results[variant] = {
    before: { azimuthDeg: deg(before.azimuth), polarDeg: deg(before.polar), distance: +before.distance.toFixed(3) },
    after: { azimuthDeg: deg(after.azimuth), polarDeg: deg(after.polar), distance: +after.distance.toFixed(3) },
    dAzimuthDeg: deg(after.azimuth - before.azimuth), dPolarDeg: deg(after.polar - before.polar),
    moves: (await page.evaluate(() => window.__game.state.moves)),
  };
}
// pinch whose FIRST finger lands on a stick (key A), drifting a little before the 2nd finger lands
for (const [variant, drift] of [['on-piece drift 4px', 4], ['on-piece drift 15px', 15]]) {
  await page.evaluate(() => window.__game.reset()); await sleep(600);
  const before = await cam();
  const st0 = await page.evaluate(() => window.__game.state);
  let f1p = await page.evaluate(() => window.__game.project(2.5, 1, -1.5));
  let f1 = [f1p.x, f1p.y];
  await touch('touchStart', [f1]);
  for (let i = 0; i < 5; i++) { f1 = [f1[0] + drift / 5, f1[1]]; await touch('touchMove', [f1]); await sleep(16); }
  let f2 = [f1[0] - 110, f1[1] + 120];
  await touch('touchStart', [f1, f2]);
  for (let i = 0; i < 15; i++) { f1 = [f1[0] + 3, f1[1] - 3]; f2 = [f2[0] - 3, f2[1] + 3]; await touch('touchMove', [f1, f2]); await sleep(16); }
  await touch('touchMove', [f1]);
  for (let i = 0; i < 4; i++) { f1 = [f1[0] + 5, f1[1]]; await touch('touchMove', [f1]); await sleep(16); }
  await touch('touchEnd', []);
  await sleep(1200);
  const after = await cam();
  const st1 = await page.evaluate(() => window.__game.state);
  const deg = (r) => +(r * 180 / Math.PI).toFixed(3);
  results[variant] = {
    firstFingerOnPiece: (await page.evaluate(() => window.__game.lastDrag.piece)) === 0 ? 'A' : 'no',
    before: { azimuthDeg: deg(before.azimuth), polarDeg: deg(before.polar), distance: +before.distance.toFixed(3) },
    after: { azimuthDeg: deg(after.azimuth), polarDeg: deg(after.polar), distance: +after.distance.toFixed(3) },
    dAzimuthDeg: deg(after.azimuth - before.azimuth), dPolarDeg: deg(after.polar - before.polar),
    piecesUnchanged: JSON.stringify(st0.offsets) === JSON.stringify(st1.offsets),
    movesBefore: st0.moves, movesAfter: st1.moves,
  };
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
console.log(JSON.stringify(results, null, 1));
await b.close();
