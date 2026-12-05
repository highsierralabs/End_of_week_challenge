// The small parts of the app shell that run without a page: the wording of events, the shell's
// own preferences, the test hook before and after the app is up, and which scene a first visit
// opens.
import { describe, expect, it } from 'vitest';
import { eventLine, layerLine } from '../../src/app/events';
import { createHook, isPoseLike, type HookParts } from '../../src/app/hook';
import { DEFAULT_PREFS, SHELL_STORAGE_KEY, parsePrefs, readPrefs, writePrefs, type PrefStorage } from '../../src/app/prefs';
import { type SimEvent } from '../../src/contracts/sim';

const NAMES: Readonly<Record<string, string>> = { earth: 'Earth', hole: 'Sagittarius A*', sun: 'The Sun' };
const nameOf = (id: string): string | null => NAMES[id] ?? null;

describe('eventLine', () => {
  it('says who fell into what', () => {
    expect(eventLine({ type: 'capture', t: 1, bodyId: 'earth', holeId: 'hole', mass: 1 }, nameOf)).toEqual({ kind: 'caption', text: 'Earth fell into Sagittarius A*.' });
  });

  it('still makes a sentence when a name is gone', () => {
    expect(eventLine({ type: 'capture', t: 1, bodyId: 'gone', holeId: 'also-gone', mass: 1 }, nameOf)?.text).toBe('A body fell into the black hole.');
    expect(eventLine({ type: 'collision', t: 1, survivorId: 'sun', absorbedId: 'gone' }, nameOf)?.text).toBe('A body merged into The Sun.');
  });

  it('keeps a stopped system on screen and warns about a refused command', () => {
    const stopped = eventLine({ type: 'system-disabled', t: 1, system: 'probe', reason: 'x is not defined' }, nameOf);
    expect(stopped?.kind).toBe('notice');
    expect(stopped?.text).toContain('"probe"');
    expect(stopped?.text).toContain('x is not defined');
    expect(eventLine({ type: 'refused', t: 1, reason: 'A scene holds at most 64 massive bodies.' }, nameOf)).toEqual({ kind: 'warning', text: 'A scene holds at most 64 massive bodies.' });
  });

  it('leaves to their own features the events those features explain', () => {
    const theirs: SimEvent[] = [
      { type: 'merger-peak', t: 1, ids: ['a', 'b'] },
      { type: 'resolve-star', t: 1, bodyId: 'sun', anchorId: 'hole' },
      { type: 'swallowed-whole', t: 1, bodyId: 'sun', holeId: 'hole' },
      { type: 'probe-lost', t: 1, bodyId: 'earth' },
    ];
    for (const event of theirs) expect(eventLine(event, nameOf)).toBeNull();
  });
});

describe('layerLine', () => {
  it('names the layer and gives the first line of the error only', () => {
    const line = layerLine('lens', new Error('shader failed\n  at line 12\n  at line 13'));
    expect(line).toContain('"lens"');
    expect(line).toContain('shader failed');
    expect(line).not.toContain('line 12');
  });

  it('copes with an error that says nothing', () => {
    expect(layerLine('bodies', '')).toBe('The "bodies" part of the picture stopped after an error and is off.');
  });
});

function memory(initial: Record<string, string> = {}): PrefStorage & { readonly data: Record<string, string> } {
  const data = { ...initial };
  return { data, getItem: (key) => data[key] ?? null, setItem: (key, value) => { data[key] = value; } };
}

describe('shell preferences', () => {
  it('start as a first visit', () => {
    expect(readPrefs(memory())).toEqual(DEFAULT_PREFS);
    expect(readPrefs(null)).toEqual(DEFAULT_PREFS);
    expect(DEFAULT_PREFS.visited).toBe(false);
  });

  it('come back as they were written', () => {
    const store = memory();
    const prefs = { visited: true, hintSeen: true, tourOffered: true, reducedMotion: true, hud: false, panels: { left: 'catalog', right: null, bottom: null } };
    expect(writePrefs(store, prefs)).toBe(true);
    expect(readPrefs(store)).toEqual(prefs);
  });

  it('take nothing on trust from storage', () => {
    expect(parsePrefs('not json')).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('[1,2]')).toEqual({ ...DEFAULT_PREFS });
    expect(parsePrefs('null')).toEqual(DEFAULT_PREFS);
    const odd = parsePrefs(JSON.stringify({ visited: 'yes', hintSeen: 1, tourOffered: 'no', hud: true, panels: { left: 7, right: 'x'.repeat(200), bottom: 'waves' }, extra: { a: 1 } }));
    expect(odd).toEqual({ visited: false, hintSeen: false, tourOffered: false, reducedMotion: false, hud: true, panels: { left: null, right: null, bottom: 'waves' } });
  });

  it('read a store written before the tour existed as not yet offered (Rev 2)', () => {
    expect(parsePrefs(JSON.stringify({ visited: true, hintSeen: true, reducedMotion: false, hud: false, panels: null })).tourOffered).toBe(false);
  });

  it('never throw when storage does', () => {
    const broken: PrefStorage = {
      getItem() { throw new Error('denied'); },
      setItem() { throw new Error('full'); },
    };
    expect(readPrefs(broken)).toEqual(DEFAULT_PREFS);
    expect(writePrefs(broken, DEFAULT_PREFS)).toBe(false);
    expect(writePrefs(null, DEFAULT_PREFS)).toBe(false);
  });

  it('use a key of their own, apart from the store\'s', () => {
    expect(SHELL_STORAGE_KEY).toBe('ergosphere.shell.v1');
  });
});

