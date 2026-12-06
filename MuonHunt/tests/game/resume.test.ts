// A run that survives a reload (src/game/resume.ts and the store's use of it): what is saved, what
// comes back, what is refused, and that a reload gives nothing back that the visitor spent. With a
// fake engine, a fake sessionStorage and timers the test turns by hand; one test at the end uses the
// real engine, to check the counts come back to the muon.
import { signal } from '@preact/signals';
import { describe, expect, it } from 'vitest';
import { createRouter, type RouterStore, type RouterWindow } from '../../src/app/router';
import type { Body, DetectorSize, LevelDef, Placement } from '../../src/contracts';
import { buildChallenge, encodeChallenge } from '../../src/challenge';
import {
  clearRun, createCoalescer, MAX_RESUME_DAYS, openSession, parseRun, pickedUpText, readRun, RESUME_KEY, runKey,
  type RunContext, type SessionLike, type Timers, writeRun,
} from '../../src/game/resume';
import { createLocalEngine } from '../../src/engine/local';
import { createStore, RESUME_FAILED_TEXT, seedFrom, type StoreOptions } from '../../src/game/store';
import { LEVELS as REAL_LEVELS, SITES as REAL_SITES, dailyLevel } from '../../src/sites';
import {
  FakeEngine, LEVEL_CHOOSE, LEVEL_NOTHING, LEVEL_ONE, LEVEL_TWO, level, ORE, ROOM, rig, SITE, SITES,
} from './fixtures';

// ---- stand-ins --------------------------------------------------------------------------------

interface FakeSession extends SessionLike { data: Map<string, string> }

function fakeSession(): FakeSession {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

/** timers the test fires by hand: a coalesced save is one `fire()` */
class ManualTimers implements Timers {
  pending = new Map<number, () => void>();
  private n = 0;
  set(fn: () => void): unknown {
    this.pending.set(++this.n, fn);
    return this.n;
  }
  clear(handle: unknown): void {
    this.pending.delete(handle as number);
  }
  fire(): void {
    const fns = [...this.pending.values()];
    this.pending.clear();
    for (const fn of fns) fn();
  }
}

interface Page {
  engine: FakeEngine;
  session: FakeSession;
  timers: ManualTimers;
  store: ReturnType<typeof createStore>;
  a: ReturnType<typeof createStore>['actions'];
  saved: Map<string, string>;
}

/** one page load: a store on a new engine, over the same session (and the same localStorage) */
function page(patch: Partial<StoreOptions> = {}, session: FakeSession = fakeSession(), engine?: FakeEngine, saved?: Map<string, string>): Page {
  const r = rig({ ...(saved ? { storage: { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) } } : {}) });
  const eng = engine ?? r.engine;
  const timers = new ManualTimers();
  const store = createStore({ ...r.deps, engine: eng, session, timers, ...patch });
  return { engine: eng, session, timers, store, a: store.actions, saved: saved ?? r.saved };
}

/** let the engine finish, then let a coalesced save happen */
async function settle(p: Page): Promise<void> {
  await p.store.idle();
  p.timers.fire();
}

/** the page is reloaded: a new store, the same tab. `open` is what the router does for the address. */
function reload(p: Page, patch: Partial<StoreOptions> = {}, engine?: FakeEngine): Page {
  p.store.dispose();
  return page(patch, p.session, engine, p.saved);
}

const stored = (p: Pick<Page, 'session'>): Record<string, unknown> => JSON.parse(p.session.data.get(RESUME_KEY) ?? 'null') as Record<string, unknown>;

/** a level with two telescopes and some days, saved */
async function playedLevel(days = 4): Promise<Page> {
  const p = page();
  p.a.startLevel('one');
  p.a.addDetector('p1');
  p.a.addDetector('p2');
  await p.store.idle();
  p.a.expose(days);
  await settle(p);
  return p;
}

const open = (p: Page, id: string): Promise<void> => {
  p.store.fromAddress(() => p.a.startLevel(id));
  return p.store.idle();
};

// ---- the pure part ----------------------------------------------------------------------------

const ctxOf = (lv: LevelDef = LEVEL_ONE, mode: 'level' | 'lab' = 'level'): RunContext =>
  ({ key: runKey(lv, mode), level: lv, site: SITES[lv.siteId], mode });

const goodRecord = (patch: Record<string, unknown> = {}): Record<string, unknown> => ({
  v: 1,
  key: 'level:one',
  placements: [
    { id: 'A', padId: 'p1', position: [0, 0.2, 0], azimuthDeg: 90, tiltDeg: 0, size: 'standard', since: 0 },
    { id: 'B', padId: 'p2', position: [4, 0.2, 0], azimuthDeg: 45, tiltDeg: 10, size: 'small', since: 2 },
  ],
  days: 5,
  barometer: true,
  hints: 1,
  spent: 8,
  claim: null,
  ...patch,
});

const text = (record: Record<string, unknown>): string => JSON.stringify(record);

describe('which screen a run belongs to', () => {
  it('keeps a campaign level, today\'s hunt, a challenge and the lab apart', () => {
    const keys = [
      runKey({ id: 'one', siteId: 'block' }, 'level'),
      runKey({ id: 'daily-2026-12-05', siteId: 'block' }, 'level'),
      runKey({ id: 'challenge-abc', siteId: 'block' }, 'level'),
      runKey({ id: 'lab-block', siteId: 'block' }, 'lab'),
      runKey({ id: 'lab-cone', siteId: 'cone' }, 'lab'),
    ];
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys[0]).toBe('level:one');
    expect(keys[2]).toBe('challenge:challenge-abc');
    expect(keys[3]).toBe('lab:block');
  });
});

