import { DAY, MAX_TIME, MIN_TIME, PLANETS } from '../contracts.ts';
import type { Astronomy, Planet, Sight, Star } from '../contracts.ts';
import { angleDifference, separationDegrees } from '../chart/model.ts';
import { region } from '../register-map/geometry.ts';

export interface Entry {
  id: string;
  origin: string;
  world: Planet;
  utc: string;
  observer: string;
  note: string;
}
export interface Book {
  format: 'observers-atlas-notebook';
  version: 1;
  entries: Entry[];
}
export const emptyBook = (): Book => ({
  format: 'observers-atlas-notebook',
  version: 1,
  entries: [],
});
export const MAX_BYTES = 8 * 1024 * 1024,
  MAX_ENTRIES = 1000,
  MAX_NOTE = 4000,
  MAX_NAME = 120;
export class BookError extends Error {}
const key = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const worldSet = new Set<string>(PLANETS);
const text = (v: unknown, cap: number): v is string =>
  typeof v === 'string' &&
  v.length <= cap &&
  !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);
export function entry(input: unknown): Entry {
  if (!input || typeof input !== 'object') throw new BookError('An entry is missing.');
  const r = input as Partial<Entry>;
  const t = typeof r.utc === 'string' ? Date.parse(r.utc) : NaN;
  if (
    typeof r.id !== 'string' ||
    !key.test(r.id) ||
    typeof r.origin !== 'string' ||
    !key.test(r.origin) ||
    typeof r.world !== 'string' ||
    !worldSet.has(r.world) ||
    !Number.isFinite(t) ||
    t < MIN_TIME ||
    t > MAX_TIME ||
    new Date(t).toISOString() !== r.utc ||
    !text(r.note, MAX_NOTE) ||
    !text(r.observer, MAX_NAME)
  )
    throw new BookError('An entry has an invalid date, world, identifier or note.');
  return {
    id: r.id,
    origin: r.origin,
    world: r.world,
    utc: r.utc,
    observer: r.observer,
    note: r.note,
  };
}
export const identifier = () =>
  crypto.randomUUID?.() ??
  Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) =>
    n.toString(16).padStart(8, '0'),
  ).join('');
export function makeEntry(world: Planet, time: number, observer: string, note: string): Entry {
  const id = identifier();
  return entry({ id, origin: id, utc: new Date(time).toISOString(), world, observer, note });
}
export function encode(book: Book) {
  return JSON.stringify(book, null, 2) + '\n';
}
export function validate(data: unknown): Book {
  if (!data || typeof data !== 'object') throw new BookError('This file is not an atlas notebook.');
  const b = data as Partial<Book>;
  if (b.format !== 'observers-atlas-notebook' || b.version !== 1 || !Array.isArray(b.entries))
    throw new BookError('Choose a version 1 Observer’s Atlas notebook JSON file.');
  if (b.entries.length > MAX_ENTRIES) throw new BookError('This book exceeds 1,000 entries.');
  const seen = new Set<string>();
  const entries = b.entries.map((e) => {
    const clean = entry(e);
    if (seen.has(clean.id))
      throw new BookError('The file repeats an entry identifier. The book was left intact.');
    seen.add(clean.id);
    return clean;
  });
  const result = { ...emptyBook(), entries };
  if (new TextEncoder().encode(encode(result)).length > MAX_BYTES)
    throw new BookError('The notebook exceeds the 8 MiB portable file limit.');
  return result;
}
export function decode(source: string): Book {
  if (new TextEncoder().encode(source).length > MAX_BYTES)
    throw new BookError('Choose a notebook smaller than 8 MiB.');
  try {
    return validate(JSON.parse(source));
  } catch (e) {
    if (e instanceof BookError) throw e;
    throw new BookError('The file contains invalid JSON. The book was left intact.');
  }
}
export const same = (a: Entry, b: Entry) =>
  a.origin === b.origin &&
  a.world === b.world &&
  a.utc === b.utc &&
  a.observer === b.observer &&
  a.note === b.note;
export function merge(book: Book, addition: readonly Entry[]) {
  const entries = [...book.entries],
    ids: string[] = [];
  let inserted = 0;
  for (const incoming of addition) {
    const found = entries.find((e) => same(e, incoming));
    if (found) {
      ids.push(found.id);
      continue;
    }
    let id = incoming.id;
    while (entries.some((e) => e.id === id)) id = identifier();
    entries.push({ ...incoming, id });
    ids.push(id);
    inserted++;
  }
  return { book: validate({ ...book, entries }), ids, inserted };
}
export function revise(book: Book, base: Entry, observer: string, note: string) {
  const latest = book.entries.find((e) => e.id === base.id),
    proposed = entry({ ...base, observer, note });
  if (latest && same(latest, base)) {
    const entries = book.entries.map((e) => (e.id === base.id ? proposed : e));
    return { book: validate({ ...book, entries }), id: base.id, fork: false };
  }
  // A concurrent edit or deletion survives. Preserve the new writing on its own leaf.
  const fork = merge(book, [proposed]);
  return { book: fork.book, id: fork.ids[0], fork: true };
}
export function erase(book: Book, base: Entry) {
  const latest = book.entries.find((e) => e.id === base.id);
  if (!latest || !same(latest, base))
    throw new BookError(
      'This entry changed in another window. Reopen its current reading before removing it.',
    );
  return { ...book, entries: book.entries.filter((e) => e.id !== base.id) };
}

export const utcLabel = (iso: string) =>
  iso
    .replace('T', ' ')
    .replace(/\.000Z$/, ' UTC')
    .replace(/Z$/, ' UTC');
export function read(astro: Astronomy, e: Entry) {
  const time = Date.parse(e.utc),
    orbit = astro.orbit(e.world, time),
    sight = astro.sight(e.world, time);
  return { orbit, sight, region: sight ? region(sight.ra, sight.dec).name : null };
}
export function nearestStar(stars: readonly Star[], p: Pick<Sight, 'ra' | 'dec'>) {
  let result: Star | null = null,
    best = Infinity;
  for (const s of stars) {
    if (!s.name) continue;
    const angle = separationDegrees(p, s);
    if (angle < best) {
      best = angle;
      result = s;
    }
  }
  return result;
}
export function compare(astro: Astronomy, first: Entry, second: Entry) {
  if (first.world !== second.world || first.world === 'Earth' || first.utc === second.utc)
    return null;
  const [a, b] = first.utc < second.utc ? [first, second] : [second, first];
  const early = astro.sight(a.world, Date.parse(a.utc)),
    late = astro.sight(b.world, Date.parse(b.utc));
  if (!early || !late) return null;
  const star = nearestStar(astro.stars, early);
  return {
    a,
    b,
    early,
    late,
    days: (Date.parse(b.utc) - Date.parse(a.utc)) / DAY,
    longitude: angleDifference(late.lon, early.lon),
    angle: separationDegrees(early, late),
    star,
    nearA: star ? separationDegrees(early, star) : null,
    nearB: star ? separationDegrees(late, star) : null,
  };
}
export type Pair = NonNullable<ReturnType<typeof compare>>;