function parts(over: Partial<HookParts> = {}): HookParts {
  return {
    tier: () => 'desktop',
    time: () => 12.5,
    bodies: () => 3,
    scenario: () => 'solar-system',
    disabled: () => ['bodies'],
    open: (id) => id === 'solar-system',
    send: () => {},
    exportScene: () => Promise.reject(new Error('not in this test')),
    selfTest: () => Promise.resolve([]),
    capture: () => Promise.reject(new Error('not in this test')),
    settled: () => Promise.resolve(),
    afterAnswer: () => Promise.resolve(),
    afterFrames: () => Promise.resolve(),
    probes: { stats: () => ({ frames: 7 }), echo: (args) => args },
    ...over,
  };
}

describe('the test hook', () => {
  it('answers before the app is up, with neither ready nor error set', () => {
    const { hook } = createHook();
    expect(hook.ready).toBe(false);
    expect(hook.error).toBeNull();
    expect(hook.state()).toEqual({ stage: 'booting', webgl2: false, tier: null, t: 0, bodies: 0, scenario: null, disabled: [] });
    expect(hook.load).toBeUndefined();
  });

  it('reports a failed boot in words', () => {
    const control = createHook();
    control.fail('This browser has no WebGL2.');
    expect(control.hook.ready).toBe(false);
    expect(control.hook.error).toBe('This browser has no WebGL2.');
    expect(control.hook.state().stage).toBe('failed');
  });

  it('reads live state once attached and ready', () => {
    const control = createHook();
    control.setWebgl2(true);
    control.attach(parts());
    control.ready();
    expect(control.hook.ready).toBe(true);
    expect(control.hook.state()).toEqual({ stage: 'running', webgl2: true, tier: 'desktop', t: 12.5, bodies: 3, scenario: 'solar-system', disabled: ['bodies'] });
  });

  it('loads a scenario and waits for its picture, and rejects one that does not exist', async () => {
    const order: string[] = [];
    const control = createHook();
    control.attach(parts({
      settled: () => { order.push('settled'); return Promise.resolve(); },
      open: (id) => { order.push(`open:${id}`); return id === 'solar-system'; },
      afterAnswer: () => { order.push('drawn'); return Promise.resolve(); },
    }));
    await control.hook.load!('solar-system');
    expect(order).toEqual(['settled', 'open:solar-system', 'drawn']);
    await expect(control.hook.load!('no-such-scene')).rejects.toThrow('no-such-scene');
  });

  it('answers named probes and rejects unknown names', async () => {
    const control = createHook();
    control.attach(parts());
    await expect(control.hook.probe!('stats')).resolves.toEqual({ frames: 7 });
    await expect(control.hook.probe!('echo', { a: 1 })).resolves.toEqual({ a: 1 });
    await expect(control.hook.probe!('settle')).resolves.toBe(true);
    await expect(control.hook.probe!('frames', 3)).resolves.toBe(3);
    await expect(control.hook.probe!('nonsense')).rejects.toThrow('nonsense');
    await expect(control.hook.probe!('constructor')).rejects.toThrow('constructor');
  });
});

describe('isPoseLike', () => {
  it('knows a pose from anything else', () => {
    expect(isPoseLike({ rig: 'orbit', target: null, offset: [0, 0, 0], distance: 10, orientation: [0, 0, 0, 1], fovY: 0.8 })).toBe(true);
    expect(isPoseLike({ rig: 'orbit', target: 'earth', offset: [0, 0, 0], distance: 10, orientation: [0, 0, 0, 1], fovY: 0.8 })).toBe(true);
    expect(isPoseLike({ rig: 'orbit', target: 3, offset: [0, 0, 0], distance: 10, orientation: [0, 0, 0, 1], fovY: 0.8 })).toBe(false);
    expect(isPoseLike({ rig: 'orbit', target: null, offset: [0, 0], distance: 10, orientation: [0, 0, 0, 1], fovY: 0.8 })).toBe(false);
    expect(isPoseLike(null)).toBe(false);
    expect(isPoseLike('orbit')).toBe(false);
  });
});
