// Share links: a scene packed into short keys, deflated and written as base64url text after
// "#s=" in the page address. Nothing is sent to a server; the fragment never leaves the browser.
//
// The one thing to know before changing anything: a link is hostile input. Everything read from
// one is size-capped, unpacked without trusting a single type, and then goes through
// `validateScene`, which is the only judge of what a scene is. The packed format below is also
// a promise to every link already shared: add a key, never change the meaning of one, and add
// view switches only at the end of `SWITCHES`.
import { BODY_KINDS, DEFAULT_OBSERVER, DEFAULT_VIEW, validateScene, type Body, type BodyKind, type Scene, type ViewSettings } from '../contracts/scene';
import { type SceneRead, type ShareTime } from './types';

/** Above this many characters a link is likely to be cut short by a chat or mail program: offer the file instead. */
export const LINK_WARN_CHARS = 8000;
/** Longer encoded text than this is not read at all. */
export const LINK_MAX_CHARS = 200_000;
/** Inflated text longer than this is not read: a small link must not unpack into a huge one. */
export const INFLATED_MAX_BYTES = 2_000_000;

const FORMAT = 'deflate-raw';

type Rec = Record<string, unknown>;
const isRec = (x: unknown): x is Rec => typeof x === 'object' && x !== null && !Array.isArray(x);

/** One letter per kind of body. Letters, not positions in `BODY_KINDS`, so reordering that list cannot break a link. */
const KIND_CODE: Readonly<Record<BodyKind, string>> = { blackhole: 'h', star: 's', planet: 'p', probe: 'r', cloud: 'c' };
const CODE_KIND = new Map<unknown, BodyKind>(BODY_KINDS.map((k) => [KIND_CODE[k], k]));

/** The on-off view settings, one bit each, lowest bit first. Append only. */
const SWITCHES = [
  ['overlays', 'horizon'], ['overlays', 'ergosphere'], ['overlays', 'photonOrbit'], ['overlays', 'isco'], ['overlays', 'tidalRadius'],
  ['overlays', 'orbitPaths'], ['overlays', 'trails'], ['overlays', 'labels'], ['overlays', 'grid'], ['overlays', 'spinAxis'],
  ['top', 'trueColour'], ['top', 'diskTexture'], ['top', 'bloom'], ['waves', 'grid'], ['waves', 'slice'],
] as const;

/** The names of the switches the link format carries, for the test that no switch of the contract is left out. */
export const SHARED_SWITCHES: readonly string[] = SWITCHES.map(([group, key]) => `${group}.${key}`);

function switchOf(view: ViewSettings, index: number): boolean {
  const [group, key] = SWITCHES[index]!;
  const from: Readonly<Record<string, unknown>> = group === 'top' ? { ...view } : { ...view[group] };
  return from[key] === true;
}

function maskOf(view: ViewSettings): number {
  let mask = 0;
  for (let i = 0; i < SWITCHES.length; i++) if (switchOf(view, i)) mask |= 1 << i;
  return mask;
}

const isZero3 = (v: readonly number[]): boolean => v[0] === 0 && v[1] === 0 && v[2] === 0;

function packBody(body: Body): Rec {
  const out: Rec = { k: KIND_CODE[body.kind], i: body.id, n: body.name, m: body.mass, p: body.pos };
  if (!isZero3(body.vel)) out.u = body.vel;
  if (body.color !== undefined) out.l = body.color;
  if (body.kind === 'blackhole') {
    if (!isZero3(body.chi)) out.x = body.chi;
    if (body.disk) out.d = [body.disk.mdot, body.disk.outer, body.disk.displayKelvin];
  } else if (body.kind === 'star') {
    out.r = body.radius;
    out.e = body.teff;
    if (body.polytrope !== 3) out.y = body.polytrope;
    if (body.type !== undefined) out.s = body.type;
  } else if (body.kind === 'planet') {
    out.r = body.radius;
  } else if (body.kind === 'probe') {
    if (body.tau !== 0) out.a = body.tau;
    if (body.piloted) out.g = 1;
  } else {
    out.r = body.radius;
    out.e = body.temperature;
  }
  return out;
}

function packView(view: ViewSettings): Rec | null {
  const out: Rec = {};
  const mask = maskOf(view);
  if (mask !== maskOf(DEFAULT_VIEW)) out.f = mask;
  if (view.waves.gridStyle !== DEFAULT_VIEW.waves.gridStyle) out.g = view.waves.gridStyle;
  if (view.waves.sliceScalar !== DEFAULT_VIEW.waves.sliceScalar) out.q = view.waves.sliceScalar;
  if (view.exposureTrim !== DEFAULT_VIEW.exposureTrim) out.x = view.exposureTrim;
  if (view.waves.exaggeration !== null) out.a = view.waves.exaggeration;
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * A scene as the short-keyed value a link carries. Anything equal to its default is left out.
 * 	ime (Rev 9) is the time bar's warp and pause, which are not part of a scene (the contract is
 * frozen): they ride in the link's own key z, beside the scene's keys, and only a link reads them.
 */
