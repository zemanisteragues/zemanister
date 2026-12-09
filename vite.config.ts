import { defineConfig } from 'vite';

/**
 * `OUTPOST_PORT=5181 npm run dev:test` starts an isolated server for automated checks:
 * fixed port, its own dependency cache, and no hot-reload (so a file saved elsewhere
 * cannot reload the page in the middle of a scripted run).
 */
const test = process.env.OUTPOST_TEST === '1';
const port = Number(process.env.OUTPOST_PORT) || 5173;

export default defineConfig({
  // Relative base so the built site works from any path (GitHub Pages, a sub-folder, file hosting …).
  base: './',
  cacheDir: test ? `node_modules/.vite-test-${port}` : 'node_modules/.vite',
  server: test ? { port, strictPort: true, hmr: false } : { port },
  build: {
    target: 'es2022',
    // The physics engine ships its 3 MB WebAssembly inlined as base64 (the "compat" package),
    // which alone is 4.1 MB of the bundle; everything else is about 1 MB.
    chunkSizeWarningLimit: 6000,
  },
});
