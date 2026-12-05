// The first load (plan T14 Rev 5, backlog D6): the shell's modules reach the plug-ins only through
// the lazy registry, so no panel's, tool's or system's code is in the first chunk. A static import
// of an eager list here would put all of it back without any test of behaviour noticing.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const files = [
  ...readdirSync('src/app').map((f) => `src/app/${f}`),
  ...readdirSync('src/ui/shell').filter((f) => /\.tsx?$/.test(f)).map((f) => `src/ui/shell/${f}`),
];

/** The module specifiers a file imports statically (not `import(...)` and not `import type`). */
function staticImports(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  return [...text.matchAll(/^import\s+(?!type\s)[^'";]*?from\s+'([^']+)'/gm)].map((m) => m[1]!);
}

describe('the app shell imports', () => {
  it('no eager plug-in list and not the scan', () => {
    for (const file of files) {
      const bad = staticImports(file).filter((s) => /registry\/(panels|tools|systems|notes|scan)$/.test(s));
      expect(bad, file).toEqual([]);
    }
  });

  it('no panel, tool, the touch controls, the sound or the gas statically', () => {
    for (const file of files) {
      const bad = staticImports(file).filter((s) => /\/panel$|\/tool$|touch\/index$|audio\/(SoundView|controller)$|sph\/index$/.test(s));
      expect(bad, file).toEqual([]);
    }
  });
});
