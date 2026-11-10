/// <reference types="vitest" />
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 700,
    // terser packs three.js ~4 KB (gzip) tighter than esbuild: less to download before the first frame
    minify: 'terser',
    terserOptions: { compress: { passes: 2, ecma: 2020 }, format: { comments: false } },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 60000,
  },
});
