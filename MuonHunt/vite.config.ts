import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// The site is served from a subfolder (.../muon-hunt/), so the base is relative. Every dev/*.html
// is served by the dev server only; the release builds the three public pages.
const devDir = new URL('./dev', import.meta.url);
const devPages = Object.fromEntries(
  (existsSync(devDir) ? readdirSync(devDir) : [])
    .filter((f) => f.endsWith('.html'))
    .map((f) => [`dev-${f.replace(/\.html$/, '')}`, fileURLToPath(new URL(`./dev/${f}`, import.meta.url))]),
);
const publicPages = Object.fromEntries(
  ['index', 'validation', 'sky']
    .map((name) => [name, fileURLToPath(new URL(`./${name}.html`, import.meta.url))])
    .filter(([, path]) => existsSync(path as string)),
);

export default defineConfig(({ command }) => ({
  base: './',
  server: { host: '127.0.0.1', port: Number(process.env.MUONHUNT_PORT ?? 5270), strictPort: true },
  preview: { host: '127.0.0.1', port: 5271, strictPort: true },
  worker: { format: 'es' as const },
  optimizeDeps: { include: ['preact', 'preact/hooks', 'preact/jsx-runtime', 'preact/jsx-dev-runtime', '@preact/signals', 'three'] },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    rollupOptions: { input: command === 'serve' ? { ...publicPages, ...devPages } : publicPages },
  },
}));
