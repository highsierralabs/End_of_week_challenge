// Share links: a scene survives the trip exactly, and nothing a stranger can put in a link
// gets past the reader as anything but a refusal or a repaired, valid scene.
import { describe, expect, it } from 'vitest';
import { MAX_MASSIVE_BODIES, SPIN_MAX } from '../../src/contracts/physics';
import { DEFAULT_VIEW, emptyScene, validateScene, type Body, type Scene, type ViewSettings } from '../../src/contracts/scene';
import { INFLATED_MAX_BYTES, LINK_MAX_CHARS, LINK_WARN_CHARS, SHARED_SWITCHES, decodeShare, encodeShare, fragmentOf, fromBase64Url, makeShareLink, packScene, shareDataOf, toBase64Url, unpackScene } from '../../src/state/share';
import { asJson, everything, small, solarSystemLike, starClusterLike } from './fixtures';

/** Deflate any text the way a link does, so a test can put anything at all inside a well-formed link. */
async function linkOf(text: string): Promise<string> {
  const stream = new Blob([new TextEncoder().encode(text)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return toBase64Url(new Uint8Array(await new Response(stream).arrayBuffer()));
}

async function roundTrip(scene: Scene): Promise<{ data: string; scene: Scene }> {
  const data = await encodeShare(scene);
  const read = await decodeShare(data);
  expect(read.ok).toBe(true);
  if (!read.ok) throw new Error(read.reason);
  expect(read.repairs).toEqual([]);
  return { data, scene: read.scene };
}

describe('a share link round trip', () => {
  it('returns every kind of body and every setting exactly', async () => {
    const { scene } = await roundTrip(everything);
    expect(scene).toEqual(asJson(everything));
  });

  it('returns the empty scene, and leaves out everything that is at its default', async () => {
    const { scene } = await roundTrip(emptyScene('Blank'));
    expect(scene).toEqual(emptyScene('Blank'));
    expect(packScene(emptyScene('Blank'))).toEqual({ v: 1, n: 'Blank', b: [] });
  });

  it('returns the stand-ins for the first scenarios exactly', async () => {
    for (const scene of [small, solarSystemLike(), starClusterLike(40)]) {
      expect((await roundTrip(scene)).scene).toEqual(asJson(scene));
    }
  });

  it('carries the time bar\'s warp and pause beside the scene, and none when none was given (Rev 9)', async () => {
    const data = await encodeShare(small, { warp: 5e5, paused: true });
    const read = await decodeShare(data);
    expect(read.ok && read.time).toEqual({ warp: 5e5, paused: true });
    expect(read.ok && read.scene).toEqual(asJson(small));
    expect((packScene(small, { warp: 2, paused: false }) as { z: unknown }).z).toEqual([2, 0]);
    const old = await decodeShare(await encodeShare(small));
    expect(old.ok && 'time' in old).toBe(false);
    // A link's warp is hostile input like the rest: anything but a positive finite number is dropped.
    for (const z of [[0, 0], [-1, 1], ['5', 0], [null, 1], 'x', [Number.MAX_VALUE * 10, 0]]) {
      const bad = await decodeShare(await linkOf(JSON.stringify({ ...(packScene(small) as object), z })));
      expect(bad.ok, JSON.stringify(z)).toBe(true);
      expect(bad.ok && 'time' in bad, JSON.stringify(z)).toBe(false);
    }
  });

  it('carries every on-off setting of the view, each by itself', async () => {
    const flip = (view: ViewSettings, name: string): ViewSettings => {
      const [group, key] = name.split('.') as [string, string];
      const copy = asJson(view) as unknown as Record<string, unknown>;
      const target = (group === 'top' ? copy : copy[group]) as Record<string, boolean>;
      target[key] = !target[key];
      return copy as unknown as ViewSettings;
    };
    for (const name of SHARED_SWITCHES) {
      const scene: Scene = { ...small, view: flip(DEFAULT_VIEW, name) };
      expect(scene.view).not.toEqual(DEFAULT_VIEW);
      expect((await roundTrip(scene)).scene.view).toEqual(scene.view);
    }
  });

  it('knows every on-off setting the contract has', () => {
    // A switch added to the contract and not to the link format would be silently reset by a link.
    const names = [
      ...Object.entries(DEFAULT_VIEW.overlays).filter(([, v]) => typeof v === 'boolean').map(([k]) => `overlays.${k}`),
      ...Object.entries(DEFAULT_VIEW).filter(([, v]) => typeof v === 'boolean').map(([k]) => `top.${k}`),
      ...Object.entries(DEFAULT_VIEW.waves).filter(([, v]) => typeof v === 'boolean').map(([k]) => `waves.${k}`),
    ];
    expect([...SHARED_SWITCHES].sort()).toEqual(names.sort());
    // And every other field of the view is one the format names by hand.
    const others = [
      ...Object.entries(DEFAULT_VIEW).filter(([, v]) => typeof v !== 'boolean' && (typeof v !== 'object' || v === null)).map(([k]) => k),
      ...Object.entries(DEFAULT_VIEW.waves).filter(([, v]) => typeof v !== 'boolean').map(([k]) => `waves.${k}`),
    ];
    expect(others.sort()).toEqual(['exposureTrim', 'waves.exaggeration', 'waves.gridStyle', 'waves.sliceScalar']);
  });

  it('keeps the solar-system scene under 4 kB', async () => {
    const link = await makeShareLink(solarSystemLike(), 'https://example.org/ergosphere/');
    const stars = await makeShareLink(starClusterLike(40), 'https://example.org/ergosphere/');
    console.log(`share link lengths: solar-system stand-in (11 bodies) ${link.length} characters, S-star stand-in (41 bodies) ${stars.length} characters`);
    expect(link.length).toBeLessThan(4000);
    expect(link.tooLong).toBe(false);
  });
});

describe('the page address', () => {
  it('puts the scene after "#s=" and replaces a fragment that was there', async () => {
    const link = await makeShareLink(small, 'https://example.org/ergosphere/?a=1#s=old');
    expect(link.url.startsWith('https://example.org/ergosphere/?a=1#s=')).toBe(true);
    expect(link.url.indexOf('#')).toBe(link.url.lastIndexOf('#'));
    expect(link.url).not.toContain('old');
    expect(link.length).toBe(link.url.length);
    const read = await decodeShare(shareDataOf(fragmentOf(link.url))!);
    expect(read.ok && read.scene).toEqual(asJson(small));
  });

  it('warns when a link is longer than about 8 kB', async () => {
    // Every massive body a scene may hold is still a short link; it takes a swarm of probes to make a long one.
    const full = starClusterLike(MAX_MASSIVE_BODIES - 1);
    expect((await makeShareLink(full, 'https://example.org/')).tooLong).toBe(false);
    const probes: Body[] = Array.from({ length: 200 }, (_, i) => ({
      id: `probe${i}`, kind: 'probe', name: `Probe ${i}`, mass: 0, tau: Math.sqrt(i + 2), piloted: false,
      pos: [Math.sin(i) * 1e9, Math.cos(i) * 1e9, Math.sin(2 * i) * 1e7], vel: [Math.cos(i) * 0.01, Math.sin(i) * 0.01, 0],
    }));
    const crowded: Scene = { ...full, bodies: [...full.bodies, ...probes] };
    const link = await makeShareLink(crowded, 'https://example.org/');
    console.log(`share link lengths: ${full.bodies.length} massive bodies ${(await makeShareLink(full, 'https://example.org/')).length} characters, with 200 probes ${link.length} characters`);
    expect(link.length).toBeGreaterThan(LINK_WARN_CHARS);
    expect(link.tooLong).toBe(true);
    // Long, but still a link that reads back whole.
    const read = await decodeShare(shareDataOf(fragmentOf(link.url))!);
    expect(read.ok && read.scene).toEqual(asJson(crowded));
  });

  it('finds the scene among other things in a fragment, or says there is none', () => {
    expect(shareDataOf('#s=abc')).toBe('abc');
    expect(shareDataOf('s=abc')).toBe('abc');
    expect(shareDataOf('#x=1&s=abc&y=2')).toBe('abc');
    expect(shareDataOf('#s=')).toBe('');
    expect(shareDataOf('')).toBeNull();
    expect(shareDataOf('#notes')).toBeNull();
    expect(shareDataOf('#xs=abc')).toBeNull();
    expect(fragmentOf('https://example.org/a?b#c')).toBe('#c');
    expect(fragmentOf('https://example.org/a?b')).toBe('');
  });

  it('base64url has no character an address would change', () => {
    const bytes = new Uint8Array(256).map((_, i) => i);
    const text = toBase64Url(bytes);
    expect(text).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(fromBase64Url(text)).toEqual(bytes);
    expect(fromBase64Url('')).toEqual(new Uint8Array(0));
    for (const bad of ['ab+c', 'ab/c', 'ab=', 'a b', 'abcde', 'café']) expect(fromBase64Url(bad)).toBeNull();
  });
});

describe('a hostile link', () => {
  /** Whatever the reader accepts must already be a valid scene: validating it again changes nothing. */
  function expectSafe(read: Awaited<ReturnType<typeof decodeShare>>): void {
    if (!read.ok) {
      expect(read.reason.length).toBeGreaterThan(0);
      return;
    }
    const again = validateScene(read.scene);
    expect(again.repairs).toEqual([]);
    expect(again.scene).toEqual(read.scene);
  }

  it('cut short at any point is refused or repaired, never thrown', async () => {
    const data = await encodeShare(everything);
    let refused = 0;
    for (let length = 0; length < data.length; length += 1) {
      const read = await decodeShare(data.slice(0, length));
      expectSafe(read);
      if (!read.ok) refused++;
    }
    // A deflate stream cut anywhere is incomplete: every one of these is refused.
    expect(refused).toBe(data.length);
  });

  it('with a damaged character anywhere is refused or repaired, never thrown', async () => {
    const data = await encodeShare(small);
    for (let at = 0; at < data.length; at += 3) {
      const swapped = data.slice(0, at) + (data[at] === 'A' ? 'B' : 'A') + data.slice(at + 1);
      expectSafe(await decodeShare(swapped));
    }
  });

  it('that is not base64url, is empty or is not text is refused', async () => {
    for (const bad of ['', '!!!!', 'a b c', '<script>alert(1)</script>', '%7B%7D', 'A']) expect((await decodeShare(bad)).ok).toBe(false);
    for (const bad of [null, undefined, 5, {}, []]) expect((await decodeShare(bad as unknown as string)).ok).toBe(false);
  });

  it('that is too long is refused without being read', async () => {
    const read = await decodeShare('A'.repeat(LINK_MAX_CHARS + 1));
    expect(read).toEqual({ ok: false, reason: 'The link is too long to read.' });
  });

  it('that unpacks into far more than a scene is refused', async () => {
    // A few kilobytes of link that inflate to more than the cap.
    const bomb = await linkOf(`{"b":[${'0,'.repeat(INFLATED_MAX_BYTES / 2 + 10)}0]}`);
    expect(bomb.length).toBeLessThan(LINK_MAX_CHARS);
    expect((await decodeShare(bomb)).ok).toBe(false);
  });

  it('that holds something other than a scene is refused', async () => {
    for (const text of ['', 'not json', 'null', '5', '"scene"', '[]', '{}', '{"b":"many"}', '{"b":{"length":3}}', '[{"b":[]}]']) {
      expect((await decodeShare(await linkOf(text))).ok).toBe(false);
    }
  });

  it('that holds a scene made of nonsense comes back repaired and valid', async () => {
    const hostile = [
      '{"b":[]}',
      '{"v":99,"n":5,"t":"now","b":[null,5,"x",[],{},{"k":"zz"},{"k":"h"},{"k":"h","i":"a","n":"A","m":1e999,"p":[0,0,0]}],"f":3,"c":"camera","w":7,"o":[1]}',
      '{"v":1,"n":"A","b":[{"k":"h","i":"a","n":"A","m":10,"p":[0,0,0],"u":"fast","x":[1,"a",3],"d":"disk","l":"red"},{"k":"h","i":"a","n":"B","m":10,"p":[1,2,3],"d":[1e9,-1,"hot"]}],"f":"nobody","c":["orbit","nobody",[0,0,0],-1,[0,0,0,0],99],"w":{"f":1.5,"g":"spiral","q":7,"x":1e9,"a":-1},"o":{"distance":-1}}',
      '{"v":1,"n":"A","b":[{"k":"s","i":"s","n":"S","m":1,"p":[0,0,0],"r":-1,"e":"hot","y":2,"s":7},{"k":"p","i":"p","n":"P","m":1,"p":[0,0,0],"r":null},{"k":"r","i":"r","n":"R","m":0,"p":[0,0,0],"a":"late","g":true},{"k":"c","i":"c","n":"C","m":1,"p":[0,0,0],"r":{},"e":[]}],"w":{"f":-1},"c":[],"o":[]}',
      `{"v":1,"n":"${'x'.repeat(500)}","b":[{"k":"p","i":"${'y'.repeat(500)}","n":"P","m":1,"p":[1e300,0,0],"r":1}],"w":{"f":1e300}}`,
      '{"v":1,"n":"A","b":[{"k":"constructor","i":"a"},{"k":"__proto__","i":"b"},{"k":"toString","i":"c"}],"w":{"__proto__":{"polluted":true}},"__proto__":{"polluted":true}}',
    ];
    for (const text of hostile) {
      const read = await decodeShare(await linkOf(text));
      expect(read.ok).toBe(true);
      expectSafe(read);
      if (read.ok) expect(read.repairs.length).toBeGreaterThan(0);
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('cannot make a body faster than light or a hole spin past the limit', async () => {
    const read = await decodeShare(await linkOf('{"v":1,"n":"A","b":[{"k":"h","i":"a","n":"A","m":10,"p":[0,0,0],"u":[5,5,5],"x":[9,9,9]}]}'));
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    const hole = read.scene.bodies[0]!;
    // To a part in 1e12 only: the validator's cap can land one rounding step above its limit
    // (reported to the contracts' owner), which is why this case is not in the list above.
    expect(Math.hypot(...hole.vel)).toBeLessThanOrEqual(0.999 * (1 + 1e-12));
    expect(hole.kind === 'blackhole' && Math.hypot(...hole.chi)).toBeLessThanOrEqual(SPIN_MAX * (1 + 1e-12));
    expect(read.repairs.length).toBe(2);
  });

  it('with more bodies than a scene may hold is cut to the limit, and says so', async () => {
    const bodies = Array.from({ length: MAX_MASSIVE_BODIES + 20 }, (_, i) => `{"k":"p","i":"p${i}","n":"P","m":1,"p":[${i},0,0],"r":1}`).join(',');
    const read = await decodeShare(await linkOf(`{"v":1,"n":"Crowd","b":[${bodies}]}`));
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.scene.bodies.length).toBe(MAX_MASSIVE_BODIES);
    expect(read.repairs.length).toBe(20);
  });

  it('unpacking never trusts a type', () => {
    for (const junk of [null, undefined, 5, 'x', [], {}, { b: 5 }]) expect(unpackScene(junk)).toBeNull();
    expect(() => unpackScene({ b: [1, null, { k: {} }, { k: 'h', d: 5, x: 'spin' }], c: 5, w: [], o: 'far' })).not.toThrow();
  });
});
