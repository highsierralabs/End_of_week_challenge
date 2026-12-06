// A challenge: a site, up to three hidden bodies (the first is the one to find) and a short title,
// packed into a link. No server and no account: everything is in the address.
//
//   #challenge=<base64url of JSON>      {"v":1,"s":"pyramid","t":"My room","k":[[1,0,4,18,-3,3,2.5,3], ...]}
//
//   v  version (1)      s  site id          t  title, at most 40 characters (left out when empty)
//   k  bodies: [shape, kind, x, y, z, a, b, c]
//        shape 0 ball (a, b, c are radii), 1 box (a, b, c are full sizes: east, up, south)
//        kind  0 room (air), 1 dense block (the site's dense material)
//
// A link is text from a stranger. It is checked as the share link is (src/game/share.ts): a wrong
// size, version, site, count, shape or number rejects it whole; what can be repaired is repaired
// (bodies are clamped into the site's analysis box and size limits, the title is cleaned). Nothing
// here reads or writes the page, and nothing is random: pure, so it runs in tests and in a worker.
import type { Body, SiteDef, SiteId, Vec3 } from '../contracts';
import { effectivePart } from '../game/effective';
import { denseMaterial, sanitizeSecrets } from '../game/lab';

export const CHALLENGE_HASH = '#challenge=';
export const CHALLENGE_VERSION = 1;
export const MAX_CHALLENGE_BODIES = 3;
export const MAX_TITLE = 40;
/** the longest address the game will read: far above a three-body link (about 600 characters) */
export const MAX_HASH_LENGTH = 2000;
const MAX_BYTES = 1500;

export interface Challenge {
  siteId: SiteId;
  /** cleaned, at most 40 characters, possibly empty */
  title: string;
  /** one to three bodies, clamped into the site; the first is the one to find */
  bodies: Body[];
}

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Letters, digits, spaces and a little punctuation, one space at a time, at most 40 characters.
 *  Everything else (control characters, markup, symbols) is dropped, so a title is only ever words. */
