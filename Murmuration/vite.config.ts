import { defineConfig } from 'vite';

// The site is served from a subfolder (.../murmuration/), so the base is relative.
export default defineConfig({
  base: './',
  server: { host: '127.0.0.1', port: 5330, strictPort: true },
  preview: { host: '127.0.0.1', port: 5331, strictPort: true },
  build: { target: 'es2022' },
});
