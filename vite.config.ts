/// <reference types="vitest" />
import { defineConfig, type Plugin } from 'vite';
import type { OutputChunk } from 'rollup';

/**
 * V1.0 (992fa92) used Vite's default esbuild minify. A later switch to terser
 * saved ~4 KB gzip but emitted the whole three.js chunk as a single ~500 KB
 * line, which V8 parses ~25× slower than V1's wrapped lines (tester: ~1050 ms
 * vs ~40 ms for a similar number of bytes). Stay on esbuild.
 *
 * The shared `three` chunk is modulepreloaded from index.html so a deep link
 * does not waterfall the ~500 KB download behind the tiny router.
 */
function preloadThree(): Plugin {
  return {
    name: 'preload-three',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (!ctx.bundle) return html;
        const hrefs = Object.values(ctx.bundle)
          .filter((c): c is OutputChunk => c.type === 'chunk' && (c.name === 'three' || /(^|\/)three-/.test(c.fileName)))
          .map((c) => c.fileName);
        if (!hrefs.length) return html;
        const links = hrefs.map((f) => `    <link rel="modulepreload" crossorigin href="./${f}">`).join('\n');
        return html.replace('</head>', `${links}\n  </head>`);
      },
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [preloadThree()],
  build: {
    target: 'es2020',
    sourcemap: false,
    minify: 'esbuild',
    chunkSizeWarningLimit: 700,
    modulePreload: { polyfill: true },
    rollupOptions: {
      output: {
        // Keep three core in one cacheable chunk so we can preload it.
        // examples/jsm (OrbitControls, RoomEnvironment, post) stay with their
        // importers so postprocessing is still lazy.
        manualChunks(id) {
          if (id.includes('node_modules/three/build') || id.includes('node_modules/three/src')) {
            return 'three';
          }
        },
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 60000,
  },
});
