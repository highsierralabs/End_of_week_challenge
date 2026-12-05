// What the "Trace a ray" tool says about a traced ray, in a visitor's words (plan T20 Rev 5).
// Pure: it is handed the trace, a formatter for lengths and the star index, and returns lines.
//
// The one thing to know before changing anything: every number here is about the ray as T02's
// reference tracer followed it, and the words must say so where it is approximate ("about"):
// the star near a sky direction is the nearest in the bright-star file, not a star the ray hit;
// the temperature is the disk model's (plan T03), not a measurement; b and Q belong to the
// nearest hole and are constants of the motion only round a single hole.
import { type RayTrace } from './trace';
import { type StarIndex, nearestStars } from './stars';

/** Angle within which a sky direction is said to be "at" a star rather than near one: half a degree. */
export const AT_STAR_RAD = (0.5 * Math.PI) / 180;
/** A named star further than this from the direction is not mentioned: fifteen degrees. */
export const NAMED_STAR_RAD = (15 * Math.PI) / 180;

export interface ReadoutContext {
  /** A length in sim units as the visitor's units show it (`AppServices.format`). */
  readonly length: (simLength: number) => string;
  /** A body's or hole's name by id; the id when it is not known. */
  readonly nameOf: (id: string) => string;
  readonly stars: StarIndex | null;
}

const DEG = 180 / Math.PI;

export function degreesText(rad: number): string {
  const d = Math.abs(rad) * DEG;
  return `${d < 10 ? d.toFixed(1) : Math.round(d).toLocaleString('en-US')}°`;
}

/** Right ascension as hours, minutes and seconds. */
export function raText(ra: number): string {
  let s = Math.round(((((ra % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) * 12 * 3600) / Math.PI);
  s %= 24 * 3600;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}h ${String(m).padStart(2, '0')}m ${String(s % 60).padStart(2, '0')}s`;
}

/** Declination as signed degrees and minutes of arc. */
export function decText(dec: number): string {
  const total = Math.round(Math.abs(dec) * DEG * 60);
  return `${dec < 0 ? '−' : '+'}${Math.floor(total / 60)}° ${String(total % 60).padStart(2, '0')}′`;
}

function kelvinText(k: number): string {
  if (!(k > 0)) return '0 K';
  const digits = Math.pow(10, Math.max(0, Math.floor(Math.log10(k)) - 2));
  return `${(Math.round(k / digits) * digits).toLocaleString('en-US')} K`;
}

const fix = (x: number, d = 2): string => (Number.isFinite(x) ? (Math.abs(x) >= 1000 ? x.toExponential(2) : x.toFixed(d)) : 'unbounded');

/** One sentence: where the light came from. */
export function sourceLine(t: RayTrace, ctx: ReadoutContext): string {
  switch (t.source) {
    case 'sky': {
      if (!t.sky) return 'From the sky.';
      let star = '';
      if (ctx.stars) {
        const near = nearestStars(ctx.stars, t.sky.ra, t.sky.dec);
        if (near.any && near.any.separation < AT_STAR_RAD) star = `, at ${near.any.name ?? `HIP ${near.any.hip}`} (magnitude ${near.any.vmag.toFixed(1)}, ${degreesText(near.any.separation)} away)`;
        else if (near.named && near.named.separation < NAMED_STAR_RAD) star = `, about ${degreesText(near.named.separation)} from ${near.named.name}`;
      }
      return `From the sky at RA ${raText(t.sky.ra)}, Dec ${decText(t.sky.dec)}${star}.`;
    }
    case 'disk': {
      const d = t.disk!;
      return `From ${ctx.nameOf(d.holeId)}'s disk at r = ${fix(d.rM)} M (${ctx.length(d.r)}): gas at about ${kelvinText(d.kelvin)}, shifted by g = ${d.g.toFixed(3)}, so seen at about ${kelvinText(d.seenKelvin)}.`;
    }
    case 'horizon':
      return `From ${t.holeId ? ctx.nameOf(t.holeId) : 'the hole'}'s horizon: no light comes from there. This pixel is in the shadow.`;
    case 'body':
      return `From ${t.body ? t.body.name : 'a body'}${t.body ? ` (${t.body.kind})` : ''}.`;
    default:
      return 'Not decided: the ray wound round so long that the tracer stopped first.';
  }
}

/** The read-out of one ray, lead line first. */
export function rayLines(label: number, t: RayTrace, ctx: ReadoutContext): string[] {
  const lines = [`Ray ${label}. ${sourceLine(t, ctx)}`];
  if (t.nearId) {
    const name = ctx.nameOf(t.nearId);
    const turns = t.orbits;
    const order = t.order === null ? '' : `; image order n = ${t.order} (half-orbits)`;
    lines.push(`Went ${turns < 0.05 ? 'hardly' : `about ${turns.toFixed(turns < 10 ? 2 : 1)} times`} round ${name}${order}.`);
    lines.push(`Closest approach: r = ${fix(t.closestM, 3)} M (${ctx.length(t.closest)}).`);
    lines.push(`Impact parameter b = ${fix(t.bM, 3)} M; Carter constant Q = ${fix(t.qM2, 3)} M².`);
  }
  lines.push(`Bent by about ${degreesText(t.bending)} on its way.`);
  return lines;
}

/** True when the ray wound round the photon ring: the moment to point at the sub-rings note. */
export function isSubring(t: RayTrace): boolean {
  return t.source !== 'horizon' && t.source !== 'unresolved' && (t.order ?? 0) >= 1;
}

/** True for a ray from the shadow that circled the hole before it fell in: it lies just inside the photon ring. */
export function circledIn(t: RayTrace): boolean {
  return t.source === 'horizon' && t.orbits >= 0.75;
}

/** The one line the app's caption reads out after a trace. */
export function rayCaption(label: number, t: RayTrace, ctx: ReadoutContext): string {
  const turns = t.nearId && t.orbits >= 0.05 ? ` It went about ${t.orbits.toFixed(2)} times round ${ctx.nameOf(t.nearId)}.` : '';
  return `Ray ${label}: ${sourceLine(t, ctx)}${turns}`;
}