describe('reading a record', () => {
  it('takes a good one back as it was', () => {
    const record = parseRun(text(goodRecord()), ctxOf());
    expect(record).toMatchObject({ v: 1, key: 'level:one', days: 5, barometer: true, hints: 1, spent: 8, claim: null });
    expect(record?.placements.map((p) => [p.id, p.padId, p.size, p.since])).toEqual([['A', 'p1', 'standard', 0], ['B', 'p2', 'small', 2]]);
  });

  it('puts the telescope on its pad whatever position the text says (within a hair), and keeps its aim', () => {
    const record = parseRun(text(goodRecord()), ctxOf());
    expect(record?.placements[1]).toMatchObject({ position: [4, 0.2, 0], azimuthDeg: 45, tiltDeg: 10 });
  });

  it('raises a detector-day figure that is less than the telescopes standing must have counted', () => {
    // A counted all 5 days, B the last 3: at least 8 detector-days between them
    expect(parseRun(text(goodRecord({ spent: 0 })), ctxOf())?.spent).toBe(8);
    expect(parseRun(text(goodRecord({ spent: 3 })), ctxOf())?.spent).toBe(8);
    expect(parseRun(text(goodRecord({ spent: 40 })), ctxOf())?.spent).toBe(40);
  });

  it('takes a marker for a level that has one, and a lab\'s own things for the lab', () => {
    const withClaim = parseRun(text(goodRecord({ claim: { center: [1, 5, 2], radiusM: 2, sign: 'void' } })), ctxOf());
    expect(withClaim?.claim).toEqual({ center: [1, 5, 2], radiusM: 2, sign: 'void' });
    const lab = ctxOf(level({ id: 'lab-block', order: 0, pads: [], maxDetectors: 4, sizes: ['small', 'standard', 'large'], hints: [], barometer: { toggle: true, offByDefault: false } }), 'lab');
    const record = parseRun(text(goodRecord({
      key: 'lab:block',
      hints: 0,
      lab: { secrets: [ROOM], weather: true, revealed: false },
      placements: [{ id: 'A', padId: null, position: [3, 2, 1], azimuthDeg: 10, tiltDeg: 20, size: 'large', since: 0 }],
    })), lab);
    expect(record?.lab).toMatchObject({ weather: true, revealed: false });
    expect(record?.lab?.secrets).toHaveLength(1);
    expect(record?.placements[0]).toMatchObject({ padId: null, position: [3, 2, 1], size: 'large' });
  });

  const bad: [string, Record<string, unknown>][] = [
    ['another version', { v: 2 }],
    ['no version', { v: undefined }],
    ['another screen\'s key', { key: 'level:two' }],
    ['the lab\'s key on a level', { key: 'lab:block' }],
    ['a key that is not text', { key: 7 }],
    ['a pad the site does not have', { placements: [{ id: 'A', padId: 'zz', position: [0, 0.2, 0], azimuthDeg: 90, tiltDeg: 0, size: 'standard', since: 0 }] }],
    ['a pad the level does not offer', { placements: [{ id: 'A', padId: 'p3', position: [0, 0.2, 14], azimuthDeg: 270, tiltDeg: 55, size: 'standard', since: 0 }] }],
    ['a position that is not the pad\'s', { placements: [{ id: 'A', padId: 'p1', position: [9, 9, 9], azimuthDeg: 90, tiltDeg: 0, size: 'standard', since: 0 }] }],
    ['a free spot outside the lab', { placements: [{ id: 'A', padId: null, position: [0, 3, 0], azimuthDeg: 90, tiltDeg: 0, size: 'standard', since: 0 }] }],
    ['more telescopes than the level has', { placements: [1, 2, 3].map((n) => ({ id: 'ABC'[n - 1], padId: ['p1', 'p2', 'p3'][n - 1], position: [0, 0.2, 0], azimuthDeg: 90, tiltDeg: 0, size: 'standard', since: 0 })) }],
    ['two telescopes with one letter', { placements: [
      { id: 'A', padId: 'p1', position: [0, 0.2, 0], azimuthDeg: 90, tiltDeg: 0, size: 'standard', since: 0 },
      { id: 'A', padId: 'p2', position: [4, 0.2, 0], azimuthDeg: 45, tiltDeg: 10, size: 'standard', since: 0 }] }],
    ['two telescopes on one pad', { placements: [
      { id: 'A', padId: 'p1', position: [0, 0.2, 0], azimuthDeg: 90, tiltDeg: 0, size: 'standard', since: 0 },
      { id: 'B', padId: 'p1', position: [0, 0.2, 0], azimuthDeg: 90, tiltDeg: 0, size: 'standard', since: 0 }] }],
    ['a telescope letter that is not one of ours', { placements: [{ id: 'Z', padId: 'p1', position: [0, 0.2, 0], azimuthDeg: 90, tiltDeg: 0, size: 'standard', since: 0 }] }],
    ['a size the level does not allow', { placements: [{ id: 'A', padId: 'p1', position: [0, 0.2, 0], azimuthDeg: 90, tiltDeg: 0, size: 'large', since: 0 }] }],
    ['a size that is not a size', { placements: [{ id: 'A', padId: 'p1', position: [0, 0.2, 0], azimuthDeg: 90, tiltDeg: 0, size: '__proto__', since: 0 }] }],
    ['an azimuth that is infinite', { placements: [{ id: 'A', padId: 'p1', position: [0, 0.2, 0], azimuthDeg: 1e999, tiltDeg: 0, size: 'standard', since: 0 }] }],
    ['a tilt past the horizon', { placements: [{ id: 'A', padId: 'p1', position: [0, 0.2, 0], azimuthDeg: 90, tiltDeg: 120, size: 'standard', since: 0 }] }],
    ['a telescope that began after the last day', { placements: [{ id: 'A', padId: 'p1', position: [0, 0.2, 0], azimuthDeg: 90, tiltDeg: 0, size: 'standard', since: 6 }] }],
    ['a start day that is not a whole number', { placements: [{ id: 'A', padId: 'p1', position: [0, 0.2, 0], azimuthDeg: 90, tiltDeg: 0, size: 'standard', since: 0.5 }] }],
    ['placements that are not a list', { placements: { length: 1 } }],
    ['a telescope that is not an object', { placements: ['A'] }],
    ['days below 0', { days: -1 }],
    ['days past the limit', { days: MAX_RESUME_DAYS + 1 }],
    ['days that are not whole', { days: 2.5 }],
    ['days that are not a number', { days: '5' }],
    ['days that are infinite', { days: 1e999 }],
    ['detector-days below 0', { spent: -4 }],
    ['detector-days that are not whole', { spent: 1.5 }],
    ['detector-days beyond any run', { spent: 1e10 }],
    ['more hints than the level has', { hints: 4 }],
    ['a barometer that is not on or off', { barometer: 1 }],
    ['a barometer the level cannot have', { barometer: false }],
    ['a marker outside the site', { claim: { center: [500, 5, 2], radiusM: 2, sign: 'void' } }],
    ['a marker with an unknown sign', { claim: { center: [1, 5, 2], radiusM: 2, sign: 'both' } }],
    ['a marker as big as the world', { claim: { center: [1, 5, 2], radiusM: 1e6, sign: 'void' } }],
    ['a marker with a short centre', { claim: { center: [1, 5], radiusM: 2, sign: 'void' } }],
    ['a marker that is not an object', { claim: 'here' }],
  ];
  it.each(bad)('ignores a record with %s', (_name, patch) => {
    expect(parseRun(text(goodRecord(patch)), ctxOf())).toBeNull();
  });

  it('takes the picture choices back (mode, telescope, size of the next one), and an older record without them', () => {
    const withUi = parseRun(text(goodRecord({ ui: { mode: 'counts', scope: 'B', size: 'small' } })), ctxOf());
    expect(withUi?.ui).toEqual({ mode: 'counts', scope: 'B', size: 'small' });
    expect(parseRun(text(goodRecord({ ui: { mode: 'thickness', scope: null, size: null } })), ctxOf())?.ui)
      .toEqual({ mode: 'thickness', scope: null, size: null });
    expect(parseRun(text(goodRecord()), ctxOf())?.ui).toBeUndefined();
  });

  const badUi: [string, unknown][] = [
    ['a mode that is not one', { mode: 'rainbow', scope: 'A', size: null }],
    ['no mode', { scope: 'A', size: null }],
    ['a mode that is not text', { mode: 3, scope: 'A', size: null }],
    ['a telescope that is not in the record', { mode: 'sigma', scope: 'C', size: null }],
    ['a telescope that is not text', { mode: 'sigma', scope: 1, size: null }],
    ['no telescope field', { mode: 'sigma', size: null }],
    ['a size the level does not allow', { mode: 'sigma', scope: 'A', size: 'large' }],
    ['a size that is not a size', { mode: 'sigma', scope: 'A', size: '__proto__' }],
    ['no size field', { mode: 'sigma', scope: 'A' }],
    ['a list', ['sigma', 'A', null]],
    ['text', 'counts'],
    ['null', null],
  ];
  it.each(badUi)('ignores a record with %s in its picture choices', (_name, ui) => {
    expect(parseRun(text(goodRecord({ ui })), ctxOf())).toBeNull();
  });

  it('ignores a picture telescope when there is no telescope at all', () => {
    expect(parseRun(text(goodRecord({ placements: [], days: 0, spent: 3, ui: { mode: 'sigma', scope: 'A', size: null } })), ctxOf())).toBeNull();
    expect(parseRun(text(goodRecord({ placements: [], days: 0, spent: 3, ui: { mode: 'sigma', scope: null, size: 'small' } })), ctxOf())?.ui)
      .toEqual({ mode: 'sigma', scope: null, size: 'small' });
  });

  it('ignores a marker on a level that has none (choose one)', () => {
    const record = goodRecord({ key: 'level:choose', claim: { center: [1, 5, 2], radiusM: 2, sign: 'void' } });
    expect(parseRun(text(record), ctxOf(LEVEL_CHOOSE))).toBeNull();
  });

  it('ignores a lab record with no lab, or with a lab that is not one', () => {
    const lab = ctxOf(level({ id: 'lab-block', order: 0, pads: [], maxDetectors: 4, sizes: ['small', 'standard', 'large'], hints: [], barometer: { toggle: true, offByDefault: false } }), 'lab');
    const base = { key: 'lab:block', hints: 0, placements: [] };
    expect(parseRun(text(goodRecord(base)), lab)).toBeNull();
    expect(parseRun(text(goodRecord({ ...base, lab: { secrets: 'room', weather: false, revealed: true } })), lab)).toBeNull();
    expect(parseRun(text(goodRecord({ ...base, lab: { secrets: [{ id: 'x', material: 'air', shape: { kind: 'box', center: [0], size: [1, 1, 1] } }], weather: false, revealed: true } })), lab)).toBeNull();
    expect(parseRun(text(goodRecord({ ...base, lab: { secrets: [{ id: 'x', material: 'air', shape: { kind: 'sphere' } }], weather: false, revealed: true } })), lab)).toBeNull();
    expect(parseRun(text(goodRecord({ ...base, lab: { secrets: new Array(40).fill(ROOM), weather: false, revealed: true } })), lab)).toBeNull();
    expect(parseRun(text(goodRecord({ ...base, lab: { secrets: [], weather: 'yes', revealed: true } })), lab)).toBeNull();
  });

  it('ignores text that is not a record at all, whatever it is', () => {
    for (const hostile of [
      '', 'null', '7', '"text"', '[]', '[1,2]', '{', '{"v":1', 'undefined', 'NaN', 'true',
      '{"__proto__":{"v":1,"key":"level:one"}}',
      '{"v":1,"key":"level:one","days":1e999}',
      `{"v":1,"key":"level:one","padding":"${'x'.repeat(30_000)}"}`,
      'x'.repeat(100_000),
    ]) {
      expect(parseRun(hostile, ctxOf())).toBeNull();
    }
    expect(parseRun(null, ctxOf())).toBeNull();
    expect(parseRun(undefined, ctxOf())).toBeNull();
    expect(parseRun(42, ctxOf())).toBeNull();
  });

  it('survives a storage that throws, or is missing, or holds something else', () => {
    const throwing: SessionLike = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); }, removeItem: () => { throw new Error('denied'); } };
    expect(readRun(throwing, ctxOf())).toBeNull();
    expect(readRun(null, ctxOf())).toBeNull();
    expect(readRun(undefined, ctxOf())).toBeNull();
    const record = parseRun(text(goodRecord()), ctxOf())!;
    expect(writeRun(throwing, record)).toBe(false);
    expect(writeRun(null, record)).toBe(false);
    expect(() => clearRun(throwing)).not.toThrow();
    expect(() => clearRun(null)).not.toThrow();
  });

  it('empties the text when a storage will not remove it', () => {
    const data = new Map<string, string>([[RESUME_KEY, 'x']]);
    const stubborn: SessionLike = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: () => { throw new Error('no'); } };
    clearRun(stubborn);
    expect(data.get(RESUME_KEY)).toBe('');
  });

  it('opens sessionStorage, or null where the browser refuses it', () => {
    const ok = fakeSession();
    expect(openSession({ sessionStorage: ok as unknown as Storage })).toBe(ok);
    expect(openSession({})).toBeNull();
    const refusing = {
      get sessionStorage(): Storage { throw new Error('SecurityError'); },
    };
    expect(openSession(refusing)).toBeNull();
    const probe = { sessionStorage: { getItem: () => { throw new Error('denied'); } } as unknown as Storage };
    expect(openSession(probe)).toBeNull();
  });

  it('says what came back in a line', () => {
    expect(pickedUpText({ placements: [{}, {}] as Placement[], days: 7, spent: 14 })).toBe('Picked up where you left off: 2 telescopes, 7 days.');
    expect(pickedUpText({ placements: [{}] as Placement[], days: 1, spent: 1 })).toBe('Picked up where you left off: 1 telescope, 1 day.');
    expect(pickedUpText({ placements: [{}] as Placement[], days: 0, spent: 0 })).toBe('Picked up where you left off: 1 telescope.');
    expect(pickedUpText({ placements: [], days: 0, spent: 6 })).toBe('Picked up where you left off: 6 detector-days used.');
    expect(pickedUpText({ placements: [], days: 0, spent: 0 })).toBe('Picked up where you left off.');
  });
});

