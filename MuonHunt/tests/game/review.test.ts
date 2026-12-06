// Regression tests for the faults an independent review of the store, judge, save and share code
// found (each describe names its fault). They are written against the real behavior the visitor
// sees: the fake engine can be made to hold a call open, to refuse one, or to start counting again.
import { afterEach, describe, expect, it } from 'vitest';
import type { Body, HypothesisResult, Placement } from '../../src/contracts';
import { judge, judgeLab, snapDistance, within } from '../../src/game/judge';
import { effectivePart } from '../../src/game/effective';
import { loadSave, MAX_KEYS, mergeSaves, SAVE_KEY } from '../../src/game/save';
import { decodeShare } from '../../src/game/share';
import { createStore } from '../../src/game/store';
import { LEVELS as CAMPAIGN } from '../../src/sites';
import { LEVEL_ONE, rig, SITES, type Rig } from './fixtures';

const store = (patch: Parameters<typeof rig>[0] = {}) => {
  const r = rig(patch);
  const s = createStore(r.deps);
  return { ...r, store: s, a: s.actions };
};

const testBlock = CAMPAIGN.find((l) => l.id === 'test-block')!;
const sphere = (center: [number, number, number], sign: 'void' | 'dense' = 'void') => ({ kind: 'sphere' as const, center, radiusM: 2, sign });

describe('a marker exactly on a limit counts (floating-point noise)', () => {
  it('judges the review\'s two markers: on the 1.5 m edge, and 1.5 m from the middle', () => {
    // 1.5000000000000004 m by the arithmetic, 1.5 m by every other measure
    const edge = judge({ level: testBlock, claim: sphere([1.3, 16.8, -5.4]), detectorDays: 3, claimSigma: null, ceiling: 3 });
    expect(edge).toMatchObject({ correct: true, precise: false, stars: 1 });
    const precise = judge({ level: testBlock, claim: sphere([3, 16.9, -3.2]), detectorDays: 3, claimSigma: null, ceiling: 3 });
    expect(precise).toMatchObject({ correct: true, precise: true, stars: 3 });
    expect(precise.distanceM).toBe(1.5);
  });

  it('still misses a marker that is really farther, and keeps par inclusive', () => {
    expect(judge({ level: testBlock, claim: sphere([1.2, 16.8, -5.4]), detectorDays: 3, claimSigma: null, ceiling: 3 }).correct).toBe(false);
    expect(judge({ level: testBlock, claim: sphere([4, 18, -3]), detectorDays: 3.0000000000000004, claimSigma: null, ceiling: 3 }).stars).toBe(3);
    expect(judge({ level: testBlock, claim: sphere([4, 18, -3]), detectorDays: 3.01, claimSigma: null, ceiling: 3 }).stars).toBe(2);
  });

  it('is an allowance of a millionth of the limit, and no more', () => {
    expect(within(1.5000000000000004, 1.5)).toBe(true);
    expect(within(1.51, 1.5)).toBe(false);
    expect(within(1.5000014, 1.5)).toBe(true);
    expect(within(1.500002, 1.5)).toBe(false);
    expect(within(0, 0)).toBe(true);
    expect(within(0.001, 0)).toBe(false);
    expect(snapDistance(1.5000000000000004)).toBe(1.5);
  });

  it('does not cap the level after a marker that was right', async () => {
    const t = store();
    t.a.startLevel('one');
    t.a.addDetector('p1');
    await t.store.idle();
    t.a.expose(2);
    await t.store.idle();
    // ROOM is a 4 x 3 x 4 box at (4, 9, -3): this marker is 1.5 m from its edge
    t.a.submit(sphere([4, 9 + 1.5 + 1.5, -3]));
    await t.store.idle();
    expect(t.store.result.value).toMatchObject({ correct: true });
    expect(JSON.parse(t.saved.get(SAVE_KEY)!).wrong).toEqual({});
  });

  it('applies to the lab too', () => {
    const room: Body = { id: 'r', material: 'air', shape: { kind: 'box', center: [4, 9, -3], size: [4, 3, 4] } };
    const r = judgeLab([room], sphere([4, 9 + 1.5 + 1.5, -3]), 1.5, 5, null);
    expect(r.correct).toBe(true);
  });
});

