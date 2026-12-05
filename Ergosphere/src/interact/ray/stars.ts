// Which catalogue star a ray from the sky came from, for the "Trace a ray" tool's read-out (plan
// T20 Rev 5): the nearest star of the bright-star file, and the nearest star that has a name.
//
// The one thing to know before changing anything: the tool reads the same star file the sky is
// drawn from (plan T05: `stars.bin`, parsed by T05's `parseStars`, named by T05's
// `STAR_NAMES`), fetched again on the tool's first use (the browser has it cached by then). It
// does not reach into the sky's own copy: a tool is handed only `AppServices`. Without the file
// (a test in Node, a failed fetch) the read-out simply leaves stars out.
import { parseStars, type StarCatalog } from '../../render/sky/catalog';
import { STAR_NAMES } from '../../render/sky/names';

/** Where the sky's star file is, relative to the page (T05's `STARS_URL`, which sits in a module that also loads the GPU code). */
const STARS_URL = './data/stars.bin';

/** A star the ray points near. */
export interface NearStar {
  readonly hip: number;
  /** Traditional name, or null for a star `STAR_NAMES` does not name. */
  readonly name: string | null;
  readonly vmag: number;
  /** Angle from the ray's direction, radians. */
  readonly separation: number;
}

export interface StarIndex {
  readonly catalog: StarCatalog;
  /** Unit vectors, equatorial frame, three per star. */
  readonly dirs: Float64Array;
  /** Index into the catalogue of each named star, or -1 when its number is not in the file. */
  readonly named: readonly { readonly index: number; readonly name: string; readonly hip: number }[];
}

export function buildStarIndex(catalog: StarCatalog): StarIndex {
  const dirs = new Float64Array(catalog.count * 3);
  for (let i = 0; i < catalog.count; i++) {
    const ra = catalog.ra[i]!;
    const dec = catalog.dec[i]!;
    dirs[i * 3] = Math.cos(dec) * Math.cos(ra);
    dirs[i * 3 + 1] = Math.cos(dec) * Math.sin(ra);
    dirs[i * 3 + 2] = Math.sin(dec);
  }
  const named = STAR_NAMES.map((s) => ({ index: catalog.id.indexOf(s.hip), name: s.name, hip: s.hip })).filter((s) => s.index >= 0);
  return { catalog, dirs, named };
}

const sep = (index: StarIndex, i: number, x: number, y: number, z: number): number => {
  const d = index.dirs;
  const cx = d[i * 3 + 1]! * z - d[i * 3 + 2]! * y;
  const cy = d[i * 3 + 2]! * x - d[i * 3]! * z;
  const cz = d[i * 3]! * y - d[i * 3 + 1]! * x;
  return Math.atan2(Math.hypot(cx, cy, cz), d[i * 3]! * x + d[i * 3 + 1]! * y + d[i * 3 + 2]! * z);
};

/** The nearest catalogue star and the nearest named star to the direction (ra, dec), radians. */
export function nearestStars(index: StarIndex, ra: number, dec: number): { readonly any: NearStar | null; readonly named: NearStar | null } {
  const x = Math.cos(dec) * Math.cos(ra);
  const y = Math.cos(dec) * Math.sin(ra);
  const z = Math.sin(dec);
  let best = -1;
  let bestSep = Infinity;
  for (let i = 0; i < index.catalog.count; i++) {
    const s = sep(index, i, x, y, z);
    if (s < bestSep) {
      bestSep = s;
      best = i;
    }
  }
  let named: NearStar | null = null;
  for (const n of index.named) {
    const s = sep(index, n.index, x, y, z);
    if (!named || s < named.separation) named = { hip: n.hip, name: n.name, vmag: index.catalog.vmag[n.index]!, separation: s };
  }
  const hip = best >= 0 ? index.catalog.id[best]! : 0;
  const name = STAR_NAMES.find((s) => s.hip === hip)?.name ?? null;
  return { any: best >= 0 ? { hip, name, vmag: index.catalog.vmag[best]!, separation: bestSep } : null, named };
}

let loading: Promise<StarIndex | null> | null = null;

/** The star index, fetched once; null where there is no page or the file cannot be had. */
export function loadStarIndex(): Promise<StarIndex | null> {
  if (loading) return loading;
  if (typeof fetch === 'undefined' || typeof document === 'undefined') return Promise.resolve(null);
  loading = fetch(STARS_URL)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
    .then((buf) => buildStarIndex(parseStars(buf)))
    .catch(() => null);
  return loading;
}