describe('writing at most once in a while', () => {
  it('writes once for many changes, again after that, and tries later if it was not a good moment', () => {
    const timers = new ManualTimers();
    let ready = false;
    const writes: boolean[] = [];
    const saver = createCoalescer((final) => {
      if (!final && !ready) return false;
      writes.push(final);
      return true;
    }, 300, timers);
    for (let i = 0; i < 50; i++) saver.schedule();
    expect(timers.pending.size).toBe(1);
    timers.fire();
    expect(writes).toEqual([]);
    expect(timers.pending.size).toBe(1); // asked again later
    ready = true;
    timers.fire();
    expect(writes).toEqual([false]);
    expect(timers.pending.size).toBe(0);
    saver.schedule();
    expect(timers.pending.size).toBe(1);
  });

  it('flushes at once, and forgets a waiting write', () => {
    const timers = new ManualTimers();
    const writes: boolean[] = [];
    const saver = createCoalescer((final) => {
      writes.push(final);
      return true;
    }, 300, timers);
    saver.schedule();
    saver.flush();
    expect(writes).toEqual([true]);
    expect(timers.pending.size).toBe(0);
    saver.schedule();
    saver.cancel();
    expect(timers.pending.size).toBe(0);
    timers.fire();
    expect(writes).toEqual([true]);
  });

  it('survives work that throws', () => {
    const timers = new ManualTimers();
    const saver = createCoalescer(() => { throw new Error('boom'); }, 300, timers);
    saver.schedule();
    expect(() => timers.fire()).not.toThrow();
    expect(() => saver.flush()).not.toThrow();
  });
});

// ---- the store --------------------------------------------------------------------------------