describe('a lab body buried under a later one is not hidden any more', () => {
  const room: Body = { id: 'room', material: 'air', shape: { kind: 'box', center: [4, 9, -3], size: [4, 3, 4] } };
  const block: Body = { id: 'block', material: 'ore', shape: { kind: 'box', center: [4, 9, -3], size: [4, 3, 4] } };

  it('is not found at its middle; the block over it is', () => {
    const at = judgeLab([room, block], sphere([4, 9, -3], 'void'), 1.5, 5, null);
    expect(at.correct).toBe(false);
    expect(at.message).toContain('kind was wrong');
    expect(judgeLab([room, block], sphere([4, 9, -3], 'dense'), 1.5, 5, null)).toMatchObject({ correct: true });
  });

  it('keeps what is left of a room that is covered in part', () => {
    const half: Body = { id: 'half', material: 'ore', shape: { kind: 'box', center: [6, 9, -3], size: [4, 3, 4] } };
    const left = effectivePart(room, [half]);
    expect(left.present).toBe(true);
    expect(left.fraction).toBeGreaterThan(0.3);
    expect(left.fraction).toBeLessThan(0.7);
    expect(left.centre[0]).toBeLessThan(4);
    // the middle of the whole room is in the covered part: the marker has to go to what is left
    expect(left.distanceFrom([5.5, 9, -3])).toBeGreaterThan(1);
    expect(left.distanceFrom([2.5, 9, -3])).toBe(0);
    expect(judgeLab([room, half], sphere([2.5, 9, -3], 'void'), 1.5, 5, null).correct).toBe(true);
  });

  it('leaves an uncovered body exactly as it was, and an earlier one covers nothing', () => {
    expect(effectivePart(room, [])).toMatchObject({ present: true, fraction: 1, centre: [4, 9, -3] });
    const far: Body = { id: 'far', material: 'ore', shape: { kind: 'box', center: [-8, 5, 8], size: [2, 2, 2] } };
    expect(effectivePart(room, [far]).fraction).toBe(1);
    // order matters: the room is later here, so it lies over the block
    expect(judgeLab([block, room], sphere([4, 9, -3], 'void'), 1.5, 5, null).correct).toBe(true);
  });

  it('is told to a campaign level the same way (its target is what is left)', () => {
    const buried = { ...LEVEL_ONE, secrets: [LEVEL_ONE.secrets[0]!, { ...block, id: 'cover' }] };
    expect(judge({ level: buried, claim: sphere([4, 9, -3]), detectorDays: 1, claimSigma: null, ceiling: 3 }).correct).toBe(false);
  });

  it('changes nothing in the campaign: no level has a secret under a later one', () => {
    for (const l of CAMPAIGN) l.secrets.forEach((b, i) => expect(effectivePart(b, l.secrets.slice(i + 1)).fraction, `${l.id} ${b.id}`).toBe(1));
  });
});

// ---- a lab edit while a dig is being worked out ----------------------------------------------

/** hold the engine's evidence calculation open until the test lets it answer */
function holdHypothesis(r: Rig) {
  const pending: Array<{ resolve: (h: HypothesisResult) => void; args: unknown }> = [];
  r.engine.hypothesis = (h) => {
    r.engine.calls.push({ name: 'hypothesis', args: [h] });
    return new Promise<HypothesisResult>((resolve) => pending.push({ resolve, args: h }));
  };
  return {
    pending,
    answer: (index: number, sigma: number): void => pending[index]!.resolve({ sigma, logLikelihoodRatio: sigma ** 2 / 2 }),
  };
}

const lump = (x: number): Body => ({ id: 'x', material: 'ore', shape: { kind: 'box', center: [x, 9, 0], size: [2, 2, 2] } });
const hole = (x: number): Body => ({ id: 'y', material: 'air', shape: { kind: 'box', center: [x, 9, 0], size: [2, 2, 2] } });

