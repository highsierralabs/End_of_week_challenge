import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { zip } from '../offline/plugin.mjs';
const root = new URL('../../', import.meta.url);
export const archiveName = 'tables/observer-atlas-reference-tables.zip';
// Both the archive names and their input paths are closed lists.
export const sources = {
  'stars/hyg-atlas.json': 'src/sky/stars-data.json',
  'stars/SOURCE.md': 'references/sky/README.md',
  'stars/build-stars.py': 'references/sky/build-stars.py',
  'stars/CC-BY-SA-4.0.txt': 'public/credits/hyg-license.txt',
  'positions/horizons.json': 'tests/sky/horizons.json',
  'positions/build-horizons.py': 'references/sky/build-horizons.py',
  'positions/README.md': 'references/almanac/README.md',
  'regions/iau-boundaries.json': 'src/register-map/boundaries.json',
  'regions/horizons.json': 'references/register/horizons.json',
  'regions/README.md': 'references/register/README.md',
  'retrogradations/horizons.json': 'tests/returns/horizons.json',
  'retrogradations/README.md': 'references/returns/README.md',
  'saturn/horizons.json': 'tests/saturn/horizons.json',
  'saturn/README.md': 'references/saturn/README.md',
  'transits/ephemerides.json': 'src/transit/horizons.json',
  'transits/SOURCE.md': 'references/transit/SOURCES.md',
  'licences/atlas-notices.txt': 'public/credits/notices.txt',
};
export async function tableArchive() {
  const files = await Promise.all(
    Object.entries(sources).map(async ([key, path]) => [
      'tables/' + key,
      await readFile(new URL(path, root)),
    ]),
  );
  const manifest = Object.entries(sources).map(([name, source], i) => ({
    file: name,
    source,
    bytes: files[i][1].length,
    sha256: createHash('sha256').update(files[i][1]).digest('hex'),
  }));
  files.push(
    ['tables/FILES.json', Buffer.from(JSON.stringify(manifest, null, 2) + '\n')],
    ['tables/START-HERE.txt', await readFile(new URL('./reader.txt', import.meta.url))],
  );
  return zip(files);
}
export function referenceTables() {
  return {
    name: 'atlas-reference-tables',
    apply: 'build',
    async generateBundle() {
      this.emitFile({ type: 'asset', fileName: archiveName, source: await tableArchive() });
    },
  };
}
