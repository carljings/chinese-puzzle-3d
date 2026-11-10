// Bake public/env/iron-studio.png via headless Chrome + three.js PMREM.
// Usage: node tools/bake-iron-env.mjs
// Needs Chrome and puppeteer-core or playwright-core (not a repo dependency).
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outPath = path.join(root, 'public/env/iron-studio.png');
const mime = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1');
  const file = path.normalize(url.pathname === '/' ? '/tools/bake-iron-env.html' : url.pathname);
  const full = path.join(root, file);
  if (!full.startsWith(root)) {
    res.writeHead(403);
    res.end();
    return;
  }
  try {
    const body = await readFile(full);
    res.writeHead(200, { 'content-type': mime[path.extname(full)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const pageUrl = `http://127.0.0.1:${port}/tools/bake-iron-env.html`;

async function loadLauncher() {
  const candidates = [
    'puppeteer-core',
    'playwright-core',
    '/tmp/verify-cp3d/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js',
    '/tmp/verify-cp3d/node_modules/playwright-core/index.mjs',
  ];
  for (const id of candidates) {
    try {
      if (id.startsWith('/') && !existsSync(id)) continue;
      const mod = await import(id.startsWith('/') ? pathToFileURL(id).href : id);
      return { id, mod };
    } catch {
      /* try next */
    }
  }
  throw new Error('Need puppeteer-core or playwright-core to bake the env map');
}

const { id, mod } = await loadLauncher();
const chrome = process.env.CHROME || '/usr/bin/google-chrome';
let browser;
let page;
if (id.includes('playwright')) {
  browser = await mod.chromium.launch({
    executablePath: chrome,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  page = await browser.newPage();
} else {
  const puppeteer = mod.default || mod;
  browser = await puppeteer.launch({
    executablePath: chrome,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  page = await browser.newPage();
}
page.on('console', (m) => console.log('page:', m.text()));
page.on('pageerror', (e) => console.error('pageerror', e));
await page.goto(pageUrl, { waitUntil: 'networkidle0', timeout: 60000 });
const bake = await page.waitForFunction(() => window.__BAKE && window.__BAKE.png, { timeout: 30000 });
const result = await page.evaluate(() => window.__BAKE);
await browser.close();
server.close();

const b64 = result.png.replace(/^data:image\/png;base64,/, '');
const buf = Buffer.from(b64, 'base64');
await writeFile(outPath, buf);
console.log(JSON.stringify({ outPath, bytes: buf.length, width: result.width, height: result.height, peak: result.peak }, null, 2));
if (buf.length < 400 || result.width < 64 || result.height < 32) {
  process.exit(1);
}