describe('a lab edit during a dig starts a new experiment', () => {
  it('does not let the old dig judge the new target, or lock the new experiment', async () => {
    const t = store();
    const held = holdHypothesis(t);
    t.a.openLab('block');
    t.a.labSet({ secrets: [hole(4)], revealed: true });
    t.a.addDetector('p1', 'standard');
    await t.store.idle();
    t.a.expose(2);
    await t.store.idle();
    t.a.submit(sphere([4, 9, 0]));
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    expect(held.pending).toHaveLength(1);
    // the visitor changes what is hidden while the evidence is being worked out
    t.a.labSet({ secrets: [hole(-6)], revealed: true });
    expect(t.store.exposure.value).toBeNull();
    held.answer(0, 9);
    await t.store.idle();
    expect(t.store.result.value).toBeNull();
    expect(t.store.revealed.value).toEqual([expect.objectContaining({ shape: expect.objectContaining({ center: [-6, 9, 0] }) })]);
    // the new experiment starts at day zero and counting is not blocked
    expect(t.store.exposure.value).toMatchObject({ day: 0, detectorDays: 0 });
    t.a.expose(1);
    await t.store.idle();
    expect(t.store.exposure.value).toMatchObject({ day: 1, detectorDays: 1 });
    expect(t.store.result.value).toBeNull();
  });

  it('does not give back detector-days when the edit stops a run', async () => {
    const t = store();
    t.a.openLab('block');
    t.a.labSet({ secrets: [hole(4)], revealed: true });
    t.a.addDetector('p1', 'standard');
    await t.store.idle();
    t.engine.manual = true;
    t.a.expose(8);
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    t.a.labSet({ weather: true });
    t.engine.finish(2);
    await t.store.idle();
    expect(t.store.exposure.value).toMatchObject({ day: 0, detectorDays: 0 });
    expect(t.store.running.value).toBe(false);
  });

  it('keeps counts when only the view of the hidden things changes', async () => {
    const t = store();
    t.a.openLab('block');
    t.a.labSet({ secrets: [lump(4)], revealed: false });
    t.a.addDetector('p1', 'standard');
    await t.store.idle();
    t.a.expose(2);
    await t.store.idle();
    t.a.labSet({ revealed: true });
    await t.store.idle();
    expect(t.store.exposure.value).toMatchObject({ day: 2, detectorDays: 2 });
  });
});

// ---- two tabs ---------------------------------------------------------------------------------

const wrongClaim = sphere([-8, 14, 8]);
const rightClaim = sphere([4, 9, -3]);

async function dig(t: ReturnType<typeof store>, claim: ReturnType<typeof sphere>): Promise<void> {
  t.a.startLevel('one');
  t.a.addDetector('p1');
  await t.store.idle();
  t.a.expose(2);
  await t.store.idle();
  t.a.submit(claim);
  await t.store.idle();
}

