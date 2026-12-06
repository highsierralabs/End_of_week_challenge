import { describe, expect, it } from 'vitest';
import type { Body } from '../../src/contracts';
import {
  buildChallenge, CHALLENGE_HASH, cleanTitle, decodeChallenge, encodeChallenge, MAX_HASH_LENGTH, MAX_TITLE, TARGET_ID,
  decoyId, type Challenge,
} from '../../src/challenge';
import { SITES } from '../game/fixtures';

// The fixture site: analysis box (-10, 3, -10) to (10, 15, 10), voxel 1 m, so half-sizes run 0.5 to 6.67.
const room = (x: number, y: number, z: number, size: [number, number, number] = [4, 3, 4]): Body =>
  ({ id: 'a', material: 'air', shape: { kind: 'box', center: [x, y, z], size } });
const ball = (x: number, y: number, z: number, r = 2): Body =>
  ({ id: 'b', material: 'air', shape: { kind: 'ellipsoid', center: [x, y, z], radii: [r, r, r] } });
const lump = (x: number, y: number, z: number): Body =>
  ({ id: 'c', material: 'ore', shape: { kind: 'box', center: [x, y, z], size: [2, 2, 2] } });

const make = (secrets: Body[], title = 'Where is it?'): Challenge =>
  buildChallenge(SITES, { siteId: 'block', title, secrets })!.challenge;

/** a link made from raw JSON, the way a stranger could make one */
const link = (json: unknown): string => {
  const text = typeof json === 'string' ? json : JSON.stringify(json);
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return CHALLENGE_HASH + btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const rawLink = (bytes: number[]): string =>
  CHALLENGE_HASH + btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const ok = { v: 1, s: 'block', k: [[1, 0, 4, 9, -3, 4, 3, 4]] };

describe('building and round trip', () => {
  it('turns what the lab holds into a challenge: the first body is the target, the rest decoys', () => {
    const built = buildChallenge(SITES, { siteId: 'block', title: '  My   room  ', secrets: [room(4, 9, -3), lump(-5, 8, 5), ball(0, 12, 0)] })!;
    expect(built.dropped).toBe(0);
    expect(built.challenge.title).toBe('My room');
    expect(built.challenge.bodies.map((b) => b.id)).toEqual([TARGET_ID, decoyId(1), decoyId(2)]);
    expect(built.challenge.bodies.map((b) => b.material)).toEqual(['air', 'ore', 'air']);
  });

  it('takes only the first three bodies and says how many were left out', () => {
    const six = [room(0, 9, 0), lump(5, 9, 5), room(-5, 9, 5), lump(5, 9, -5), room(-5, 9, -5), lump(0, 5, 0)];
    const built = buildChallenge(SITES, { siteId: 'block', secrets: six })!;
    expect(built.challenge.bodies).toHaveLength(3);
    expect(built.dropped).toBe(3);
  });

  it('has nothing to make from an empty lab, an unknown site, or things the lab cannot hold', () => {
    expect(buildChallenge(SITES, { siteId: 'block', secrets: [] })).toBeNull();
    expect(buildChallenge(SITES, { siteId: 'moon' as 'block', secrets: [room(0, 9, 0)] })).toBeNull();
    const pyramid: Body = { id: 'p', material: 'air', shape: { kind: 'pyramid', base: [0, 0, 0], halfWidth: 3, height: 3 } };
    expect(buildChallenge(SITES, { siteId: 'block', secrets: [pyramid] })).toBeNull();
  });

  it('round trips: the link gives back the same site, title and bodies', () => {
    const made = make([room(4.25, 9.5, -3.75, [4, 3.5, 4]), lump(-5, 8, 5), ball(0, 12, 0, 2.5)]);
    const hash = encodeChallenge(made)!;
    expect(hash.startsWith(CHALLENGE_HASH)).toBe(true);
    expect(hash.slice(CHALLENGE_HASH.length)).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeChallenge(hash, SITES)).toEqual(made);
  });

  it('is canonical: decoding and writing again gives the same link', () => {
    const hash = encodeChallenge(make([room(4.123456, 9.987654, -3.5), lump(-5, 8, 5)]))!;
    const again = encodeChallenge(decodeChallenge(hash, SITES)!)!;
    expect(again).toBe(hash);
  });

  it('keeps a link under about 2 KB with three bodies and the longest title', () => {
    const long = make([room(4.25, 9.5, -3.75, [4.5, 3.5, 4.5]), lump(-5.5, 8.25, 5.5), ball(1.5, 12.5, 0.5, 2.5)], 'x'.repeat(60));
    const hash = encodeChallenge(long)!;
    expect(long.title).toHaveLength(MAX_TITLE);
    expect(hash.length).toBeLessThan(700);
    expect(hash.length).toBeLessThan(MAX_HASH_LENGTH);
    // even a title of 40 letters outside ASCII (three bytes each) stays small
    const wide = make([room(0, 9, 0), lump(5, 9, 5), room(-5, 9, 5)], '你'.repeat(60));
    expect(wide.title).toHaveLength(MAX_TITLE);
    expect(encodeChallenge(wide)!.length).toBeLessThan(1000);
  });

  it('keeps a Unicode title whole, and never cuts a letter in half', () => {
    const made = make([room(0, 9, 0)], 'Café über Rätsel — 你好');
    expect(made.title).toBe('Café über Rätsel 你好');
    const decoded = decodeChallenge(encodeChallenge(made)!, SITES)!;
    expect(decoded.title).toBe(made.title);
  });

  it('writes no title when there is none, and reads a link with no title', () => {
    const made = make([room(0, 9, 0)], '');
    expect(made.title).toBe('');
    const hash = encodeChallenge(made)!;
    expect(decodeChallenge(hash, SITES)?.title).toBe('');
    expect(decodeChallenge(link(ok), SITES)?.title).toBe('');
  });
});

