import { existsSync, readdirSync } from 'node:fs';
import { defineConfig } from 'vite';

// Every dev/*.html page is served by the dev server; only index.html is built for release.
const devDir = new URL('./dev', import.meta.url);
const devPages = Object.fromEntries(
  (existsSync(devDir) ? readdirSync(devDir) : [])
    .filter((f) => f.endsWith('.html'))
    .map((f) => [`dev-${f.replace(/\.html$/, '')}`, `dev/${f}`]),
);

export default defineConfig(({ command }) => ({
  base: './',
  server: { host: '127.0.0.1', port: Number(process.env.AFTERGLOW_PORT ?? 5230), strictPort: true },
  preview: { host: '127.0.0.1', port: 5231, strictPort: true },
  worker: { format: 'es' as const },
  // Dev server only. Name every package entry the studio imports, so the server never finds one
  // late: a late find makes it re-bundle and force a page reload, and now and then the page
  // throws "Cannot read properties of undefined (reading '__H')" first (AGENTS.md, Gotchas).
  optimizeDeps: { include: ['preact', 'preact/hooks', 'preact/jsx-runtime', 'preact/jsx-dev-runtime', '@preact/signals'] },
  build: {
    target: 'es2022',
    rollupOptions: { input: command === 'serve' ? { main: 'index.html', ...devPages } : { main: 'index.html' } },
  },
}));
