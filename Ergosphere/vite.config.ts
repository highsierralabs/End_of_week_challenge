import { existsSync, readdirSync } from 'node:fs';
import { defineConfig } from 'vite';

// Every dev/*.html page is served by the dev server; only index.html is built for release, so a
// dev page can never reach the published site. The site is served from a subfolder
// (.../ergosphere/), so the base is relative.
const devDir = new URL('./dev', import.meta.url);
const devPages = Object.fromEntries(
  (existsSync(devDir) ? readdirSync(devDir) : [])
    .filter((f) => f.endsWith('.html'))
    .map((f) => [`dev-${f.replace(/\.html$/, '')}`, `dev/${f}`]),
);

export default defineConfig(({ command }) => ({
  base: './',
  server: { host: '127.0.0.1', port: Number(process.env.ERGOSPHERE_PORT ?? 5260), strictPort: true },
  preview: { host: '127.0.0.1', port: 5261, strictPort: true },
  worker: { format: 'es' as const },
  // Dev server only: name every package entry the app imports, so the server never finds one
  // late and force-reloads the page (seen in an earlier build of this repository; AGENTS.md).
  optimizeDeps: { include: ['preact', 'preact/hooks', 'preact/jsx-runtime', 'preact/jsx-dev-runtime', '@preact/signals'] },
  build: {
    target: 'es2022',
    rollupOptions: { input: command === 'serve' ? { main: 'index.html', ...devPages } : { main: 'index.html' } },
  },
}));
