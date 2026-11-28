import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { host: '127.0.0.1', port: 5210, strictPort: true },
  preview: { host: '127.0.0.1', port: 5211, strictPort: true },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    rollupOptions: { input: { main: 'index.html', validation: 'validation.html' } },
  },
});
