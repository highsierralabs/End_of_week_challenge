// Challenges through the real store (with the fake engine): opening a link, playing it as a level,
// judging it, and what it must never do (save, or give away the answer).
import { describe, expect, it } from 'vitest';
import type { Body } from '../../src/contracts';
import { buildChallenge, decodeChallenge, encodeChallenge, type Challenge } from '../../src/challenge';
import { seedFrom, createStore } from '../../src/game/store';
import { SAVE_KEY } from '../../src/game/save';
import { rig, SITES } from '../game/fixtures';

const room = (x: number, y: number, z: number): Body =>
  ({ id: 'a', material: 'air', shape: { kind: 'box', center: [x, y, z], size: [4, 3, 4] } });
const lump = (x: number, y: number, z: number): Body =>
  ({ id: 'c', material: 'ore', shape: { kind: 'box', center: [x, y, z], size: [2, 2, 2] } });

const made = (secrets: Body[], title = 'Where is it?'): Challenge =>
  buildChallenge(SITES, { siteId: 'block', title, secrets })!.challenge;
const hashOf = (c: Challenge): string => encodeChallenge(c)!;

const setup = () => {
  const r = rig();
  const store = createStore(r.deps);
  return { ...r, store, a: store.actions };
};

async function solving(secrets: Body[] = [room(4, 9, -3), lump(-5, 8, 5)]) {
  const t = setup();
  const c = made(secrets);
  expect(t.store.openChallenge(hashOf(c))).toBe(true);
  await t.store.idle();
  return { ...t, c };
}

const sphere = (center: [number, number, number], sign: 'void' | 'dense' = 'void') => ({ kind: 'sphere' as const, center, radiusM: 2, sign });

describe('opening a challenge link', () => {
  it('plays as a level on the site, with the secrets from the link and no par, weather or live meter', async () => {
    const { store, engine, c } = await solving();
    expect(store.screen.value).toBe('level');
    expect(store.site.value?.id).toBe('block');
    const level = store.level.value!;
    expect(level.id).toBe(`challenge-${hashOf(c).slice('#challenge='.length)}`);
    expect(level.title).toBe('Where is it?');
    expect(level.answer).toMatchObject({ kind: 'locate', sign: 'void' });
    expect(level.parDetectorDays).toBe(0);
    expect(level.meter).toBe('after');
    expect(engine.config).toMatchObject({ weather: false, seed: seedFrom(level.id), secrets: c.bodies });
    expect(store.revealed.value).toBeNull();
  });

  it('allows every pad and four telescopes', async () => {
    const { store, a } = await solving();
    for (const pad of ['p1', 'p2', 'p3']) a.addDetector(pad);
    await store.idle();
    expect(store.placements.value).toHaveLength(3);
    expect(store.level.value!.maxDetectors).toBe(4);
  });

  it('refuses a link it cannot trust, changing nothing', () => {
    const t = setup();
    expect(t.store.openChallenge('#challenge=nonsense')).toBe(false);
    expect(t.store.openChallenge('#challenge=')).toBe(false);
    expect(t.store.openChallenge(`#challenge=${'A'.repeat(5000)}`)).toBe(false);
    expect(t.store.openChallenge('#lab=abc')).toBe(false);
    expect(t.store.screen.value).toBe('title');
    expect(t.store.level.value).toBeNull();
    expect(t.engine.calls).toEqual([]);
  });

  it('is opened by startLevel with its own id, and not by a tampered one', async () => {
    const t = setup();
    const c = made([room(4, 9, -3)]);
    const id = `challenge-${hashOf(c).slice('#challenge='.length)}`;
    t.a.startLevel(`${id}x!`);
    expect(t.store.screen.value).toBe('title');
    t.a.startLevel(id);
    expect(t.store.screen.value).toBe('level');
    expect(t.store.level.value?.id).toBe(id);
  });

  it('replaces whatever was on screen, and leaves the lab it came from alone', async () => {
    const t = setup();
    t.a.openLab('block');
    t.a.labSet({ secrets: [lump(1, 9, 1)], revealed: true });
    const before = JSON.stringify(t.store.lab.value);
    expect(t.store.openChallenge(hashOf(made([room(4, 9, -3)])))).toBe(true);
    await t.store.idle();
    expect(t.store.screen.value).toBe('level');
    // the lab's own settings are not the challenge's, and the challenge's are not in the lab
    expect(JSON.stringify(t.store.lab.value)).toBe(before);
    t.a.labSet({ revealed: false, secrets: [] });
    expect(t.store.level.value?.id.startsWith('challenge-')).toBe(true);
    expect(t.store.revealed.value).toBeNull();
  });
});