export function packScene(scene: Scene, time?: ShareTime): unknown {
  const out: Rec = { v: 1, n: scene.name, b: scene.bodies.map(packBody) };
  if (time && Number.isFinite(time.warp) && time.warp > 0) out.z = [time.warp, time.paused ? 1 : 0];
  if (scene.t !== 0) out.t = scene.t;
  if (scene.focus !== null) out.f = scene.focus;
  const c = scene.camera;
  if (c) out.c = [c.rig, c.target, c.offset, c.distance, c.orientation, c.fovY];
  const view = packView(scene.view);
  if (view) out.w = view;
  const o = scene.observer;
  if (o.distance !== DEFAULT_OBSERVER.distance || o.inclination !== DEFAULT_OBSERVER.inclination || o.azimuth !== DEFAULT_OBSERVER.azimuth) {
    out.o = [o.distance, o.inclination, o.azimuth];
  }
  return out;
}

function unpackBody(raw: unknown): unknown {
  // Whatever is not a record is passed on as it is, for the validator to drop with its own words.
  if (!isRec(raw)) return raw;
  const kind = CODE_KIND.get(raw.k);
  const out: Rec = { kind, id: raw.i, name: raw.n, mass: raw.m, pos: raw.p, vel: raw.u === undefined ? [0, 0, 0] : raw.u };
  if (raw.l !== undefined) out.color = raw.l;
  if (kind === 'blackhole') {
    out.chi = raw.x === undefined ? [0, 0, 0] : raw.x;
    const d: unknown = raw.d;
    out.disk = d === undefined ? null : Array.isArray(d) ? { mdot: d[0] as unknown, outer: d[1] as unknown, displayKelvin: d[2] as unknown } : d;
  } else if (kind === 'star') {
    out.radius = raw.r;
    out.teff = raw.e;
    out.polytrope = raw.y === undefined ? 3 : raw.y;
    if (raw.s !== undefined) out.type = raw.s;
  } else if (kind === 'planet') {
    out.radius = raw.r;
  } else if (kind === 'probe') {
    out.tau = raw.a === undefined ? 0 : raw.a;
    out.piloted = raw.g === 1;
  } else if (kind === 'cloud') {
    out.radius = raw.r;
    out.temperature = raw.e;
  }
  return out;
}

function unpackView(raw: unknown): unknown {
  if (raw === undefined) return DEFAULT_VIEW;
  if (!isRec(raw)) return raw;
  const mask = raw.f === undefined ? maskOf(DEFAULT_VIEW) : typeof raw.f === 'number' && Number.isInteger(raw.f) ? raw.f : null;
  const groups: Record<'overlays' | 'top' | 'waves', Rec> = { overlays: {}, top: {}, waves: {} };
  // A mask that is not a whole number leaves every switch out, and the validator says so.
  if (mask !== null) SWITCHES.forEach(([group, key], i) => { groups[group][key] = (mask & (1 << i)) !== 0; });
  return {
    ...groups.top,
    overlays: groups.overlays,
    exposureTrim: raw.x === undefined ? DEFAULT_VIEW.exposureTrim : raw.x,
    waves: {
      ...groups.waves,
      gridStyle: raw.g === undefined ? DEFAULT_VIEW.waves.gridStyle : raw.g,
      sliceScalar: raw.q === undefined ? DEFAULT_VIEW.waves.sliceScalar : raw.q,
      exaggeration: raw.a === undefined ? null : raw.a,
    },
  };
}

/**
 * The long-keyed value a packed scene stands for, with nothing checked: the result is input for
 * `validateScene`, not a scene. Null when the value is not a packed scene at all.
 */
export function unpackScene(raw: unknown): unknown {
  if (!isRec(raw) || !Array.isArray(raw.b)) return null;
  const c: unknown = raw.c;
  const o: unknown = raw.o;
  return {
    v: raw.v,
    name: raw.n,
    t: raw.t === undefined ? 0 : raw.t,
    bodies: (raw.b as unknown[]).map(unpackBody),
    focus: raw.f === undefined ? null : raw.f,
    camera: c === undefined ? null : Array.isArray(c) ? { rig: c[0] as unknown, target: c[1] as unknown, offset: c[2] as unknown, distance: c[3] as unknown, orientation: c[4] as unknown, fovY: c[5] as unknown } : c,
    view: unpackView(raw.w),
    observer: o === undefined ? DEFAULT_OBSERVER : Array.isArray(o) ? { distance: o[0] as unknown, inclination: o[1] as unknown, azimuth: o[2] as unknown } : o,
  };
}