export function cleanTitle(text: unknown): string {
  if (typeof text !== 'string') return '';
  const kept = text
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N} .,!?'’:;()-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // by characters, not UTF-16 units, so a title is never cut in the middle of a letter
  return [...kept].slice(0, MAX_TITLE).join('').trim();
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** the bytes behind a base64url string, or null when it is not one */
function fromBase64Url(data: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(data) || data.length % 4 === 1) return null;
  try {
    const binary = atob(data.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

type Row = [number, number, number, number, number, number, number, number];

function rowOf(body: Body): Row | null {
  const s = body.shape;
  if (s.kind !== 'box' && s.kind !== 'ellipsoid') return null;
  const sizes = s.kind === 'box' ? s.size : s.radii;
  return [
    s.kind === 'box' ? 1 : 0, body.material === 'air' ? 0 : 1,
    round2(s.center[0]), round2(s.center[1]), round2(s.center[2]),
    round2(sizes[0]), round2(sizes[1]), round2(sizes[2]),
  ];
}

/** Is some of the first body still there after the later ones are laid over it? A later body
 *  overrides an earlier one, so a target buried under a decoy cannot be found by anyone. */
const targetShows = (bodies: Body[]): boolean => effectivePart(bodies[0]!, bodies.slice(1)).present;

/** The ids the bodies of a challenge carry, so nothing outside needs to guess which is which. */
export const TARGET_ID = 'challenge-target';
export const decoyId = (n: number): string => `challenge-decoy-${n}`;

function named(bodies: Body[]): Body[] {
  return bodies.map((b, i) => ({ ...b, id: i === 0 ? TARGET_ID : decoyId(i) }));
}

/** Round, so what is built from a link is what the link says, whoever builds it. */
function rounded(bodies: Body[]): Body[] {
  return bodies.map((b) => {
    const s = b.shape;
    if (s.kind === 'box') {
      return { ...b, shape: { kind: 'box', center: s.center.map(round2) as Vec3, size: s.size.map(round2) as Vec3 } };
    }
    if (s.kind === 'ellipsoid') {
      return { ...b, shape: { kind: 'ellipsoid', center: s.center.map(round2) as Vec3, radii: s.radii.map(round2) as Vec3 } };
    }
    return b;
  });
}

/**
 * A challenge made from what the lab holds: the first three hidden things (more are dropped), clamped
 * into the site, with a cleaned title. Null when there is nothing to hide or the site is unknown.
 */
export function buildChallenge(
  sites: Record<SiteId, SiteDef>,
  input: { siteId: SiteId; title?: string; secrets: readonly Body[] },
): { challenge: Challenge; dropped: number } | null {
  if (!Object.hasOwn(sites, input.siteId)) return null;
  const site = sites[input.siteId];
  const usable = sanitizeSecrets(site, input.secrets.slice(0, MAX_CHALLENGE_BODIES));
  if (usable.length === 0) return null;
  const bodies = named(rounded(usable));
  if (!targetShows(bodies)) return null;
  return {
    challenge: { siteId: input.siteId, title: cleanTitle(input.title ?? ''), bodies },
    dropped: Math.max(0, input.secrets.length - usable.length),
  };
}

/** The link's data (what follows `#challenge=`), or null when the challenge cannot be written. */
export function encodeChallengeData(challenge: Challenge): string | null {
  const k: Row[] = [];
  for (const body of challenge.bodies) {
    const row = rowOf(body);
    if (!row) return null;
    k.push(row);
  }
  if (k.length === 0 || k.length > MAX_CHALLENGE_BODIES) return null;
  const title = cleanTitle(challenge.title);
  const data = toBase64Url(JSON.stringify({ v: CHALLENGE_VERSION, s: challenge.siteId, ...(title ? { t: title } : {}), k }));
  return CHALLENGE_HASH.length + data.length <= MAX_HASH_LENGTH ? data : null;
}

export const encodeChallenge = (challenge: Challenge): string | null => {
  const data = encodeChallengeData(challenge);
  return data === null ? null : CHALLENGE_HASH + data;
};

/** The challenge a link holds, or null when it is not one worth trusting. */
export function decodeChallenge(hash: string, sites: Record<SiteId, SiteDef>): Challenge | null {
  try {
    if (typeof hash !== 'string' || !hash.startsWith(CHALLENGE_HASH) || hash.length > MAX_HASH_LENGTH) return null;
    const bytes = fromBase64Url(hash.slice(CHALLENGE_HASH.length));
    if (!bytes || bytes.length === 0 || bytes.length > MAX_BYTES) return null;
    // invalid UTF-8 is an error here, not a replacement character
    const raw: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const o = raw as Record<string, unknown>;
    if (o.v !== CHALLENGE_VERSION) return null;
    const siteId = o.s;
    if (typeof siteId !== 'string' || !Object.hasOwn(sites, siteId)) return null;
    const site = sites[siteId as SiteId];
    const rows = o.k;
    if (!Array.isArray(rows) || rows.length < 1 || rows.length > MAX_CHALLENGE_BODIES) return null;

    const bodies: Body[] = [];
    for (const row of rows as unknown[]) {
      if (!Array.isArray(row) || row.length !== 8 || !row.every(finite)) return null;
      const [shape, kind, x, y, z, a, b, c] = row as number[];
      if ((shape !== 0 && shape !== 1) || (kind !== 0 && kind !== 1)) return null;
      if (!(a! > 0 && b! > 0 && c! > 0)) return null;
      const center: Vec3 = [x!, y!, z!];
      bodies.push({
        id: 'challenge',
        material: kind === 1 ? denseMaterial(site.id) : 'air',
        shape: shape === 1
          ? { kind: 'box', center, size: [a!, b!, c!] }
          : { kind: 'ellipsoid', center, radii: [a!, b!, c!] },
      });
    }
    // clamped into the site (its box, its size limits); a body the site cannot hold rejects the link
    const kept = sanitizeSecrets(site, bodies);
    if (kept.length !== bodies.length) return null;
    const placed = named(rounded(kept));
    // a target under a later body is not in the world: no one could solve it
    if (!targetShows(placed)) return null;
    return { siteId: siteId as SiteId, title: cleanTitle(o.t), bodies: placed };
  } catch {
    return null;
  }
}
