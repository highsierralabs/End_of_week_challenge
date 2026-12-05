import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, runnerImport, type Plugin } from 'vite';
import { manifestOf, type RegistryScan } from './src/registry/manifest';

// Every dev/*.html page is served by the dev server; only index.html is built for release, so a
// dev page can never reach the published site. The site is served from a subfolder
// (.../ergosphere/), so the base is relative.
const devDir = new URL('./dev', import.meta.url);
const devPages = Object.fromEntries(
  (existsSync(devDir) ? readdirSync(devDir) : [])
    .filter((f) => f.endsWith('.html'))
    .map((f) => [`dev-${f.replace(/\.html$/, '')}`, `dev/${f}`]),
);

const MANIFEST_ID = 'virtual:ergosphere-registry';
const MANIFEST_RESOLVED = '\0' + MANIFEST_ID;
/** The plug-in files the manifest describes (src/registry/scan.ts has the exact patterns). */
const PLUGIN_FILE = /[\\/](panel\.tsx|tool\.ts|system\.ts|notes\.ts)$/;

/**
 * The registry's manifest (plan T00 Rev 2, backlog D6): src/registry/scan.ts is imported in Node
 * through Vite's module runner, every plug-in file eagerly, and `manifestOf` of it is served as
 * `virtual:ergosphere-registry`. The app then knows every panel's, tool's, system's and note's
 * id before their code loads (src/registry/lazy.ts). Stylesheets are stubbed: Node cannot read
 * them and the manifest does not need them. A plug-in file must therefore load in Node, as the
 * registry's tests already require. The dev server builds it again when a plug-in file changes.
 */
function registryManifest(): Plugin {
  let made: Promise<string> | null = null;
  const make = async (): Promise<string> => {
    const noCss: Plugin = {
      name: 'ergosphere-manifest-no-css',
      enforce: 'pre',
      resolveId: (id) => (/\.css($|\?)/.test(id) ? '\0ergosphere-no-css' : null),
      load: (id) => (id === '\0ergosphere-no-css' ? 'export default "";' : null),
    };
    const { module } = await runnerImport<{ scan: RegistryScan }>(fileURLToPath(new URL('./src/registry/scan.ts', import.meta.url)), {
      configFile: false,
      root: fileURLToPath(new URL('.', import.meta.url)),
      logLevel: 'error',
      plugins: [noCss],
    });
    return `export default ${JSON.stringify(manifestOf(module.scan))};\n`;
  };
  return {
    name: 'ergosphere-registry-manifest',
    resolveId: (id) => (id === MANIFEST_ID ? MANIFEST_RESOLVED : null),
    load(id) {
      if (id !== MANIFEST_RESOLVED) return null;
      made ??= make();
      return made;
    },
    configureServer(server) {
      const changed = (file: string): void => {
        if (!PLUGIN_FILE.test(file)) return;
        made = null;
        const mod = server.environments.client.moduleGraph.getModuleById(MANIFEST_RESOLVED);
        if (mod) {
          server.environments.client.moduleGraph.invalidateModule(mod);
          server.ws.send({ type: 'full-reload' });
        }
      };
      server.watcher.on('add', changed);
      server.watcher.on('change', changed);
      server.watcher.on('unlink', changed);
    },
  };
}

export default defineConfig(({ command }) => ({
  base: './',
  plugins: [registryManifest()],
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
