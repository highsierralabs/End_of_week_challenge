// Walks the data tables and lists every measured value in them, with the path to it. The tests
// use it to check that each value names a real source; the catalogue can use it to tell a
// visitor how many values are still unverified.
//
// The one thing to know before changing anything: a value is recognised by its shape (a
// number `value`, a `unit`, a `source` and a `status`), so a new table is covered the moment it
// is added to `DATA_TABLES`, with no list of fields to keep in step.

import { KNOWN_HOLES } from './blackholes';
import { PLANETARY_SYSTEMS } from './exoplanets';
import { MOONS } from './moons';
import { PLANETS, PLANET_TYPES } from './solarsystem';
import { S_STARS } from './sstars';
import { STAR_TYPES } from './stars';
import { type Measured, type PlanetMeasured } from './types';

export interface MeasuredAt {
  /** Where the value sits, such as "KNOWN_HOLES[cygnus-x-1].companion.mass". */
  readonly path: string;
  readonly measured: Measured | PlanetMeasured;
}

function isMeasured(x: object): x is Measured | PlanetMeasured {
  const r = x as Record<string, unknown>;
  return typeof r.value === 'number' && typeof r.unit === 'string' && typeof r.source === 'string' && typeof r.status === 'string';
}

function walk(x: unknown, path: string, out: MeasuredAt[]): void {
  if (x === null || typeof x !== 'object') return;
  if (isMeasured(x)) {
    out.push({ path, measured: x });
    return;
  }
  if (Array.isArray(x)) {
    x.forEach((item: unknown, i) => {
      const id = item !== null && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string' ? (item as { id: string }).id : String(i);
      walk(item, `${path}[${id}]`, out);
    });
    return;
  }
  for (const [key, child] of Object.entries(x)) walk(child, `${path}.${key}`, out);
}

/** The tables of this folder that hold measured values, by their exported names. */
export const DATA_TABLES = { KNOWN_HOLES, S_STARS, PLANETS, PLANET_TYPES, STAR_TYPES, MOONS, PLANETARY_SYSTEMS } as const;

/** Every measured value in every table. */
export function everyMeasured(): MeasuredAt[] {
  const out: MeasuredAt[] = [];
  for (const [name, table] of Object.entries(DATA_TABLES)) walk(table, name, out);
  return out;
}

/** The values still marked unverified. None may remain at release (plan T09). */
export function unverifiedValues(): MeasuredAt[] {
  return everyMeasured().filter((m) => m.measured.status === 'unverified');
}