describe('a second tab does not overwrite a better save', () => {
  it('keeps the best stars when a tab that started earlier saves a worse result', async () => {
    const tab1 = store();
    const tab2 = store({ storage: tab1.deps.storage });
    await dig(tab1, rightClaim);
    expect(tab1.store.result.value?.stars).toBe(3);
    // tab 2 still thinks it has nothing; it misses, and its write must not erase tab 1's stars
    await dig(tab2, wrongClaim);
    const saved = JSON.parse(tab1.saved.get(SAVE_KEY)!);
    expect(saved.stars.one).toBe(3);
    expect(saved.wrong.one).toBe(1);
    expect(tab2.store.progress.value.stars.one).toBe(3);
  });

  it('keeps every wrong-claim count and the better of two results', async () => {
    const tab1 = store();
    const tab2 = store({ storage: tab1.deps.storage });
    await dig(tab1, wrongClaim);
    await dig(tab2, rightClaim);
    const saved = JSON.parse(tab1.saved.get(SAVE_KEY)!);
    // tab 2 learned of tab 1's wrong claim before it judged: the cap applies
    expect(tab2.store.result.value?.stars).toBe(2);
    expect(saved.stars.one).toBe(2);
    expect(saved.wrong.one).toBe(1);
  });

  it('does not let a stale tab\'s sound toggle overwrite newer stars and caps', async () => {
    const stale = store();
    const other = store({ storage: stale.deps.storage });
    await dig(other, rightClaim);
    await dig(other, wrongClaim);
    stale.a.openTitle();
    stale.store.actions.setView({ muted: true });
    const saved = JSON.parse(stale.saved.get(SAVE_KEY)!);
    expect(saved.muted).toBe(true);
    expect(saved.stars.one).toBe(3);
    expect(saved.wrong.one).toBe(1);
  });

  it('takes the newest sound setting, not a stale one, when it saves stars', async () => {
    const tab1 = store();
    const tab2 = store({ storage: tab1.deps.storage });
    tab2.store.actions.setView({ muted: true });
    await dig(tab1, rightClaim);
    expect(JSON.parse(tab1.saved.get(SAVE_KEY)!).muted).toBe(true);
  });

  it('merges by the best stars, the most wrong claims and the newer settings', () => {
    const merged = mergeSaves(
      { stars: { a: 3, b: 1 }, wrong: { a: 0, b: 2 }, muted: false },
      { stars: { a: 2, c: 1 }, wrong: { a: 1, b: 1 }, muted: true },
    );
    expect(merged).toEqual({ stars: { a: 3, b: 1, c: 1 }, wrong: { a: 1, b: 2 }, muted: true });
  });

  describe('and the storage event brings in what another tab saved', () => {
    const handlers: Array<(event: { key?: string | null }) => void> = [];
    const target = globalThis as unknown as Record<string, unknown>;
    afterEach(() => {
      delete target.addEventListener;
      delete target.removeEventListener;
      handlers.length = 0;
    });

    it('refreshes the stars and the sound setting, and stops listening when disposed', async () => {
      target.addEventListener = (_type: string, h: (event: { key?: string | null }) => void) => handlers.push(h);
      target.removeEventListener = (_type: string, h: (event: { key?: string | null }) => void) => {
        handlers.splice(handlers.indexOf(h), 1);
      };
      const tab1 = store();
      const tab2 = store({ storage: tab1.deps.storage });
      expect(handlers).toHaveLength(2);
      await dig(tab1, rightClaim);
      tab1.store.actions.setView({ muted: true });
      expect(tab2.store.progress.value.stars).toEqual({});
      for (const h of handlers) h({ key: SAVE_KEY });
      expect(tab2.store.progress.value.stars.one).toBe(3);
      expect(tab2.store.view.value.muted).toBe(true);
      // another key's change is not ours
      tab1.saved.set(SAVE_KEY, JSON.stringify({ stars: { one: 3, two: 3 }, wrong: {}, muted: true }));
      for (const h of handlers) h({ key: 'something-else' });
      expect(tab2.store.progress.value.stars.two).toBeUndefined();
      tab2.store.dispose();
      expect(handlers).toHaveLength(1);
    });
  });
});

// ---- the engine started counting again -------------------------------------------------------

describe('detector-days are the store\'s own tally', () => {
  it('charges a second run in full after the engine restarts its day counter', async () => {
    const t = store();
    t.a.startLevel('one');
    t.a.addDetector('p1');
    await t.store.idle();
    t.a.expose(7);
    await t.store.idle();
    expect(t.store.exposure.value?.detectorDays).toBe(7);
    // the engine was swapped for another: it counts from day zero again
    t.engine.day = 0;
    t.a.expose(7);
    await t.store.idle();
    expect(t.store.exposure.value?.detectorDays).toBe(14);
    // a precise dig that cost 14 detector-days against a par of 10 is two stars, not three
    t.a.submit(sphere([4, 9, -3]));
    await t.store.idle();
    expect(t.store.result.value).toMatchObject({ correct: true, precise: true, detectorDays: 14, stars: 2 });
  });

  it('charges every telescope for every day, across several runs', async () => {
    const t = store();
    t.a.startLevel('one');
    t.a.addDetector('p1');
    t.a.addDetector('p2');
    await t.store.idle();
    t.a.expose(3);
    await t.store.idle();
    t.a.expose(2);
    await t.store.idle();
    expect(t.store.exposure.value?.detectorDays).toBe(10);
  });
});

// ---- a refused telescope update --------------------------------------------------------------

