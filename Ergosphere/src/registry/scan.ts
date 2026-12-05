// Every panel, tool, worker system and note file, imported eagerly and keyed by file (Rev 2 of
// plan T00). Read in Node only: by vite.config.ts, which turns it into the manifest the app loads
// (`manifest.ts`), and by the tests, which check the lazy registry against it.
//
// The one thing to know before changing anything: the app must never import this file, or every
// plug-in's code is back in the first load. The patterns must stay literal strings and must be
// the same as those in `lazy.ts`, `panels.ts`, `tools.ts`, `systems.ts` and `notes.ts`, so the
// keys here are the keys of the lazy loaders.
import { type RegistryScan } from './manifest';

export const scan: RegistryScan = {
  panels: import.meta.glob('../**/panel.tsx', { eager: true }),
  tools: import.meta.glob('../interact/*/tool.ts', { eager: true }),
  systems: import.meta.glob('../sim/systems/*/system.ts', { eager: true }),
  notes: import.meta.glob(['../**/notes.ts', '!../registry/**', '!../contracts/**'], { eager: true }),
};