describe('what is saved', () => {
  it('is the run\'s inputs and nothing else: no counts, no pictures, nothing the level hides', async () => {
    const p = await playedLevel(4);
    const raw = p.session.data.get(RESUME_KEY)!;
    const record = JSON.parse(raw) as Record<string, unknown>;
    expect(Object.keys(record).sort()).toEqual(['barometer', 'claim', 'days', 'hints', 'key', 'placements', 'spent', 'ui', 'v']);
    expect(record).toMatchObject({ v: 1, key: 'level:one', days: 4, spent: 8, hints: 0, barometer: true, claim: null });
    expect((record.placements as unknown[]).map((row) => Object.keys(row as object).sort())).toEqual([
      ['azimuthDeg', 'id', 'padId', 'position', 'since', 'size', 'tiltDeg'],
      ['azimuthDeg', 'id', 'padId', 'position', 'since', 'size', 'tiltDeg'],
    ]);
    // the level's hidden room, the counts and the pictures are not in it
    // (the picture choices name a mode, "sigma" or "counts": they are looked at on their own)
    expect(JSON.stringify({ ...record, ui: undefined })).not.toMatch(/secret|room|counts|images|sigma|expected|muons|opacity/i);
    expect(record.ui).toEqual({ mode: 'sigma', scope: 'B', size: null });
    expect(raw).not.toContain(JSON.stringify(ROOM.shape.kind === 'box' ? ROOM.shape.center : []));
    expect(raw.length).toBeLessThan(1500);
  });

  it('is written a moment after a change, not at each one', async () => {
    const p = page();
    p.a.startLevel('one');
    p.a.addDetector('p1');
    await p.store.idle();
    expect(p.session.data.has(RESUME_KEY)).toBe(false);
    expect(p.timers.pending.size).toBe(1);
    p.a.addDetector('p2');
    p.a.updateDetector('A', { tiltDeg: 5 });
    expect(p.timers.pending.size).toBe(1);
    await settle(p);
    expect((stored(p).placements as unknown[]).length).toBe(2);
  });

  it('keeps the barometer setting, the open hints and the marker being placed', async () => {
    const p = page();
    p.a.startLevel('nothing');
    p.a.addDetector('p1');
    await p.store.idle();
    p.a.setView({ barometer: true });
    p.a.revealHint();
    p.a.revealHint();
    p.a.startClaim();
    p.a.updateClaim({ center: [2, 6, -1], radiusM: 2.5, sign: 'dense' });
    await settle(p);
    expect(stored(p)).toMatchObject({
      key: 'level:nothing', barometer: true, hints: 2, claim: { center: [2, 6, -1], radiusM: 2.5, sign: 'dense' },
    });
  });

  it('is not written when there is nothing to keep, and is dropped when there is no longer', async () => {
    const p = page();
    p.a.startLevel('one');
    await settle(p);
    expect(p.session.data.has(RESUME_KEY)).toBe(false);
    p.a.addDetector('p1');
    await settle(p);
    expect(p.session.data.has(RESUME_KEY)).toBe(true);
    p.a.removeDetector('A');
    await settle(p);
    expect(p.session.data.has(RESUME_KEY)).toBe(false);
  });

  it('is written at once when the page is hidden or goes away', async () => {
    const listeners = new Map<string, () => void>();
    const g = globalThis as unknown as { addEventListener?: unknown; removeEventListener?: unknown };
    g.addEventListener = (type: string, fn: () => void) => void listeners.set(type, fn);
    g.removeEventListener = (type: string) => void listeners.delete(type);
    try {
      const p = page();
      p.a.startLevel('one');
      p.a.addDetector('p1');
      await p.store.idle();
      expect(p.session.data.has(RESUME_KEY)).toBe(false);
      listeners.get('pagehide')!();
      expect(stored(p)).toMatchObject({ key: 'level:one' });
      p.store.dispose();
      expect(listeners.has('pagehide')).toBe(false);
    } finally {
      delete g.addEventListener;
      delete g.removeEventListener;
    }
  });

  it('keeps a long run whole, as far as a reload can rebuild it: the record follows it past the old limit of 400 days', async () => {
    const p = await playedLevel(4);
    expect(p.session.data.has(RESUME_KEY)).toBe(true);
    p.a.expose(365);
    await settle(p);
    p.a.expose(100);
    await settle(p);
    expect(p.store.exposure.value!.day).toBe(469);
    // it used to be dropped at day 401 (and an older, cheaper record with it): now it is the run itself
    expect(stored(p)).toMatchObject({ days: 469, spent: 2 * 469 });
    expect(stored(p).lapsed).toBeUndefined();
  });

  it('survives a storage that throws on every call, or none at all', async () => {
    const throwing: SessionLike = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); }, removeItem: () => { throw new Error('denied'); } };
    for (const session of [throwing, null, undefined]) {
      const r = rig();
      const timers = new ManualTimers();
      const store = createStore({ ...r.deps, session, timers });
      store.actions.startLevel('one');
      store.actions.addDetector('p1');
      await store.idle();
      store.actions.expose(2);
      await store.idle();
      timers.fire();
      store.fromAddress(() => store.actions.startLevel('one'));
      await store.idle();
      expect(store.screen.value).toBe('level');
      expect(store.placements.value).toEqual([]);
      expect(store.toast.value?.kind).not.toBe('error');
      store.dispose();
    }
  });
});