describe('a telescope update the engine refuses', () => {
  it('puts the screen back to what the engine counts with, and charges for that', async () => {
    const t = store();
    t.a.startLevel('one');
    t.a.addDetector('p1');
    t.a.addDetector('p2');
    await t.store.idle();
    expect(t.store.placements.value).toHaveLength(2);
    const real = t.engine.setPlacements.bind(t.engine);
    t.engine.setPlacements = () => {
      t.engine.setPlacements = real;
      return Promise.reject(new Error('worker gone'));
    };
    t.a.removeDetector('B');
    await t.store.idle();
    // the engine still has both telescopes, so the screen shows both
    expect(t.store.placements.value.map((p) => p.id)).toEqual(['A', 'B']);
    expect(t.store.toast.value).toMatchObject({ kind: 'error' });
    expect(t.store.toast.value?.text).toContain('worker gone');
    t.a.expose(7);
    await t.store.idle();
    expect(t.store.exposure.value?.detectorDays).toBe(14);
  });

  it('retries with the whole list when the visitor changed things again meanwhile', async () => {
    const t = store();
    t.a.startLevel('one');
    t.a.addDetector('p1');
    await t.store.idle();
    const real = t.engine.setPlacements.bind(t.engine);
    let refuse: () => void = () => undefined;
    let first = true;
    t.engine.setPlacements = (list: Placement[]) => {
      if (!first) return real(list);
      first = false;
      return new Promise((_, reject) => { refuse = () => reject(new Error('busy')); });
    };
    t.a.addDetector('p2');
    await new Promise((r) => setTimeout(r, 0));
    // a further change is queued while the first update is still out
    t.a.updateDetector('A', { azimuthDeg: 10 });
    refuse();
    await t.store.idle();
    expect(t.engine.placements.map((p) => p.id)).toEqual(['A', 'B']);
    expect(t.store.placements.value.map((p) => p.id)).toEqual(['A', 'B']);
    expect(t.engine.placements[0]!.azimuthDeg).toBe(10);
  });
});

// ---- the picture of counts that are gone -----------------------------------------------------

describe('a 3D picture is never of counts that were cleared or moved', () => {
  async function running() {
    const t = store();
    t.a.startLevel('one');
    t.a.addDetector('p1');
    await t.store.idle();
    t.a.expose(2);
    await t.store.idle();
    t.engine.manual = true;
    t.a.expose(7);
    await new Promise((r) => setTimeout(r, 0));
    t.a.reconstruct();
    return t;
  }

  it('is not shown after the counts are cleared while it waited', async () => {
    const t = await running();
    t.a.resetCounts();
    t.engine.finish();
    await t.store.idle();
    expect(t.store.recon.value).toBeNull();
    expect(t.engine.names()).not.toContain('reconstruct');
  });

  it('is built again from the counts there are, after a telescope moved while it waited', async () => {
    const t = await running();
    t.a.moveDetector('A', 'p2');
    t.engine.finish();
    await t.store.idle();
    const names = t.engine.names();
    expect(names.lastIndexOf('reconstruct')).toBeGreaterThan(names.lastIndexOf('setPlacements'));
    expect(t.store.recon.value).not.toBeNull();
  });
});

// ---- a confidence about another claim --------------------------------------------------------

describe('the live confidence is about the claim on screen', () => {
  async function claimed() {
    const t = store();
    const held = holdHypothesis(t);
    t.a.startLevel('one');
    t.a.addDetector('p1');
    await t.store.idle();
    t.a.expose(2);
    await t.store.idle();
    return { t, held };
  }
  const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

  it('drops an answer about Empty when the claim became Dense before it came back', async () => {
    const { t, held } = await claimed();
    t.a.startClaim();
    await settle();
    expect(held.pending).toHaveLength(1);
    t.a.updateClaim({ sign: 'dense' });
    expect(t.store.hypothesis.value).toBeNull();
    held.answer(0, 9);
    await settle();
    expect(t.store.hypothesis.value).toBeNull();
    expect(held.pending).toHaveLength(2);
    held.answer(1, 2);
    await t.store.idle();
    expect(t.store.hypothesis.value?.sigma).toBe(2);
  });

  it('drops an answer for a marker that was cancelled and placed again', async () => {
    const { t, held } = await claimed();
    t.a.startClaim();
    await settle();
    t.a.cancelClaim();
    t.a.startClaim();
    expect(t.store.hypothesis.value).toBeNull();
    held.answer(0, 9);
    await settle();
    expect(t.store.hypothesis.value).toBeNull();
    held.answer(1, 4);
    await t.store.idle();
    expect(t.store.hypothesis.value?.sigma).toBe(4);
  });

  it('clears the confidence at once when the marker moves, and drops one computed for other counts', async () => {
    const { t, held } = await claimed();
    t.a.startClaim();
    await settle();
    held.answer(0, 6);
    await t.store.idle();
    expect(t.store.hypothesis.value?.sigma).toBe(6);
    t.a.updateClaim({ center: [2, 9, 0] });
    expect(t.store.hypothesis.value).toBeNull();
  });
});

