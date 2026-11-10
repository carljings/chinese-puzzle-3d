import * as THREE from 'three';

function halfToFloat(h) {
  const s = (h & 0x8000) >> 15;
  const e = (h & 0x7c00) >> 10;
  const f = h & 0x03ff;
  if (e === 0) return (s ? -1 : 1) * 2 ** -14 * (f / 1024);
  if (e === 0x1f) return f ? NaN : (s ? -1 : 1) * Infinity;
  return (s ? -1 : 1) * 2 ** (e - 15) * (1 + f / 1024);
}

function paintStudio(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const data = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const theta = (x / w) * Math.PI * 2;
      const phi = (y / h) * Math.PI;
      const dy = Math.cos(phi);
      const sp = Math.sin(phi);
      const dx = sp * Math.cos(theta);
      const dz = sp * Math.sin(theta);
      let r = 0.46;
      let g = 0.49;
      let b = 0.54;
      if (dy > 0.22) {
        const k = (dy - 0.22) / 0.78;
        r = 0.70 + 0.16 * k;
        g = 0.74 + 0.14 * k;
        b = 0.82 + 0.12 * k;
        if (dy > 0.84) {
          r = 1.0;
          g = 0.96;
          b = 0.88;
        }
      } else if (dy < -0.12) {
        const k = Math.min(1, (-dy - 0.12) / 0.88);
        r = 0.36 - 0.10 * k;
        g = 0.30 - 0.08 * k;
        b = 0.24 - 0.06 * k;
      }
      const key = Math.max(0, dx) ** 5;
      r += key * 0.62;
      g += key * 0.34;
      b += key * 0.08;
      const fill = Math.max(0, -dx) ** 2 * 0.42;
      r += fill * 0.10;
      g += fill * 0.20;
      b += fill * 0.38;
      const rim = Math.max(0, dz) ** 8 * 0.18;
      r += rim;
      g += rim * 0.95;
      b += rim * 0.85;
      const i = (y * w + x) * 4;
      data.data[i] = Math.round(Math.min(1, r) * 255);
      data.data[i + 1] = Math.round(Math.min(1, g) * 255);
      data.data[i + 2] = Math.round(Math.min(1, b) * 255);
      data.data[i + 3] = 255;
    }
  }
  ctx.putImageData(data, 0, 0);
  return c;
}

const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false });
renderer.setSize(32, 32);
document.body.appendChild(renderer.domElement);

const src = paintStudio(128, 64);
const srcTex = new THREE.CanvasTexture(src);
srcTex.mapping = THREE.EquirectangularReflectionMapping;
srcTex.colorSpace = THREE.LinearSRGBColorSpace;
srcTex.needsUpdate = true;

const pmrem = new THREE.PMREMGenerator(renderer);
const rt = pmrem.fromEquirectangular(srcTex);
const w = rt.width;
const h = rt.height;
const count = w * h * 4;
let floats = new Float32Array(count);
let readOk = false;
try {
  const u16 = new Uint16Array(count);
  renderer.readRenderTargetPixels(rt, 0, 0, w, h, u16);
  for (let i = 0; i < count; i++) floats[i] = halfToFloat(u16[i]);
  readOk = Number.isFinite(floats[0]) && (floats[0] !== 0 || floats[1] !== 0 || floats[2] !== 0 || floats.some((v) => v > 0.01));
} catch (e) {
  console.warn('half-float read failed', e);
}
if (!readOk) {
  try {
    const f32 = new Float32Array(count);
    renderer.readRenderTargetPixels(rt, 0, 0, w, h, f32);
    floats = f32;
    readOk = true;
  } catch (e) {
    console.warn('float read failed', e);
  }
}
if (!readOk) {
  const u8 = new Uint8Array(count);
  renderer.readRenderTargetPixels(rt, 0, 0, w, h, u8);
  floats = Float32Array.from(u8, (v) => v / 255);
}

const canvas = document.createElement('canvas');
canvas.width = w;
canvas.height = h;
const ctx = canvas.getContext('2d');
const image = ctx.createImageData(w, h);
let peak = 0;
for (let i = 0; i < w * h; i++) {
  peak = Math.max(peak, floats[i * 4], floats[i * 4 + 1], floats[i * 4 + 2]);
}
const expose = peak > 1 ? 1 / peak : 1;
for (let i = 0; i < w * h; i++) {
  image.data[i * 4] = Math.round(Math.min(1, Math.max(0, floats[i * 4] * expose)) * 255);
  image.data[i * 4 + 1] = Math.round(Math.min(1, Math.max(0, floats[i * 4 + 1] * expose)) * 255);
  image.data[i * 4 + 2] = Math.round(Math.min(1, Math.max(0, floats[i * 4 + 2] * expose)) * 255);
  image.data[i * 4 + 3] = 255;
}
ctx.putImageData(image, 0, 0);

window.__BAKE = {
  width: w,
  height: h,
  peak,
  expose,
  png: canvas.toDataURL('image/png'),
  cubeSize: 32,
};
srcTex.dispose();
pmrem.dispose();
rt.dispose();
console.log('BAKE_OK', w, h, 'peak', peak);