describe('coming back', () => {
  it('brings back the telescopes, the days, the hints and the detector-days exactly', async () => {
    const live = await playedLevel(4);
    live.a.revealHint();
    live.a.revealHint();
    await settle(live);
    const before = {
      placements: live.store.placements.value,
      day: live.store.exposure.value!.day,
      detectorDays: live.store.exposure.value!.detectorDays,
      muons: live.store.exposure.value!.muons,
    };
    expect(before).toMatchObject({ day: 4, detectorDays: 8 });

    const back = reload(live);
    await open(back, 'one');
    expect(back.store.screen.value).toBe('level');
    expect(back.store.level.value?.id).toBe('one');
    expect(back.store.placements.value).toEqual(before.placements);
    expect(back.store.hintsShown.value).toBe(2);
    expect(back.store.exposure.value).toMatchObject({ day: 4, detectorDays: 8, muons: before.muons });
    expect(back.store.exposure.value!.images.map((i) => i.detectorId)).toEqual(['A', 'B']);
    // the telescope whose picture was on screen (the last one put down) is the one that comes back
    expect(back.store.selected.value).toBe('B');
    expect(back.store.busy.value).toBe(false);
    expect(back.store.running.value).toBe(false);
    expect(back.store.toast.value).toMatchObject({ kind: 'info', text: 'Picked up where you left off: 2 telescopes, 4 days.' });
    // what the engine now holds is the same
    expect(back.engine.day).toBe(4);
    expect(back.engine.placements.map((q) => q.id)).toEqual(['A', 'B']);
    // the time machine has the days it keeps
    expect(back.store.timeline.days.value).toEqual([1, 2, 3, 4]);
  });

  it('brings back which telescope\'s picture was shown, the picture mode and the size chosen for the next telescope', async () => {
    const live = await playedLevel(3);
    live.a.select('B');
    live.a.setView({ imageMode: 'counts' });
    live.store.newSize.value = 'small';
    await settle(live);
    expect(stored(live).ui).toEqual({ mode: 'counts', scope: 'B', size: 'small' });

    const back = reload(live);
    await open(back, 'one');
    expect(back.store.selected.value).toBe('B');
    expect(back.store.view.value.imageDetector).toBe('B');
    expect(back.store.view.value.imageMode).toBe('counts');
    expect(back.store.newSize.value).toBe('small');
    // and a click on the level in the campaign starts it fresh, as before: the first telescope, the first picture
    back.a.startLevel('one');
    await back.store.idle();
    expect(back.store.view.value.imageMode).toBe('sigma');
    expect(back.store.view.value.imageDetector).toBeNull();
    expect(back.store.newSize.value).toBeNull();
  });

  it('is not fooled by a picture telescope that was taken away: the record says none', async () => {
    const live = await playedLevel(3);
    live.a.select('B');
    live.a.removeDetector('B');
    await settle(live);
    expect((stored(live).ui as { scope: string | null }).scope).not.toBe('B');
    const back = reload(live);
    await open(back, 'one');
    expect(back.store.placements.value.map((p) => p.id)).toEqual(['A']);
    expect(back.store.selected.value).toBe('A');
  });

  it('opens an older record, written before the picture choices were kept, on the first telescope and the Excess picture', async () => {
    const live = await playedLevel(3);
    const record = stored(live);
    delete record.ui;
    live.session.data.set(RESUME_KEY, JSON.stringify(record));
    const back = reload(live);
    await open(back, 'one');
    expect(back.store.selected.value).toBe('A');
    expect(back.store.view.value.imageMode).toBe('sigma');
    expect(back.store.newSize.value).toBeNull();
  });

  it('rebuilds the counts without any animation: no durations, no progress callbacks needed', async () => {
    const live = await playedLevel(3);
    const back = reload(live);
    await open(back, 'one');
    const exposes = back.engine.calls.filter((c) => c.name === 'expose');
    expect(exposes.length).toBeGreaterThan(0);
    expect(back.store.running.value).toBe(false);
  });

  it('puts a telescope down on the day it was put down: the engine\'s days are the run\'s days', async () => {
    const live = page();
    live.a.startLevel('one');
    live.a.addDetector('p1');
    await live.store.idle();
    live.a.expose(3);
    await live.store.idle();
    live.a.addDetector('p2'); // B begins on day 3
    await live.store.idle();
    live.a.expose(2);
    await settle(live);
    expect(stored(live)).toMatchObject({ days: 5, spent: 7 }); // 3 + 2 * 2
    expect((stored(live).placements as { id: string; since: number }[]).map((q) => [q.id, q.since])).toEqual([['A', 0], ['B', 3]]);

    const back = reload(live);
    await open(back, 'one');
    expect(back.engine.names()).toEqual([
      'configure', 'setPlacements', 'expose', 'expose', 'expose', 'setPlacements', 'expose', 'expose',
    ]);
    const sets = back.engine.calls.filter((c) => c.name === 'setPlacements').map((c) => (c.args[0] as Placement[]).map((q) => q.id));
    expect(sets).toEqual([['A'], ['A', 'B']]);
    expect(back.engine.calls.filter((c) => c.name === 'expose').map((c) => c.args[0])).toEqual([1, 1, 1, 1, 1]);
    expect(back.store.exposure.value).toMatchObject({ day: 5, detectorDays: 7 });
    expect(back.store.placements.value.map((q) => q.id)).toEqual(['A', 'B']);
    // the pictures of the days before B stood are of A alone, as they were
    expect(back.store.timeline.daysOf('B')).toEqual([4, 5]);
    expect(back.store.timeline.daysOf('A')).toEqual([1, 2, 3, 4, 5]);
  });

  it('puts a telescope down on the last day as well, with no day counted by it yet', async () => {
    const live = page();
    live.a.startLevel('one');
    live.a.addDetector('p1');
    await live.store.idle();
    live.a.expose(2);
    await live.store.idle();
    live.a.addDetector('p2');
    await settle(live);
    const back = reload(live);
    await open(back, 'one');
    expect(back.engine.placements.map((q) => q.id)).toEqual(['A', 'B']);
    expect(back.store.exposure.value).toMatchObject({ day: 2, detectorDays: 2 });
    expect(back.store.exposure.value!.images.map((i) => i.detectorId)).toEqual(['A', 'B']);
  });

  it('keeps the detector-days spent: a removed telescope\'s days do not come back as free ones', async () => {
    const live = await playedLevel(3);
    live.a.removeDetector('B');
    await settle(live);
    expect(live.store.exposure.value!.detectorDays).toBe(6);
    const back = reload(live);
    await open(back, 'one');
    expect(back.store.placements.value.map((q) => q.id)).toEqual(['A']);
    expect(back.store.exposure.value).toMatchObject({ day: 3, detectorDays: 6 });
  });

  it('keeps counting from the saved tally: a reload gives no free days and takes none away', async () => {
    const live = await playedLevel(3); // 6
    const back = reload(live);
    await open(back, 'one');
    back.a.expose(2);
    await back.store.idle();
    expect(back.store.exposure.value).toMatchObject({ day: 5, detectorDays: 10 });
    back.timers.fire();
    const again = reload(back);
    await open(again, 'one');
    expect(again.store.exposure.value).toMatchObject({ day: 5, detectorDays: 10 });
  });

  it('does not reset the spend when a reload follows Clear the counts, and brings the telescopes back', async () => {
    const live = await playedLevel(3);
    live.a.resetCounts();
    await settle(live);
    expect(live.store.exposure.value).toMatchObject({ day: 0, detectorDays: 6 });
    expect(stored(live)).toMatchObject({ days: 0, spent: 6 });
    const back = reload(live);
    await open(back, 'one');
    expect(back.store.exposure.value).toMatchObject({ day: 0, detectorDays: 6, muons: 0 });
    expect(back.store.placements.value).toHaveLength(2);
    back.a.expose(1);
    await back.store.idle();
    expect(back.store.exposure.value!.detectorDays).toBe(8);
    // after clearing, every telescope began on day 0 again
    expect((stored(back) ?? stored(live)).days).toBeDefined();
  });

  it('puts every telescope down on day 0 after the counts are cleared: they all count from nothing again', async () => {
    const live = page();
    live.a.startLevel('one');
    live.a.addDetector('p1');
    await live.store.idle();
    live.a.expose(1);
    await live.store.idle();
    live.a.addDetector('p2'); // B begins on day 1
    await live.store.idle();
    live.a.resetCounts();
    await live.store.idle();
    live.a.expose(3);
    await settle(live);
    expect((stored(live).placements as { id: string; since: number }[]).map((q) => [q.id, q.since])).toEqual([['A', 0], ['B', 0]]);
    const back = reload(live);
    await open(back, 'one');
    expect(back.engine.calls.filter((c) => c.name === 'setPlacements').map((c) => (c.args[0] as Placement[]).length)).toEqual([2]);
    expect(back.store.exposure.value).toMatchObject({ day: 3, detectorDays: 1 + 6 });
  });

  it('brings back a marker being placed, and its confidence', async () => {
    const live = await playedLevel(2);
    live.a.startClaim();
    live.a.updateClaim({ center: [3, 7, 1], radiusM: 2, sign: 'void' });
    await settle(live);
    const back = reload(live);
    await open(back, 'one');
    expect(back.store.claim.value).toEqual({ center: [3, 7, 1], radiusM: 2, sign: 'void' });
    expect(back.store.hypothesis.value).toMatchObject({ sigma: 5 });
  });

  it('brings back the barometer setting', async () => {
    const live = page();
    live.a.startLevel('nothing');
    live.a.addDetector('p1');
    await live.store.idle();
    live.a.setView({ barometer: true });
    live.a.expose(2);
    await settle(live);
    const back = reload(live);
    await open(back, 'nothing');
    expect(back.store.view.value.barometer).toBe(true);
    expect(back.engine.config).toMatchObject({ barometer: true, weather: true });
  });

  it('brings back today\'s hunt, and not another day\'s', async () => {
    const live = page();
    live.store.fromAddress(() => live.a.startDaily());
    live.a.addDetector('p1');
    await live.store.idle();
    live.a.expose(2);
    await settle(live);
    expect(stored(live)).toMatchObject({ key: 'daily:daily-2026-12-05', days: 2 });
    const same = reload(live);
    same.store.fromAddress(() => same.a.startDaily());
    await same.store.idle();
    expect(same.store.exposure.value).toMatchObject({ day: 2, detectorDays: 2 });
    same.timers.fire();
    // tomorrow is another hunt
    const next = reload(same, { today: () => '2026-12-06' });
    next.store.fromAddress(() => next.a.startDaily());
    await next.store.idle();
    expect(next.store.level.value?.id).toBe('daily-2026-12-06');
    expect(next.store.placements.value).toEqual([]);
    expect(next.session.data.has(RESUME_KEY)).toBe(false);
  });

  it('comes back only for an address: a click on a level, Try again and the next level start fresh', async () => {
    const live = await playedLevel(3);
    const clicked = reload(live);
    clicked.a.startLevel('one');
    await clicked.store.idle();
    expect(clicked.store.placements.value).toEqual([]);
    expect(clicked.store.exposure.value).toMatchObject({ day: 0, detectorDays: 0 });
    expect(clicked.store.toast.value).toBeNull();
    // a click starts the level over: what was saved for it is gone with it
    expect(clicked.session.data.has(RESUME_KEY)).toBe(false);
  });

  it('is not fooled by a store that is not asked: a start in the middle of fromAddress that throws leaves nothing marked', async () => {
    const live = await playedLevel(2);
    const back = reload(live);
    expect(() => back.store.fromAddress(() => { throw new Error('x'); })).toThrow('x');
    back.a.startLevel('one');
    await back.store.idle();
    expect(back.store.placements.value).toEqual([]);
  });

  it('is not shown a stale run: a start for another level takes nothing and empties the slot', async () => {
    const live = await playedLevel(3);
    const back = reload(live);
    await open(back, 'two');
    expect(back.store.level.value?.id).toBe('two');
    expect(back.store.placements.value).toEqual([]);
    expect(back.session.data.has(RESUME_KEY)).toBe(false);
    // and the first level is not there any more
    back.timers.fire();
    const first = reload(back);
    await open(first, 'one');
    expect(first.store.placements.value).toEqual([]);
  });

  it('is kept when the visitor goes to the campaign or the title, for Forward to bring back', async () => {
    const live = await playedLevel(3);
    live.a.openCampaign();
    expect(stored(live)).toMatchObject({ key: 'level:one', days: 3 });
    live.timers.fire(); // a write waiting from before is a no-op on the campaign
    expect(stored(live)).toMatchObject({ key: 'level:one', days: 3 });
    live.a.openTitle();
    expect(stored(live)).toMatchObject({ key: 'level:one' });
    await open(live, 'one');
    expect(live.store.exposure.value).toMatchObject({ day: 3, detectorDays: 6 });
    expect(live.store.placements.value).toHaveLength(2);
  });

  it('saves the last change before leaving, even one a moment old', async () => {
    const live = page();
    live.a.startLevel('one');
    live.a.addDetector('p1');
    await live.store.idle();
    // no coalesced write has happened yet
    expect(live.session.data.has(RESUME_KEY)).toBe(false);
    live.a.openCampaign();
    expect(stored(live)).toMatchObject({ key: 'level:one' });
    expect((stored(live).placements as unknown[]).length).toBe(1);
  });
});

