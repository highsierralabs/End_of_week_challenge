// The laboratory: its stand-in level, the limits on what a visitor may hide, and "surprise me".
import type { Body, LevelDef, MaterialId, SiteDef, SiteId, Vec3 } from '../contracts';
import { bodyAt } from '../geometry';

export const LAB_MAX_SECRETS = 6;
export const LAB_MAX_DETECTORS = 4;

export const labId = (siteId: SiteId): string => `lab-${siteId}`;

export function labLevel(site: SiteDef): LevelDef {
  return {
    id: labId(site.id),
    order: 0,
    title: 'The lab',
    siteId: site.id,
    briefing: [
      'Hide a room or a dense block anywhere in this site, then see whether your telescopes can find it.',
      'Or press "Surprise me" and hunt for a room you have not seen.',
    ],
    goal: 'Hide something. Then try to find it.',
    hints: [],
    lesson: '',
    secrets: [],
    pads: [],
    maxDetectors: LAB_MAX_DETECTORS,
    sizes: ['small', 'standard', 'large'],
    parDetectorDays: 0,
    weather: false,
    barometer: { toggle: true, offByDefault: false },
    meter: 'live',
    answer: { kind: 'nothing' },
  };
}

/** The material a "dense block" is made of in each site. */
export const denseMaterial = (siteId: SiteId): MaterialId => (siteId === 'vault' ? 'lead' : 'ore');

/** The range of one half-size of a hidden body, m. */
export function halfSizeRange(site: SiteDef): { min: number; max: number } {
  const { min, max, voxelM } = site.analysis;
  const smallest = Math.min(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const lo = Math.max(0.25, voxelM / 2);
  return { min: lo, max: Math.max(lo * 4, smallest / 3) };
}

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

function clampPoint(site: SiteDef, p: Vec3): Vec3 {
  const { min, max } = site.analysis;
  return [clamp(p[0], min[0], max[0]), clamp(p[1], min[1], max[1]), clamp(p[2], min[2], max[2])];
}

/** Keep only what the lab editor can make: boxes and spheres of air or one dense material,
 *  inside the analysis box, within the size limits. Anything else is dropped. */
export function sanitizeSecrets(site: SiteDef, bodies: readonly Body[]): Body[] {
  const range = halfSizeRange(site);
  const out: Body[] = [];
  for (const body of bodies) {
    if (out.length >= LAB_MAX_SECRETS) break;
    const shape = body?.shape;
    if (!shape || (shape.kind !== 'box' && shape.kind !== 'ellipsoid')) continue;
    if (!Array.isArray(shape.center) || !shape.center.every(finite)) continue;
    const sizes = shape.kind === 'box' ? shape.size : shape.radii;
    if (!Array.isArray(sizes) || !sizes.every(finite)) continue;
    const material: MaterialId = body.material === 'air' ? 'air' : denseMaterial(site.id);
    const id = `secret-${out.length + 1}`;
    const center = clampPoint(site, shape.center);
    if (shape.kind === 'box') {
      const size = shape.size.map((s) => clamp(s, range.min * 2, range.max * 2)) as Vec3;
      out.push({ id, material, shape: { kind: 'box', center, size } });
    } else {
      const radii = shape.radii.map((r) => clamp(r, range.min, range.max)) as Vec3;
      out.push({ id, material, shape: { kind: 'ellipsoid', center, radii } });
    }
  }
  return out;
}

/**
 * True when every body is exactly what the lab editor makes, as it stands: a box or ball of air or of this
 * site's dense material, its middle inside the analysis box, its sizes inside the limits, at most six. Nothing
 * is clamped or repaired. `sanitizeSecrets` mends what a stranger's link says; a record this tab wrote itself
 * is either exactly right or refused, because a mended one would replay another experiment (a material that
 * is not one of ours turned into the dense one, a negative size into the smallest box).
 */
export function secretsAreExact(site: SiteDef, bodies: readonly Body[]): boolean {
  if (!Array.isArray(bodies) || bodies.length > LAB_MAX_SECRETS) return false;
  const range = halfSizeRange(site);
  const { min, max } = site.analysis;
  const dense = denseMaterial(site.id);
  const within = (n: number, lo: number, hi: number): boolean => finite(n) && n >= lo && n <= hi;
  for (const body of bodies) {
    const shape = body?.shape;
    if (!shape || (shape.kind !== 'box' && shape.kind !== 'ellipsoid')) return false;
    if (body.material !== 'air' && body.material !== dense) return false;
    const { center } = shape;
    if (!Array.isArray(center) || center.length !== 3 || !center.every((n, i) => within(n, min[i]!, max[i]!))) return false;
    const sizes = shape.kind === 'box' ? shape.size : shape.radii;
    const lo = shape.kind === 'box' ? range.min * 2 : range.min;
    const hi = shape.kind === 'box' ? range.max * 2 : range.max;
    if (!Array.isArray(sizes) || sizes.length !== 3 || !sizes.every((n) => within(n, lo, hi))) return false;
  }
  return true;
}

/** True when the point is in the site's solid material: later bodies override earlier ones. */
export function solidAt(site: SiteDef, p: Vec3): boolean {
  const body = bodyAt(p, site.known);
  return body !== null && body.material !== 'air';
}

/** A random room buried in solid material inside the analysis box. */
export function surpriseRoom(site: SiteDef, random: () => number): Body {
  const { min, max } = site.analysis;
  const range = halfSizeRange(site);
  const smallest = Math.min(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const big = clamp(smallest / 7, range.min, range.max);
  const little = clamp(smallest / 14, range.min, big);
  const pick = (lo: number, hi: number): number => lo + (hi - lo) * random();
  const round = (n: number): number => Math.round(n * 10) / 10;

  let half = little;
  let center: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  for (let attempt = 0; attempt < 400; attempt++) {
    // shrink as attempts run out, so thin structures still get a room
    const h = pick(little, big) * (attempt > 300 ? 0.5 : 1);
    const p: Vec3 = [pick(min[0] + h, max[0] - h), pick(min[1] + h, max[1] - h), pick(min[2] + h, max[2] - h)];
    const probes: Vec3[] = [p];
    for (let axis = 0; axis < 3; axis++) {
      for (const s of [-h, h]) {
        const q: Vec3 = [...p];
        q[axis] = q[axis]! + s;
        probes.push(q);
      }
    }
    if (probes.every((q) => solidAt(site, q))) {
      half = h;
      center = p;
      break;
    }
  }
  const c = center.map(round) as Vec3;
  const r = Math.max(range.min, round(half));
  const shape: Body['shape'] =
    random() < 0.5
      ? { kind: 'ellipsoid', center: c, radii: [r, r, r] }
      : { kind: 'box', center: c, size: [round(2 * r), round(1.6 * r), round(2 * r)] };
  return { id: 'secret-1', material: 'air', shape };
}