describe('titles', () => {
  it('are words only: markup, symbols and control characters are dropped, spaces collapse', () => {
    expect(cleanTitle('<script>alert(1)</script>')).toBe('script alert(1) script');
    expect(cleanTitle('a\u0000b\u0007c\td\ne')).toBe('a b c d e');
    expect(cleanTitle('  Find   the room!  ')).toBe('Find the room!');
    expect(cleanTitle('100% $$$ <b>bold</b> {x} [y] #tag @me & you')).toBe('100 b bold b x y tag me you');
    expect(cleanTitle('‮evil‬')).toBe('evil');
  });

  it('are at most 40 characters, counted as characters', () => {
    expect(cleanTitle('x'.repeat(100))).toHaveLength(40);
    expect([...cleanTitle('\u{1d4d0}'.repeat(100))].length).toBeLessThanOrEqual(40);
    expect(cleanTitle('word '.repeat(20)).endsWith(' ')).toBe(false);
  });

  it('are empty for anything that is not text', () => {
    for (const bad of [null, undefined, 5, {}, [], true]) expect(cleanTitle(bad)).toBe('');
  });
});

describe('hostile links', () => {
  const rejected: [string, string][] = [
    ['not a challenge link', '#lab=abc'],
    ['empty', ''],
    ['the prefix alone', CHALLENGE_HASH],
    ['not base64', `${CHALLENGE_HASH}@@@@`],
    ['an impossible base64 length', `${CHALLENGE_HASH}abcde`],
    ['not JSON', link('hello')],
    ['JSON null', link('null')],
    ['a JSON array', link('[1,2,3]')],
    ['a JSON number', link('42')],
    ['a JSON string', link('"x"')],
    ['wrong version', link({ ...ok, v: 2 })],
    ['no version', link({ s: 'block', k: ok.k })],
    ['a version as text', link({ ...ok, v: '1' })],
    ['no site', link({ v: 1, k: ok.k })],
    ['an unknown site', link({ ...ok, s: 'moon' })],
    ['a site named like a prototype property', link({ ...ok, s: 'constructor' })],
    ['a site named __proto__', link({ ...ok, s: '__proto__' })],
    ['a site that is not text', link({ ...ok, s: 5 })],
    ['no bodies', link({ v: 1, s: 'block' })],
    ['bodies that are not a list', link({ ...ok, k: 'x' })],
    ['an empty list of bodies', link({ ...ok, k: [] })],
    ['four bodies', link({ ...ok, k: Array.from({ length: 4 }, () => ok.k[0]) })],
    ['a hundred bodies', link({ ...ok, k: Array.from({ length: 100 }, () => ok.k[0]) })],
    ['a body with seven numbers', link({ ...ok, k: [[1, 0, 4, 9, -3, 4, 3]] })],
    ['a body with nine numbers', link({ ...ok, k: [[1, 0, 4, 9, -3, 4, 3, 4, 1]] })],
    ['a body that is an object', link({ ...ok, k: [{ shape: 1 }] })],
    ['a body with a null (what NaN becomes in JSON)', link({ ...ok, k: [[1, 0, 4, null, -3, 4, 3, 4]] })],
    ['a body with a number as text', link({ ...ok, k: [[1, 0, '4', 9, -3, 4, 3, 4]] })],
    ['a shape code of 2', link({ ...ok, k: [[2, 0, 4, 9, -3, 4, 3, 4]] })],
    ['a negative shape code', link({ ...ok, k: [[-1, 0, 4, 9, -3, 4, 3, 4]] })],
    ['an unknown kind (material) code', link({ ...ok, k: [[1, 2, 4, 9, -3, 4, 3, 4]] })],
    ['a kind code of true', link({ ...ok, k: [[1, true, 4, 9, -3, 4, 3, 4]] })],
    ['a zero size', link({ ...ok, k: [[1, 0, 4, 9, -3, 0, 3, 4]] })],
    ['a negative size', link({ ...ok, k: [[1, 0, 4, 9, -3, 4, -3, 4]] })],
  ];
  it.each(rejected)('rejects %s', (_name, text) => {
    expect(decodeChallenge(text, SITES)).toBeNull();
  });

  it('rejects a link that is too long, in characters and in bytes', () => {
    expect(decodeChallenge(`${CHALLENGE_HASH}${'A'.repeat(MAX_HASH_LENGTH)}`, SITES)).toBeNull();
    // inside the character limit but past the byte limit: a title that would not fit even if it were allowed
    const bigJson = JSON.stringify({ ...ok, junk: 'x'.repeat(1550) });
    const hash = link(bigJson);
    expect(hash.length).toBeGreaterThan(2000);
    expect(decodeChallenge(hash, SITES)).toBeNull();
    const justUnder = link(JSON.stringify({ ...ok, junk: 'x'.repeat(1000) }));
    expect(justUnder.length).toBeLessThan(MAX_HASH_LENGTH);
    expect(decodeChallenge(justUnder, SITES)).not.toBeNull();
  });

  it('rejects bytes that are not UTF-8, and non-strings', () => {
    expect(decodeChallenge(rawLink([0xff, 0xfe, 0xfd]), SITES)).toBeNull();
    expect(decodeChallenge(rawLink([0x7b, 0xc3, 0x28, 0x7d]), SITES)).toBeNull();
    for (const bad of [undefined, null, 5, {}] as unknown[]) expect(decodeChallenge(bad as string, SITES)).toBeNull();
  });

  it('never throws, whatever it is given', () => {
    const seeds = ['', 'A', '=', '____', '----', 'e30', 'W10', 'bnVsbA', 'e30=', 'eyJ2IjoxfQ'];
    for (const seed of seeds) {
      for (let n = 1; n < 40; n += 7) {
        expect(() => decodeChallenge(CHALLENGE_HASH + seed.repeat(n), SITES)).not.toThrow();
      }
    }
  });

  it('ignores unknown extra fields, and an own __proto__ key does not touch any prototype', () => {
    const hash = link(`{"__proto__":{"polluted":true},"constructor":{"x":1},"v":1,"s":"block","junk":[1,2],"k":[[1,0,4,9,-3,4,3,4]]}`);
    const decoded = decodeChallenge(hash, SITES);
    expect(decoded).not.toBeNull();
    expect(decoded!.bodies).toHaveLength(1);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.hasOwn(decoded!, 'polluted')).toBe(false);
    expect(Object.keys(decoded!).sort()).toEqual(['bodies', 'siteId', 'title']);
  });

  it('clamps huge and tiny numbers into the site instead of trusting them', () => {
    const decoded = decodeChallenge(link({ ...ok, k: [[1, 0, 1e300, -1e300, 5e9, 1e300, 1e-300, 4]] }), SITES)!;
    expect(decoded).not.toBeNull();
    const shape = decoded.bodies[0]!.shape;
    expect(shape.kind).toBe('box');
    if (shape.kind !== 'box') return;
    // inside the analysis box (-10, 3, -10) to (10, 15, 10), sizes within 1 to 13.33 m
    expect(shape.center).toEqual([10, 3, 10]);
    expect(shape.size[0]).toBeLessThanOrEqual(13.34);
    expect(shape.size[1]).toBeGreaterThanOrEqual(1);
    expect(shape.size.every(Number.isFinite)).toBe(true);
  });

  it('cleans a hostile title rather than showing it', () => {
    const decoded = decodeChallenge(link({ ...ok, t: '<img src=x onerror=alert(1)>' + 'y'.repeat(80) }), SITES)!;
    expect(decoded.title).not.toMatch(/[<>=]/);
    expect([...decoded.title].length).toBeLessThanOrEqual(MAX_TITLE);
    expect(decodeChallenge(link({ ...ok, t: 42 }), SITES)!.title).toBe('');
  });

  it('turns every site and shape of a good link into bodies of the right kind', () => {
    for (const siteId of ['block', 'pyramid', 'cone', 'mine', 'vault'] as const) {
      const decoded = decodeChallenge(link({ v: 1, s: siteId, k: [[0, 1, 0, 9, 0, 2, 2, 2], [1, 0, 1, 9, 1, 2, 2, 2]] }), SITES)!;
      expect(decoded.siteId).toBe(siteId);
      expect(decoded.bodies[0]!.material).toBe(siteId === 'vault' ? 'lead' : 'ore');
      expect(decoded.bodies[1]!.material).toBe('air');
    }
  });
});
