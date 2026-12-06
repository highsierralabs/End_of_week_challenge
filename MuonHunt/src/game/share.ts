// Share links: `#lab=<base64url JSON>` restoring a lab's site, hidden bodies and telescopes.
// A link is text from a stranger: its size, numbers and counts are checked and a bad one is
// ignored as a whole.
import {
  DETECTORS, type Body, type DetectorSize, type Placement, type SiteDef, type SiteId, type Vec3,
} from '../contracts';
import { denseMaterial, LAB_MAX_DETECTORS, LAB_MAX_SECRETS, sanitizeSecrets } from './lab';
import { positionBounds } from './limits';

export const SHARE_PREFIX = '#lab=';
const MAX_LENGTH = 4000;
const SIZES: DetectorSize[] = ['small', 'standard', 'large'];
const IDS = ['A', 'B', 'C', 'D'];

export interface SharedLab {
  siteId: SiteId;
  secrets: Body[];
  weather: boolean;
  placements: Placement[];
}

/** [sphere 0 | box 1, room 0 | dense 1, x, y, z, a, b, c] (a, b, c: radii or full sizes) */
type PackedBody = number[];
/** [pad id or null, x, y, z, azimuth, tilt, size index] */
type PackedPlacement = [string | null, number, number, number, number, number, number];

const round = (n: number): number => Math.round(n * 100) / 100;

export function encodeShare(lab: SharedLab): string {
  const k: PackedBody[] = [];
  for (const body of lab.secrets) {
    const s = body.shape;
    if (s.kind !== 'box' && s.kind !== 'ellipsoid') continue;
    const sizes = s.kind === 'box' ? s.size : s.radii;
    k.push([s.kind === 'box' ? 1 : 0, body.material === 'air' ? 0 : 1, ...s.center.map(round), ...sizes.map(round)]);
  }
  const p: PackedPlacement[] = lab.placements.map((d) => [
    d.padId, round(d.position[0]), round(d.position[1]), round(d.position[2]),
    round(d.azimuthDeg), round(d.tiltDeg), SIZES.indexOf(d.size),
  ]);
  const json = JSON.stringify({ v: 1, s: lab.siteId, w: lab.weather ? 1 : 0, k, p });
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return SHARE_PREFIX + btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/** An azimuth as the rest of the game holds it: 0 up to (not including) 360. A link may say -1 or 360; the
 *  engine seeds a telescope's muons from its numbers, so the telescope has to be given the same ones
 *  every time it is put down, and a saved run (which accepts 0 to 360) has to hold what the engine had. */
export const canonicalAzimuth = (deg: number): number => ((deg % 360) + 360) % 360;

/**
 * The identity of a shared lab: a short fingerprint of the link it was opened from, so that the run saved
 * for it (src/game/resume.ts) belongs to that link and to no other lab, shared or not. Two FNV-1a passes
 * with different starting values (64 bits, as 16 hex digits); the same text always gives the same one.
 */
export function shareIdOf(hash: string): string {
  let a = 0x811c9dc5;
  let b = 0x9747b28c;
  for (let i = 0; i < hash.length; i++) {
    const c = hash.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x85ebca6b);
    b ^= b >>> 13;
  }
  const hex = (n: number): string => (n >>> 0).toString(16).padStart(8, '0');
  return hex(a) + hex(b);
}

export function decodeShare(hash: string, sites: Record<SiteId, SiteDef>): SharedLab | null {
  try {
    if (!hash.startsWith(SHARE_PREFIX) || hash.length > MAX_LENGTH) return null;
    const b64 = hash.slice(SHARE_PREFIX.length);
    if (!/^[A-Za-z0-9_-]+$/.test(b64)) return null;
    const binary = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const raw = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown> | null;
    if (!raw || raw.v !== 1 || typeof raw.s !== 'string' || !Object.hasOwn(sites, raw.s)) return null;
    const siteId = raw.s as SiteId;
    const site = sites[siteId];
    const { k, p } = raw;
    // the weather is 0 or 1 as written; anything else (a huge number, text) is not our link
    if (raw.w !== 0 && raw.w !== 1) return null;
    if (!Array.isArray(k) || !Array.isArray(p) || k.length > LAB_MAX_SECRETS || p.length > LAB_MAX_DETECTORS) return null;

    const bodies: Body[] = [];
    for (const row of k as unknown[]) {
      if (!Array.isArray(row) || row.length !== 8 || !row.every(finite)) return null;
      const [kind, dense, x, y, z, a, b, c] = row as number[];
      if ((kind !== 0 && kind !== 1) || (dense !== 0 && dense !== 1)) return null;
      if (!(a! > 0 && b! > 0 && c! > 0)) return null;
      const center: Vec3 = [x!, y!, z!];
      bodies.push({
        id: 'shared',
        material: dense ? denseMaterial(siteId) : 'air',
        shape: kind === 1
          ? { kind: 'box', center, size: [a!, b!, c!] }
          : { kind: 'ellipsoid', center, radii: [a!, b!, c!] },
      });
    }

    // where a telescope may stand: around the analysis box and the pads, with the lab's own margin
    const bounds = positionBounds(site);
    const padsUsed = new Set<string>();
    const placements: Placement[] = [];
    for (const row of p as unknown[]) {
      if (!Array.isArray(row) || row.length !== 7) return null;
      const [padId, x, y, z, azimuth, tilt, size] = row as unknown[];
      if (!finite(x) || !finite(y) || !finite(z) || !finite(azimuth) || !finite(tilt) || !finite(size)) return null;
      if (Math.abs(azimuth) > 360 || tilt < 0 || tilt > 90) return null;
      const sizeName = SIZES[size];
      if (!sizeName || !DETECTORS[sizeName]) return null;
      const pad = typeof padId === 'string' ? site.pads.find((q) => q.id === padId) : undefined;
      if (padId !== null && !pad) return null;
      // a pad holds one telescope
      if (pad && padsUsed.has(pad.id)) return null;
      if (pad) padsUsed.add(pad.id);
      // a telescope on a pad stands on the pad; only a free one has a position to trust, and it
      // stands above ground and inside the lab's bounds
      if (!pad) {
        if (y < 0) return null;
        const inside = [x, y, z].every((n, i) => n >= bounds.min[i]! - 1e-6 && n <= bounds.max[i]! + 1e-6);
        if (!inside) return null;
      }
      placements.push({
        id: IDS[placements.length]!,
        padId: pad ? pad.id : null,
        position: pad ? [...pad.position] : [x, y, z],
        azimuthDeg: canonicalAzimuth(azimuth),
        tiltDeg: tilt,
        size: sizeName,
      });
    }
    return { siteId, secrets: sanitizeSecrets(site, bodies), weather: raw.w === 1, placements };
  } catch {
    return null;
  }
}
