// The app's lazy registry (Rev 2 of plan T00, backlog D6): panels and pointer tools that load on
// first use, and the ids of everything, from the manifest vite.config.ts writes at build time.
// The app shell imports this instead of `panels.ts`, `tools.ts`, `systems.ts` and `notes.ts`, so
// the first load carries none of their code.
//
// The one thing to know before changing anything: the glob patterns must stay literal strings
// and the same as in `scan.ts`, or the manifest's keys and the loaders' keys will not meet. The
// eager lists (`panels.ts` and the rest) stay for the tests and for modules that need them whole;
// a module that imports one carries that list's code with it.
import manifest from 'virtual:ergosphere-registry';
import { createLazyRegistry, type LazyRegistry } from './lazy-core';
import { type RegistryManifest } from './manifest';

export const registry: LazyRegistry = createLazyRegistry(manifest as RegistryManifest, {
  panels: import.meta.glob('../**/panel.tsx'),
  tools: import.meta.glob('../interact/*/tool.ts'),
});