describe('solving and missing', () => {
  async function dig(secrets: Body[], claim: ReturnType<typeof sphere>, days = 3) {
    const t = await solving(secrets);
    t.a.addDetector('p1');
    await t.store.idle();
    t.a.expose(days);
    await t.store.idle();
    t.a.submit(claim);
    await t.store.idle();
    return t;
  }

  it('is solved at the middle of the first thing, with the days it cost, and shows the secrets', async () => {
    const t = await dig([room(4, 9, -3), lump(-5, 8, 5)], sphere([4, 9, -3]), 3);
    expect(t.store.result.value).toMatchObject({ correct: true, precise: true, detectorDays: 3, parDetectorDays: 0, distanceM: 0 });
    expect(t.store.result.value!.stars).toBeLessThanOrEqual(2);
    expect(t.store.revealed.value).toHaveLength(2);
  });

  it('is missed far from it, and when the kind is wrong', async () => {
    const far = await dig([room(4, 9, -3)], sphere([-8, 14, 8]));
    expect(far.store.result.value).toMatchObject({ correct: false, stars: 0 });
    expect(far.store.result.value!.distanceM).toBeGreaterThan(10);
    const kind = await dig([room(4, 9, -3)], sphere([4, 9, -3], 'dense'));
    expect(kind.store.result.value).toMatchObject({ correct: false });
    expect(kind.store.result.value!.message).toContain('kind was wrong');
  });

  it('is judged by the first thing hidden, not a decoy', async () => {
    const t = await dig([room(4, 9, -3), room(-5, 8, 5)], sphere([-5, 8, 5]));
    expect(t.store.result.value?.correct).toBe(false);
  });

  it('never writes anything: no stars, no wrong-claim count, no daily progress', async () => {
    const miss = await dig([room(4, 9, -3)], sphere([-8, 14, 8]));
    expect(miss.saved.has(SAVE_KEY)).toBe(false);
    expect(miss.store.progress.value.stars).toEqual({});
    const hit = await dig([room(4, 9, -3)], sphere([4, 9, -3]));
    expect(hit.saved.has(SAVE_KEY)).toBe(false);
    expect(hit.store.progress.value.stars).toEqual({});
  });

  it('does not keep a cap after a miss: trying again can still earn the most the card gives', async () => {
    const t = await dig([room(4, 9, -3)], sphere([-8, 14, 8]));
    expect(t.store.result.value!.message).not.toContain('tops out');
    t.a.retry();
    await t.store.idle();
    expect(t.store.result.value).toBeNull();
    expect(t.store.exposure.value).toMatchObject({ day: 0, detectorDays: 0 });
    t.a.addDetector('p2');
    await t.store.idle();
    t.a.expose(3);
    await t.store.idle();
    t.a.submit(sphere([4, 9, -3]));
    await t.store.idle();
    expect(t.store.result.value).toMatchObject({ correct: true, stars: 2 });
    expect(t.store.result.value!.message).not.toContain('earlier wrong claim');
  });

  it('plays the same way twice: retry reuses the seed of the link', async () => {
    const t = await solving();
    t.a.retry();
    await t.store.idle();
    const seeds = t.engine.calls.filter((c) => c.name === 'configure').map((c) => (c.args[0] as { seed: number }).seed);
    expect(seeds[0]).toBe(seeds[1]);
  });

  it('asks for some counting before the dig, like any level', async () => {
    const t = await solving();
    t.a.startClaim();
    t.a.submit(sphere([4, 9, -3]));
    await t.store.idle();
    expect(t.store.result.value).toBeNull();
    expect(t.store.toast.value?.text).toContain('Count some muons');
  });

  it('"next" from a challenge goes to the title, not the campaign', async () => {
    const t = await solving();
    t.a.nextLevel();
    expect(t.store.screen.value).toBe('title');
  });
});

describe('making a challenge link in the lab', () => {
  it('gives a link a friend can open, with the lab\'s first things and the name', async () => {
    const t = setup();
    t.a.openLab('block');
    t.a.labSet({ secrets: [room(4, 9, -3), lump(-5, 8, 5)], revealed: true });
    const link = t.store.challengeLink('  My   puzzle ');
    expect(link.startsWith('#challenge=')).toBe(true);
    const decoded = decodeChallenge(link, SITES)!;
    expect(decoded.title).toBe('My puzzle');
    expect(decoded.bodies.map((b) => b.material)).toEqual(['air', 'ore']);
    // and it opens
    const friend = setup();
    expect(friend.store.openChallenge(link)).toBe(true);
    expect(friend.store.level.value?.title).toBe('My puzzle');
  });

  it('gives nothing outside the lab, or for an empty lab', async () => {
    const t = setup();
    expect(t.store.challengeLink('x')).toBe('');
    t.a.openLab('block');
    expect(t.store.challengeLink('x')).toBe('');
    t.a.startLevel('one');
    expect(t.store.challengeLink('x')).toBe('');
  });

  it('keeps the whole link under about 2 KB with three things and the longest name', () => {
    const t = setup();
    t.a.openLab('block');
    t.a.labSet({ secrets: [room(4.25, 9.5, -3.75), lump(-5.5, 8.25, 5.5), room(1.5, 12.5, 0.5), lump(0, 5, 0)], revealed: true });
    const link = t.store.challengeLink('x'.repeat(100));
    expect(decodeChallenge(link, SITES)?.bodies).toHaveLength(3);
    expect(link.length).toBeLessThan(2000);
  });
});
