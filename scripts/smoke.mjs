// Headless smoke + FPS check. Usage: npm run build && npm run preview  (another terminal)
//   npm i --no-save playwright-core && CHROME=/path/to/chrome OUT=/tmp node scripts/smoke.mjs
import { chromium } from 'playwright-core';
const URL = process.env.URL || 'http://localhost:4173/';
const OUT = process.env.OUT || '.';
import path from 'path';
const out = {};
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

// ---------- 1. desktop, high tier, real mouse drags ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto(URL + '?q=high&fps=1');
  await page.waitForFunction(() => window.__game && window.__game.fps > 0 && (!window.__game.stats || window.__game.stats.assetsReadyAt > 0), null, { timeout: 60000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT, 'shot.png') });
  out.quality = await page.evaluate(() => window.__game.quality);

  // wrong move by mouse: drag piece B (front X beam, end cell at x=2,y=0,z=1) along +x
  const drag = async (from, to, steps = 20) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let i = 1; i <= steps; i++) await page.mouse.move(from.x + (to.x - from.x) * i / steps, from.y + (to.y - from.y) * i / steps);
    await page.mouse.up();
    await page.waitForTimeout(400);
  };
  const before = await page.evaluate(() => window.__game.state);
  const bTop = await page.evaluate(() => window.__game.project(2.5, 1, 0.5));
  const bFar = await page.evaluate(() => window.__game.project(5.5, 1, 0.5));
  await drag(bTop, bFar);
  const afterB = await page.evaluate(() => window.__game.state);
  out.mouseDragB_blocked = JSON.stringify(before.offsets) === JSON.stringify(afterB.offsets) && afterB.moves === 0;

  // key A: top of its +x end cell (x=2, y=0, z=-2..-1) -> drag along +x by 3 steps
  const aTop = await page.evaluate(() => window.__game.project(2.5, 1, -1.5));
  const aFar = await page.evaluate(() => window.__game.project(5.5, 1, -1.5));
  await drag(aTop, aFar);
  const afterA = await page.evaluate(() => window.__game.state);
  out.mouseDragA_offsets = afterA.offsets.slice(0, 3);
  out.mouseDragA_moves = afterA.moves;
  await page.screenshot({ path: path.join(OUT, 'drag.png') });

  // empty space drag -> orbit (camera should change, state should not)
  const camBefore = await page.evaluate(() => window.__game.state.moves);
  await drag({ x: 150, y: 650 }, { x: 400, y: 600 });
  out.orbitDidNotMove = (await page.evaluate(() => window.__game.state.moves)) === camBefore;

  // reset via button
  await page.click('#reset');
  await page.waitForTimeout(300);
  const r = await page.evaluate(() => window.__game.state);
  out.resetOk = r.moves === 0 && r.offsets.every((v) => v === 0);

  // solve with the debug hook (data-file solution)
  await page.evaluate(() => window.__game.playSolution(60));
  await page.waitForTimeout(2500);
  const s = await page.evaluate(() => window.__game.state);
  out.solved = s.solved;
  out.bannerVisible = await page.isVisible('#banner');
  out.bannerText = await page.textContent('#banner');
  await page.screenshot({ path: path.join(OUT, 'solved.png') });
  out.desktopConsole = errors;
  await ctx.close();
}

// ---------- 2. mobile emulation, low tier, 4x CPU, slow 4G ----------
for (const q of ['low', 'high']) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  // Lighthouse "Slow 4G": 150 ms RTT, 1.6 Mbps down, 750 Kbps up
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const t0 = Date.now();
  await page.goto(URL + (q === 'low' ? '?fps=1' : '?q=high&fps=1'));
  await page.waitForFunction(() => window.__game && window.__game.fps > 0, null, { timeout: 30000, polling: 50 });
  const firstFrameMs = Date.now() - t0;
  const nav = await page.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; return { dcl: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd) }; });
  const tier = await page.evaluate(() => window.__game.quality);
  await page.waitForTimeout(800);
  if (q === 'low') await page.screenshot({ path: path.join(OUT, 'mobile_low.png') });
  // FPS while dragging: orbit drag on empty space + piece A back-and-forth steps
  await page.evaluate(() => {
    window.__fpsFrames = []; let last = performance.now();
    const tick = (t) => { window.__fpsFrames.push(t - last); last = t; if (window.__fpsFrames.length < 100000) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  const start = Date.now();
  let i = 0;
  while (Date.now() - start < 6000) {
    // orbit drag via mouse on empty area
    await page.mouse.move(60, 700); await page.mouse.down();
    for (let k = 0; k < 15; k++) await page.mouse.move(60 + k * 12, 700 - k * 3);
    await page.mouse.up();
    // piece moves (animated) via hook
    await page.evaluate((d) => window.__game.applyMove('A', 'x', d), i % 2 ? -1 : 1);
    i++;
  }
  const stats = await page.evaluate(() => {
    const f = window.__fpsFrames.slice(5); const tot = f.reduce((a, b) => a + b, 0);
    const sorted = [...f].sort((a, b) => a - b);
    return { frames: f.length, avgFps: +(1000 * f.length / tot).toFixed(1), p95FrameMs: +sorted[Math.floor(sorted.length * 0.95)].toFixed(1), maxFrameMs: +sorted[sorted.length - 1].toFixed(1) };
  });
  out['mobile_' + q] = { tier, firstFrameMs, nav, ...stats, errors };
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify(out, null, 2));
