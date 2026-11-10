/**
 * Bake public/tex/huarong-labels.png (512×512 sprite sheet).
 * Keep drawHuarongLabel in sync with src/huarong/labelAtlas.ts.
 *
 * Usage (needs Chrome + puppeteer): node tools/bake-huarong-labels.mjs [outfile]
 */
import puppeteer from 'puppeteer-core';
import fs from 'fs';
import path from 'path';

const out = process.argv[2] || path.resolve('public/tex/huarong-labels.png');

const html = `<!doctype html><meta charset="utf-8"><canvas id="c" width="512" height="512"></canvas>
<script>
const REGIONS = [
  { text: '曹操', x: 0, y: 0, w: 256, h: 256 },
  { text: '关羽', x: 256, y: 0, w: 256, h: 128 },
  { text: '卒', x: 256, y: 128, w: 128, h: 128 },
  { text: '张飞', x: 0, y: 256, w: 128, h: 256 },
  { text: '赵云', x: 128, y: 256, w: 128, h: 256 },
  { text: '马超', x: 256, y: 256, w: 128, h: 256 },
  { text: '黄忠', x: 384, y: 256, w: 128, h: 256 },
];
function drawHuarongLabel(g, text, width, height) {
  const name = text.slice(0, 2);
  g.clearRect(0, 0, width, height);
  const pad = Math.round(Math.min(width, height) * 0.08);
  const rw = width - pad * 2;
  const rh = height - pad * 2;
  const r = Math.min(rw, rh) * 0.12;
  g.fillStyle = '#f3e6cc';
  g.beginPath();
  g.moveTo(pad + r, pad);
  g.lineTo(pad + rw - r, pad);
  g.quadraticCurveTo(pad + rw, pad, pad + rw, pad + r);
  g.lineTo(pad + rw, pad + rh - r);
  g.quadraticCurveTo(pad + rw, pad + rh, pad + rw - r, pad + rh);
  g.lineTo(pad + r, pad + rh);
  g.quadraticCurveTo(pad, pad + rh, pad, pad + rh - r);
  g.lineTo(pad, pad + r);
  g.quadraticCurveTo(pad, pad, pad + r, pad);
  g.closePath();
  g.fill();
  g.strokeStyle = '#8a6a4a88';
  g.lineWidth = Math.max(2, Math.round(Math.min(width, height) * 0.02));
  g.stroke();
  const fontPx = Math.floor(Math.min(rw, rh) * (name.length <= 1 ? 0.72 : 0.56));
  g.font = '700 ' + fontPx + 'px "Noto Sans CJK SC","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.strokeStyle = '#fff6e8';
  g.lineWidth = Math.max(3, Math.round(fontPx * 0.08));
  g.strokeText(name, width / 2, height / 2 + 1);
  g.fillStyle = '#2a1810';
  g.fillText(name, width / 2, height / 2 + 1);
}
async function bake() {
  await document.fonts.load('700 64px "Noto Sans CJK SC"').catch(() => {});
  const atlas = document.getElementById('c');
  const ctx = atlas.getContext('2d');
  ctx.clearRect(0, 0, 512, 512);
  for (const r of REGIONS) {
    const off = document.createElement('canvas');
    off.width = r.w;
    off.height = r.h;
    drawHuarongLabel(off.getContext('2d'), r.text, r.w, r.h);
    ctx.drawImage(off, r.x, r.y);
  }
  window.__png = atlas.toDataURL('image/png');
}
bake();
</script>`;

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
});
const page = await browser.newPage();
await page.setContent(html, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => typeof window.__png === 'string', { timeout: 20000 });
const dataUrl = await page.evaluate(() => window.__png);
await browser.close();
const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, buf);
console.log('wrote', out, buf.length, 'bytes');
