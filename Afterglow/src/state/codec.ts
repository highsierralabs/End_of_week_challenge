/** Encodes portable songs. Bound the inflated byte stream before constructing a string or parsing JSON. */
import { SONG_VERSION, type Song } from '../contracts';
import { defaultArp, defaultKind, defaultMix, roleName } from './factory';
import { record } from './normalize';
import { repairSong } from './validate';

const MAX_FRAGMENT = 200_000;
const MAX_JSON = 2_000_000;
const mixKeys = { gain: 'g', pan: 'p', mute: 'm', solo: 's', lowCut: 'l', chorus: 'c', delay: 'd', reverb: 'r', duck: 'u' };
const arpKeys = { on: 'o', mode: 'm', rate: 'r', octaves: 'n', gate: 'g' };

function compact(obj: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
}
function nonempty<T extends object>(obj: T): T | undefined {
  return Object.keys(obj).length ? obj : undefined;
}
function differences<T extends object>(value: T, defaults: T, keys: Record<keyof T, string>) {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(keys) as (keyof T)[]) {
    if (value[k] !== defaults[k]) out[keys[k]] = value[k];
  }
  return nonempty(out);
}
function expand(value: unknown, keys: Record<string, string>) {
  const fields = record(value);
  return Object.fromEntries(Object.entries(keys).map(([key, short]) => [key, fields[short]]));
}

export function packSong(s: Song): unknown {
  return compact({
    v: SONG_VERSION, i: s.id, n: s.title === 'Untitled' ? undefined : s.title,
    b: s.bpm === 120 ? undefined : s.bpm, w: s.swing || undefined,
    k: s.key.root === 9 && s.key.scale === 'minor' ? undefined : [s.key.root, s.key.scale],
    l: s.keyLock ? undefined : false, e: s.seed === (parseInt(s.id, 36) >>> 0) ? undefined : s.seed,
    f: nonempty(s.fx), z: s.viz.scene === 'horizon' && s.viz.palette === 0 ? undefined : [s.viz.scene, s.viz.palette],
    t: s.tracks.map(t => compact({
      i: t.id, n: t.name === roleName(t.role) ? undefined : t.name, r: t.role,
      k: t.kind === defaultKind(t.role) ? undefined : t.kind, p: t.preset || undefined, x: nonempty(t.params),
      m: differences(t.mix, defaultMix(t.role), mixKeys), a: differences(t.arp, defaultArp(), arpKeys),
      c: t.clips.map(c => compact({
        i: c.id, n: c.name === 'Pattern' ? undefined : c.name, b: c.bars === 1 ? undefined : c.bars,
        a: c.notes.length ? c.notes.flatMap(n => [n.t, n.d, n.p, n.v]) : undefined,
      })),
    })),
    s: s.sections.map(p => compact({
      i: p.id, n: p.name === 'Section' ? undefined : p.name, b: p.bars === 4 ? undefined : p.bars,
      c: nonempty(p.clips), h: p.chords.length ? p.chords.map(c => [c.at, c.len, c.root, c.quality]) : undefined,
    })),
  });
}

function unpackClip(input: unknown) {
  const c = record(input);
  const data = c.a ?? [];
  if (!Array.isArray(data) || data.length % 4 !== 0) throw new Error('Invalid packed notes');
  const notes = [];
  for (let i = 0; i < data.length; i += 4) notes.push({ t: data[i], d: data[i + 1], p: data[i + 2], v: data[i + 3] });
  return { id: c.i, name: c.n, bars: c.b, notes };
}

function unpack(packed: unknown): Song | null {
  const s = record(packed);
  if (s.v !== SONG_VERSION || !Array.isArray(s.t) || !Array.isArray(s.s)) return null;
  const k = Array.isArray(s.k) ? s.k : [];
  const z = Array.isArray(s.z) ? s.z : [];
  return repairSong({
    v: s.v, id: s.i, title: s.n, bpm: s.b, swing: s.w, key: { root: k[0], scale: k[1] },
    keyLock: s.l, seed: s.e, fx: s.f, viz: { scene: z[0], palette: z[1] },
    tracks: s.t.map(input => {
      const t = record(input);
      return {
        id: t.i, name: t.n, role: t.r, kind: t.k, preset: t.p, params: t.x,
        mix: expand(t.m, mixKeys), arp: expand(t.a, arpKeys), clips: Array.isArray(t.c) ? t.c.map(unpackClip) : [],
      };
    }),
    sections: s.s.map(input => {
      const p = record(input);
      return {
        id: p.i, name: p.n, bars: p.b, clips: p.c,
        chords: Array.isArray(p.h) ? p.h.filter(Array.isArray).map(c => ({ at: c[0], len: c[1], root: c[2], quality: c[3] })) : [],
      };
    }),
  });
}

export function unpackSong(packed: unknown): Song | null {
  try { return unpack(packed); } catch { return null; }
}

function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export async function encodeShare(song: Song): Promise<string> {
  if (typeof CompressionStream === 'undefined') throw new Error('Share links need compression support.');
  const blob = new Blob([JSON.stringify(packSong(song))]);
  if (blob.size > MAX_JSON) throw new Error('Song is too large to share.');
  const stream = blob.stream().pipeThrough(new CompressionStream('deflate-raw'));
  const encoded = base64url(new Uint8Array(await new Response(stream).arrayBuffer()));
  if (encoded.length > MAX_FRAGMENT) throw new Error('Song is too large to share.');
  return encoded;
}

export async function decodeShare(text: string): Promise<Song | null> {
  try {
    if (typeof text !== 'string' || !text.length || text.length > MAX_FRAGMENT || !/^[A-Za-z0-9_-]+$/.test(text) ||
      typeof DecompressionStream === 'undefined') return null;
    const bytes = Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
    if (base64url(bytes) !== text) return null;
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const reader = stream.getReader();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let size = 0;
    let json = '';
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_JSON) return null;
        json += decoder.decode(value, { stream: true });
      }
      return unpackSong(JSON.parse(json + decoder.decode()));
    } finally {
      await reader.cancel();
      reader.releaseLock();
    }
  } catch {
    return null;
  }
}

export async function shareUrl(song: Song, base: string): Promise<string> {
  return base.split('#', 1)[0] + '#s=' + await encodeShare(song);
}

export async function readShareFromHash(hash: string): Promise<Song | null> {
  return hash.startsWith('#s=') ? decodeShare(hash.slice(3)) : null;
}

/**
 * A song file: compact JSON (no indentation; the tests' dense song is 260,387 characters indented
 * and 69,217 compact)
 * with the `format: 'afterglow-song'` marker first. `songFromFile` reads any whitespace, so files
 * saved indented by earlier versions still open; the format and version are unchanged.
 */
export function songToFile(song: Song): string {
  return JSON.stringify({ format: 'afterglow-song', ...song });
}

export function songFromFile(text: string): Song | null {
  try {
    const input = record(JSON.parse(text));
    if (input.format === 'afterglow-song') return repairSong(input);
    if (input.format !== undefined || !Array.isArray(input.tracks) || !Array.isArray(input.sections)) return null;
    return repairSong(input);
  } catch {
    return null;
  }
}