describe('what a finished run does not bring back', () => {
  it('goes with the dig: the result is never resumed, and neither is the run behind it', async () => {
    const live = await playedLevel(3);
    live.a.submit({ kind: 'sphere', center: [4, 9, -3], radiusM: 2, sign: 'void' });
    await live.store.idle();
    expect(live.store.result.value).not.toBeNull();
    expect(live.session.data.has(RESUME_KEY)).toBe(false);
    live.timers.fire();
    live.a.dismissResult();
    live.timers.fire();
    expect(live.session.data.has(RESUME_KEY)).toBe(false);
    const back = reload(live);
    await open(back, 'one');
    expect(back.store.result.value).toBeNull();
    expect(back.store.placements.value).toEqual([]);
    expect(back.store.exposure.value).toMatchObject({ day: 0, detectorDays: 0 });
    expect(back.store.revealed.value).toBeNull();
  });

  it('goes with Try again', async () => {
    const live = await playedLevel(3);
    live.a.retry();
    await settle(live);
    expect(live.session.data.has(RESUME_KEY)).toBe(false);
    const back = reload(live);
    await open(back, 'one');
    expect(back.store.placements.value).toEqual([]);
    expect(back.store.exposure.value).toMatchObject({ day: 0, detectorDays: 0 });
  });

  it('is not undone by a late write: a coalesced save waiting when the dig happens writes nothing', async () => {
    const live = await playedLevel(3);
    live.a.expose(1);
    await live.store.idle();
    expect(live.timers.pending.size).toBe(1);
    live.a.submit({ kind: 'sphere', center: [4, 9, -3], radiusM: 2, sign: 'void' });
    await live.store.idle();
    live.timers.fire();
    expect(live.session.data.has(RESUME_KEY)).toBe(false);
  });
});

describe('what is not the same screen', () => {
  it('ignores a record for another level, and a hostile one, and starts fresh', async () => {
    for (const planted of [
      text(goodRecord({ key: 'level:two' })),
      text(goodRecord({ days: 9999 })),
      text(goodRecord({ placements: [{ id: 'A', padId: 'p3', position: [0, 0.2, 14], azimuthDeg: 270, tiltDeg: 55, size: 'standard', since: 0 }] })),
      '{"v":1',
      'x'.repeat(50_000),
    ]) {
      const session = fakeSession();
      session.data.set(RESUME_KEY, planted);
      const p = page({}, session);
      await open(p, 'one');
      expect(p.store.screen.value).toBe('level');
      expect(p.store.placements.value).toEqual([]);
      expect(p.store.exposure.value).toMatchObject({ day: 0, detectorDays: 0 });
      expect(p.store.toast.value).toBeNull();
      expect(p.engine.names()).toEqual(['configure', 'setPlacements']);
      expect(session.data.has(RESUME_KEY)).toBe(false);
    }
  });

  it('never gives a level the record of the lab, nor the lab the record of a level', async () => {
    const live = page();
    live.store.fromAddress(() => live.a.openLab('block'));
    live.a.addDetector('p1');
    live.a.expose(2);
    await settle(live);
    expect(stored(live)).toMatchObject({ key: 'lab:block' });
    const asLevel = reload(live);
    await open(asLevel, 'one');
    expect(asLevel.store.placements.value).toEqual([]);

    const level1 = await playedLevel(2);
    const asLab = reload(level1);
    asLab.store.fromAddress(() => asLab.a.openLab('block'));
    await asLab.store.idle();
    expect(asLab.store.screen.value).toBe('lab');
    expect(asLab.store.placements.value).toEqual([]);
  });

  it('never gives a challenge the lab\'s run on the same site, nor the other way', async () => {
    const lab = page();
    lab.store.fromAddress(() => lab.a.openLab('block'));
    lab.a.addDetector('p1');
    lab.a.expose(2);
    await settle(lab);
    const secrets: Body[] = [
      { id: 'a', material: 'air', shape: { kind: 'box', center: [4, 9, -3], size: [4, 3, 4] } },
    ];
    const hash = encodeChallenge(buildChallenge(SITES, { siteId: 'block', title: 'Where?', secrets })!.challenge)!;
    const challenge = reload(lab);
    expect(challenge.store.fromAddress(() => challenge.store.openChallenge(hash))).toBe(true);
    await challenge.store.idle();
    expect(challenge.store.level.value?.id.startsWith('challenge-')).toBe(true);
    expect(challenge.store.placements.value).toEqual([]);
    challenge.a.addDetector('p3');
    challenge.a.expose(3);
    await settle(challenge);
    expect(stored(challenge)).toMatchObject({ days: 3 });
    expect(String(stored(challenge).key).startsWith('challenge:challenge-')).toBe(true);
    // the same challenge, reloaded, is picked up
    const again = reload(challenge);
    expect(again.store.fromAddress(() => again.store.openChallenge(hash))).toBe(true);
    await again.store.idle();
    expect(again.store.placements.value.map((q) => q.padId)).toEqual(['p3']);
    expect(again.store.exposure.value).toMatchObject({ day: 3, detectorDays: 3 });
    // and the lab opened from there takes none of it
    again.timers.fire();
    const back = reload(again);
    back.store.fromAddress(() => back.a.openLab('block'));
    await back.store.idle();
    expect(back.store.placements.value).toEqual([]);
  });
});