/** The warp and pause a packed link carries (Rev 9), or undefined when it carries none or they are not usable. */
export function unpackTime(raw: unknown): ShareTime | undefined {
  if (!isRec(raw) || !Array.isArray(raw.z)) return undefined;
  const [warp, paused] = raw.z as unknown[];
  if (typeof warp !== 'number' || !Number.isFinite(warp) || !(warp > 0)) return undefined;
  return { warp, paused: paused === 1 };
}

/** Bytes as base64url text without padding. */
export function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  // In pieces: `fromCharCode` takes its bytes as arguments and a long list overflows the stack.
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The bytes of base64url text, or null when the text is not base64url. */
export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) return null;
  try {
    const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/** Run bytes through a compression or decompression stream. Null when the stream fails or gives more than `limit` bytes. */
async function through(bytes: Uint8Array<ArrayBuffer>, transform: CompressionStream | DecompressionStream, limit: number): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    const reader = new Blob([bytes]).stream().pipeThrough(transform).getReader();
    const parts: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > limit) {
        void reader.cancel().catch(() => undefined);
        return null;
      }
      parts.push(value);
    }
    const out = new Uint8Array(total);
    let at = 0;
    for (const part of parts) { out.set(part, at); at += part.length; }
    return out;
  } catch {
    return null;
  }
}

/** The text after "#s=" for this scene (and the time bar's state, Rev 9). Rejects only where the browser has no `CompressionStream`. */
export async function encodeShare(scene: Scene, time?: ShareTime): Promise<string> {
  if (typeof CompressionStream === 'undefined') throw new Error('This browser cannot make share links.');
  const text = JSON.stringify(packScene(scene, time));
  const deflated = await through(new TextEncoder().encode(text), new CompressionStream(FORMAT), Infinity);
  if (!deflated) throw new Error('The scene could not be packed into a link.');
  return toBase64Url(deflated);
}

/** The scene in the text after "#s=", repaired where it can be. Never throws and never rejects. */
export async function decodeShare(data: string): Promise<SceneRead> {
  try {
    if (typeof data !== 'string' || data.length === 0) return { ok: false, reason: 'The link holds no scene.' };
    if (data.length > LINK_MAX_CHARS) return { ok: false, reason: 'The link is too long to read.' };
    if (typeof DecompressionStream === 'undefined') return { ok: false, reason: 'This browser cannot read share links.' };
    const bytes = fromBase64Url(data);
    if (!bytes) return { ok: false, reason: 'The link is damaged: it has characters a link cannot hold.' };
    const inflated = await through(bytes, new DecompressionStream(FORMAT), INFLATED_MAX_BYTES);
    if (!inflated) return { ok: false, reason: 'The link is damaged or was cut short.' };
    const packed: unknown = JSON.parse(new TextDecoder().decode(inflated));
    const checked = validateScene(unpackScene(packed));
    if (!checked.usable) return { ok: false, reason: 'The link does not hold a scene.' };
    const time = unpackTime(packed);
    return time ? { ok: true, scene: checked.scene, repairs: checked.repairs, time } : { ok: true, scene: checked.scene, repairs: checked.repairs };
  } catch {
    return { ok: false, reason: 'The link is damaged or was cut short.' };
  }
}

/** The text after "s=" in a fragment such as "#s=abc" or "#x=1&s=abc", or null when there is none. */
export function shareDataOf(fragment: string): string | null {
  const body = fragment.startsWith('#') ? fragment.slice(1) : fragment;
  for (const part of body.split('&')) if (part.startsWith('s=')) return part.slice(2);
  return null;
}

/** The fragment of an address ("#..." or ""), without parsing the address: it may be any text. */
export function fragmentOf(href: string): string {
  const at = href.indexOf('#');
  return at < 0 ? '' : href.slice(at);
}

export interface ShareLink {
  /** The whole address to copy. */
  readonly url: string;
  /** Characters in `url`. */
  readonly length: number;
  /** True when the link is longer than `LINK_WARN_CHARS`: warn the visitor and offer the scene file. */
  readonly tooLong: boolean;
}

/** The address that opens `scene`, built on the page's own address `href` (its fragment is replaced). */
export async function makeShareLink(scene: Scene, href: string, time?: ShareTime): Promise<ShareLink> {
  const at = href.indexOf('#');
  const url = `${at < 0 ? href : href.slice(0, at)}#s=${await encodeShare(scene, time)}`;
  return { url, length: url.length, tooLong: url.length > LINK_WARN_CHARS };
}