// ---- a fresh lab and its marker --------------------------------------------------------------

describe('a lab with nothing hidden is not a lab that has been dug', () => {
  it('publishes no revealed list until there is something to show, or a result', async () => {
    const t = store();
    t.a.openLab('block');
    expect(t.store.revealed.value).toBeNull();
    t.a.labSet({ secrets: [hole(4)], revealed: true });
    expect(t.store.revealed.value).toHaveLength(1);
    t.a.labSet({ secrets: [], revealed: true });
    expect(t.store.revealed.value).toBeNull();
    t.a.addDetector('p1', 'standard');
    await t.store.idle();
    t.a.expose(1);
    await t.store.idle();
    t.a.submit({ kind: 'nothing' });
    await t.store.idle();
    // after a result the list (here empty) is published: that is what locks the marker
    expect(t.store.result.value).toMatchObject({ correct: true });
    expect(t.store.revealed.value).toEqual([]);
  });
});

// ---- a long save ------------------------------------------------------------------------------

describe('a save with many unrelated keys', () => {
  const junk = (n: number): Record<string, number> => Object.fromEntries(Array.from({ length: n }, (_, i) => [`junk-${i}`, 1]));

  it('keeps the game\'s own records past 500 other keys, however they are ordered', () => {
    const text = JSON.stringify({ stars: { ...junk(700), one: 3, 'daily-2026-12-05': 2 }, wrong: { ...junk(700), one: 1 }, muted: false });
    const got = loadSave({ getItem: () => text, setItem: () => undefined }, ['one', 'two']);
    expect(got.stars.one).toBe(3);
    expect(got.stars['daily-2026-12-05']).toBe(2);
    expect(got.wrong.one).toBe(1);
    expect(Object.keys(got.stars).length).toBeLessThanOrEqual(MAX_KEYS);
  });

  it('validates a key before it counts against the cap', () => {
    const bad = Object.fromEntries(Array.from({ length: 800 }, (_, i) => [`bad-${i}`, -1]));
    const text = JSON.stringify({ stars: { ...bad, one: 2 }, wrong: {}, muted: false });
    expect(loadSave({ getItem: () => text, setItem: () => undefined }).stars).toEqual({ one: 2 });
  });

  it('reloads a result written after 500 other keys', async () => {
    const t = store();
    t.saved.set(SAVE_KEY, JSON.stringify({ stars: junk(520), wrong: {}, muted: false }));
    const first = createStore(t.deps);
    first.actions.startLevel('one');
    first.actions.addDetector('p1');
    await first.idle();
    first.actions.expose(2);
    await first.idle();
    first.actions.submit(rightClaim);
    await first.idle();
    expect(first.result.value?.stars).toBe(3);
    const again = createStore(t.deps);
    expect(again.progress.value.stars.one).toBe(3);
  });
});

// ---- share links ------------------------------------------------------------------------------

describe('a share link\'s weather is 0 or 1 as written', () => {
  const link = (text: string): string => {
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return `#lab=${btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
  };
  const body = '"k":[[0,0,1,8,1,2,2,2]],"p":[]';

  it('accepts 0 and 1', () => {
    expect(decodeShare(link(`{"v":1,"s":"block","w":0,${body}}`), SITES)?.weather).toBe(false);
    expect(decodeShare(link(`{"v":1,"s":"block","w":1,${body}}`), SITES)?.weather).toBe(true);
  });

  it('rejects a weather that is huge, fractional, text, true or missing', () => {
    for (const w of ['1e400', '0.5', '2', '-1', '"1"', 'true', 'null']) {
      expect(decodeShare(link(`{"v":1,"s":"block","w":${w},${body}}`), SITES), w).toBeNull();
    }
    expect(decodeShare(link(`{"v":1,"s":"block",${body}}`), SITES)).toBeNull();
  });

  it('rejects a bare prefix', () => {
    expect(decodeShare('#lab=', SITES)).toBeNull();
    expect(createStore(rig().deps).openShareLink('#lab=')).toBe(false);
  });
});