describe('the lab', () => {
  const room: Body = { id: 'x', material: 'air', shape: { kind: 'box', center: [4, 9, -3], size: [4, 3, 4] } };

  it('brings back what the visitor hid, the weather, a free telescope and the days', async () => {
    const live = page();
    live.store.fromAddress(() => live.a.openLab('block'));
    await live.store.idle();
    live.a.labSet({ secrets: [room], weather: true, revealed: false });
    live.a.addDetector('p1');
    await live.store.idle();
    live.a.updateDetector('A', { position: [3, 2, 1], azimuthDeg: 30, tiltDeg: 20, size: 'large' });
    live.a.expose(3);
    await settle(live);
    expect(stored(live)).toMatchObject({ key: 'lab:block', days: 3, lab: { weather: true, revealed: false } });
    expect((stored(live).lab as { secrets: unknown[] }).secrets).toHaveLength(1);

    const back = reload(live);
    back.store.fromAddress(() => back.a.openLab('block'));
    await back.store.idle();
    expect(back.store.lab.value).toMatchObject({ weather: true, revealed: false });
    expect(back.store.lab.value.secrets).toHaveLength(1);
    expect(back.engine.config).toMatchObject({ weather: true, seed: seedFrom('lab:block') });
    expect(back.engine.config!.secrets).toEqual(back.store.lab.value.secrets);
    expect(back.store.placements.value[0]).toMatchObject({ padId: null, position: [3, 2, 1], azimuthDeg: 30, tiltDeg: 20, size: 'large' });
    expect(back.store.exposure.value).toMatchObject({ day: 3, detectorDays: 3 });
    expect(back.store.toast.value?.text).toBe('Picked up where you left off: 1 telescope, 3 days.');
  });

  it('keeps its inputs through a dig (it stays open), and drops them on Try again', async () => {
    const live = page();
    live.store.fromAddress(() => live.a.openLab('block'));
    await live.store.idle();
    live.a.labSet({ secrets: [room], revealed: false });
    live.a.addDetector('p1');
    await live.store.idle();
    live.a.expose(2);
    await settle(live);
    live.a.submit({ kind: 'nothing' });
    await live.store.idle();
    expect(live.store.result.value).not.toBeNull();
    // what was saved before the dig is still there, and the result is not in it
    expect(stored(live)).toMatchObject({ key: 'lab:block', days: 2 });
    expect(JSON.stringify(stored(live))).not.toContain('result');
    const during = reload(live);
    during.store.fromAddress(() => during.a.openLab('block'));
    await during.store.idle();
    expect(during.store.result.value).toBeNull();
    expect(during.store.exposure.value).toMatchObject({ day: 2 });
  });

  it('starts its counts and its spend over on Try again, and keeps what it hides', async () => {
    const live = page();
    live.store.fromAddress(() => live.a.openLab('block'));
    await live.store.idle();
    live.a.labSet({ secrets: [room], revealed: false });
    live.a.addDetector('p1');
    await live.store.idle();
    live.a.expose(2);
    await settle(live);
    live.a.submit({ kind: 'nothing' });
    await live.store.idle();
    live.a.retry();
    await settle(live);
    expect(live.store.exposure.value).toMatchObject({ day: 0, detectorDays: 0 });
    expect(stored(live)).toMatchObject({ key: 'lab:block', days: 0, spent: 0 });
    expect((stored(live).lab as { secrets: unknown[] }).secrets).toHaveLength(1);
  });

  it('does not take a record over a friend\'s link with other hidden things', async () => {
    const live = page();
    live.store.fromAddress(() => live.a.openLab('block'));
    await live.store.idle();
    live.a.labSet({ secrets: [room], revealed: false });
    live.a.addDetector('p1');
    live.a.expose(2);
    await settle(live);
    const other: Body = { id: 'y', material: 'ore', shape: { kind: 'ellipsoid', center: [-5, 8, 5], radii: [2, 2, 2] } };
    const friend = reload(live);
    // a link from a friend: other hidden things
    const { encodeShare } = await import('../../src/game/share');
    const link = encodeShare({ siteId: 'block', secrets: [other], weather: false, placements: [] });
    expect(friend.store.fromAddress(() => friend.store.openShareLink(link))).toBe(true);
    await friend.store.idle();
    expect(friend.store.lab.value.secrets).toHaveLength(1);
    expect(friend.store.lab.value.secrets[0]!.material).toBe('ore');
    expect(friend.store.placements.value).toEqual([]);
    expect(friend.store.toast.value).toBeNull();
    // the same friend's link reloaded after some counting is picked up, with this tab's telescopes
    friend.a.addDetector('p2');
    friend.a.expose(3);
    await settle(friend);
    const again = reload(friend);
    expect(again.store.fromAddress(() => again.store.openShareLink(link))).toBe(true);
    await again.store.idle();
    expect(again.store.placements.value.map((q) => q.padId)).toEqual(['p2']);
    expect(again.store.exposure.value).toMatchObject({ day: 3, detectorDays: 3 });
  });
});

describe('when the rebuild goes wrong', () => {
  class Refusing extends FakeEngine {
    override expose(): Promise<never> {
      return Promise.reject(new Error('the engine stopped'));
    }
  }
  class Swapped extends FakeEngine {
    // an engine that counts from nothing again: its day is not the one asked for
    override async expose(days: number, options?: Parameters<FakeEngine['expose']>[1]) {
      const state = await super.expose(days, options);
      this.day = 0;
      return { ...state, day: 0 };
    }
  }

  it.each([['an engine that fails', new Refusing()], ['an engine that counts from nothing again', new Swapped()]] as const)(
    'starts the level again, says so, and drops the record: %s',
    async (_name, engine) => {
      const live = await playedLevel(3);
      const back = reload(live, {}, engine);
      await open(back, 'one');
      expect(back.store.screen.value).toBe('level');
      expect(back.store.level.value?.id).toBe('one');
      expect(back.store.placements.value).toEqual([]);
      expect(back.store.exposure.value).toMatchObject({ day: 0, detectorDays: 0 });
      expect(back.store.toast.value).toMatchObject({ kind: 'info', text: RESUME_FAILED_TEXT });
      expect(back.store.busy.value).toBe(false);
      expect(back.session.data.has(RESUME_KEY)).toBe(false);
    },
  );

  it('drops a rebuild the visitor has left: another level opened meanwhile is not disturbed', async () => {
    const live = await playedLevel(3);
    const back = reload(live);
    back.store.fromAddress(() => back.a.startLevel('one'));
    back.a.startLevel('two');
    await back.store.idle();
    expect(back.store.level.value?.id).toBe('two');
    expect(back.store.placements.value).toEqual([]);
    expect(back.store.exposure.value).toMatchObject({ day: 0, detectorDays: 0 });
    expect(back.store.toast.value).toBeNull();
    expect(back.engine.placements).toEqual([]);
  });

  it('does not write while it rebuilds, even at the last moment: leaving in the middle keeps the record whole', async () => {
    const live = await playedLevel(4);
    const record = live.session.data.get(RESUME_KEY)!;
    const back = reload(live);
    back.store.fromAddress(() => back.a.startLevel('one'));
    // the telescopes are back on screen but the counts are not yet: the visitor goes Back at once
    expect(back.store.placements.value).toHaveLength(2);
    back.a.openCampaign();
    expect(back.session.data.get(RESUME_KEY)).toBe(record);
    await back.store.idle();
    expect(back.session.data.get(RESUME_KEY)).toBe(record);
    await open(back, 'one');
    expect(back.store.exposure.value).toMatchObject({ day: 4, detectorDays: 8 });
  });

  it('does not write while it rebuilds, so a half-built state never replaces the record', async () => {
    const live = await playedLevel(4);
    const record = live.session.data.get(RESUME_KEY)!;
    const back = reload(live);
    back.store.fromAddress(() => back.a.startLevel('one'));
    back.timers.fire(); // a write comes due before the engine has answered
    expect(back.session.data.get(RESUME_KEY)).toBe(record);
    await back.store.idle();
    back.timers.fire();
    expect(stored(back)).toMatchObject({ days: 4, spent: 8 });
  });
});

// ---- the router -------------------------------------------------------------------------------

describe('which starts are answers to an address', () => {
  function rigRouter(hash: string) {
    const calls: string[] = [];
    let inside = false;
    const screen = signal<'title' | 'campaign' | 'level' | 'lab'>('title');
    const levelSignal = signal<{ id: string } | null>(null);
    const store: RouterStore = {
      screen,
      level: levelSignal,
      site: signal<{ id: string } | null>(null),
      sites: {},
      actions: {
        openTitle: () => void (screen.value = 'title'),
        openCampaign: () => void (screen.value = 'campaign'),
        startLevel: (id) => {
          calls.push(`startLevel ${id} ${inside ? 'from address' : 'on its own'}`);
          screen.value = 'level';
          levelSignal.value = { id };
        },
        startDaily: () => void calls.push('startDaily'),
        openLab: () => void calls.push('openLab'),
      },
      openShareLink: () => false,
      openChallenge: () => false,
      fromAddress<T>(run: () => T): T {
        inside = true;
        try {
          return run();
        } finally {
          inside = false;
        }
      },
    };
    const entries: { url: string; state: unknown }[] = [{ url: `/${hash}`, state: null }];
    let index = 0;
    const win: RouterWindow = {
      get location() {
        const url = entries[index]!.url;
        return { hash: url.includes('#') ? url.slice(url.indexOf('#')) : '', pathname: '/', search: '' };
      },
      history: {
        get state() {
          return entries[index]!.state;
        },
        pushState: (state, _t, url) => void entries.splice(++index, entries.length, { url, state }),
        replaceState: (state, _t, url) => void (entries[index] = { url, state }),
        go: () => {},
      },
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    return { store, win, calls };
  }

  it('is the page opened at a level\'s address (a reload), and not the visitor\'s own click', () => {
    const r = rigRouter('#level=one');
    const router = createRouter({ store: r.store, win: r.win, notify: () => {} });
    router.start();
    expect(r.calls).toEqual(['startLevel one from address']);
    // the store's own start, by a click, is not wrapped
    r.store.actions.startLevel('two');
    expect(r.calls.at(-1)).toBe('startLevel two on its own');
    router.dispose();
  });
});

// ---- the real engine --------------------------------------------------------------------------

describe('with the real engine', () => {
  /** the engine, with every wait taken out of a count (the store asks for a watchable pace) */
  const quick = () => {
    const inner = createLocalEngine();
    return new Proxy(inner, {
      get(target, key, receiver) {
        if (key === 'expose') return (days: number) => target.expose(days);
        return Reflect.get(target, key, receiver) as unknown;
      },
    });
  };
  const options = (session: FakeSession, timers: ManualTimers): StoreOptions => ({
    engine: quick(),
    levels: REAL_LEVELS,
    sites: REAL_SITES,
    daily: (iso) => dailyLevel(iso),
    storage: null,
    session,
    timers,
    today: () => '2026-12-05',
  });

  it('brings back the counts to the muon, the telescope that came later, and the detector-days (level 3)', async () => {
    const session = fakeSession();
    const timers = new ManualTimers();
    const live = createStore(options(session, timers));
    live.actions.startLevel('how-far-up');
    live.actions.addDetector('queen');
    await live.idle();
    live.actions.expose(4);
    await live.idle();
    live.actions.addDetector('gallery');
    await live.idle();
    live.actions.expose(2);
    await live.idle();
    live.actions.revealHint();
    timers.fire();
    const before = live.exposure.value!;
    expect(before.day).toBe(6);
    expect(before.detectorDays).toBe(8);
    expect(before.muons).toBeGreaterThan(0);
    expect(before.images).toHaveLength(2);

    live.dispose();
    const timers2 = new ManualTimers();
    const back = createStore(options(session, timers2));
    const started = performance.now();
    back.fromAddress(() => back.actions.startLevel('how-far-up'));
    await back.idle();
    const took = performance.now() - started;
    const after = back.exposure.value!;
    expect(after.day).toBe(before.day);
    expect(after.detectorDays).toBe(before.detectorDays);
    expect(after.muons).toBe(before.muons);
    expect(after.images.map((i) => i.detectorId)).toEqual(before.images.map((i) => i.detectorId));
    for (let i = 0; i < before.images.length; i++) {
      expect(after.images[i]!.total).toBe(before.images[i]!.total);
      expect(after.images[i]!.days).toBe(before.images[i]!.days);
      expect(Array.from(after.images[i]!.counts)).toEqual(Array.from(before.images[i]!.counts));
      expect(Array.from(after.images[i]!.expected)).toEqual(Array.from(before.images[i]!.expected));
    }
    expect(back.hintsShown.value).toBe(1);
    expect(back.toast.value?.text).toBe('Picked up where you left off: 2 telescopes, 6 days.');
    // a few days of counting is a few tens of milliseconds, not a wait
    expect(took).toBeLessThan(5000);
    back.dispose();
  });

  it('is not the same counts when the telescope that came later is put down on day 0: the start day matters', async () => {
    // the reason a record keeps each telescope's `since`
    const together = createLocalEngine();
    const level3 = REAL_LEVELS.find((l) => l.id === 'how-far-up')!;
    const site = REAL_SITES[level3.siteId];
    const pad = (id: string): Placement => {
      const p = site.pads.find((q) => q.id === id)!;
      return { id: id === 'queen' ? 'A' : 'B', padId: id, position: p.position, azimuthDeg: p.azimuthDeg, tiltDeg: p.tiltDeg, size: 'standard' as DetectorSize };
    };
    const config = { site, secrets: level3.secrets, seed: seedFrom(level3.id), weather: false, barometer: true };
    await together.configure(config);
    await together.setPlacements([pad('queen'), pad('gallery')]);
    const fromStart = await together.expose(6);
    const later = createLocalEngine();
    await later.configure(config);
    await later.setPlacements([pad('queen')]);
    await later.expose(4);
    await later.setPlacements([pad('queen'), pad('gallery')]);
    const fromDay4 = await later.expose(2);
    expect(Array.from(fromStart.images[1]!.counts)).not.toEqual(Array.from(fromDay4.images[1]!.counts));
    // A was there all six days in both
    expect(Array.from(fromStart.images[0]!.counts)).toEqual(Array.from(fromDay4.images[0]!.counts));
    together.dispose();
    later.dispose();
  });
});

// keep the unused fixtures honest
void [LEVEL_TWO, LEVEL_NOTHING, ORE, SITE];
