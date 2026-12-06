// The accessibility pass and the fourth visitor-QA pass (plan T05, "Accessibility"): a score that does not
// describe a right find is not shown as "counts say no", the readout lists every labelled patch, the live
// region forgets a result that is gone, a link box selects itself with a range (iOS), a saved picture's
// address outlives a slow viewer, and the level screen has landmarks and a way past the field book.
import { readFileSync } from 'node:fs';
import { h, render } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DetectorImage, Peak, Placement } from '../../src/contracts';
import { createStore, type MuonStore } from '../../src/game/store';
import type { App as AppComponent } from '../../src/ui/App';
import { selectText } from '../../src/ui/focus';
import { pageEnv, URL_LIFETIME_MS } from '../../src/ui/savepic';
import { rig, type Rig } from '../game/fixtures';
import { button, elements, find, hasClass, install, later, type FakeElement } from './fakedom';

let env: ReturnType<typeof install>;
let App: typeof AppComponent;

beforeEach(async () => {
  env = install();
  ({ App } = await import('../../src/ui/App'));
});

afterEach(() => env.restore());

interface Mounted { root: FakeElement; store: MuonStore; rig: Rig }

async function mount(): Promise<Mounted> {
  (globalThis as Record<string, unknown>).matchMedia = (query: string) => ({
    matches: query.includes('prefers-reduced-motion'), addEventListener() {}, removeEventListener() {},
  });
  const r = rig();
  const store = createStore(r.deps);
  const root = env.document.createElement('div') as unknown as FakeElement;
  render(h(App, { store }), root as unknown as HTMLElement);
  await later();
  return { root, store, rig: r };
}

const words = (m: Mounted): string => m.root.textContent;

async function dug(m: Mounted, sigma: number, center: [number, number, number]): Promise<void> {
  m.rig.engine.hypothesisSigma = sigma;
  m.store.actions.startLevel('one');
  await m.store.idle();
  m.store.actions.addDetector('p1');
  m.store.actions.expose(2);
  await m.store.idle();
  m.store.actions.submit({ kind: 'sphere', center, radiusM: 2.5, sign: 'void' });
  await m.store.idle();
  await later();
}

describe('"Your evidence" on the result card', () => {
  it('is the score and its words when the score is zero or more', async () => {
    const m = await mount();
    await dug(m, 5, [4, 9, -3]);
    expect(words(m)).toContain('Your evidence');
    expect(words(m)).toContain('strong evidence');
  });

  it('never says "counts say no" beside a right find: it says the marker was a ball of that radius', async () => {
    const m = await mount();
    await dug(m, -12.9, [4, 9, -3]);
    expect(m.store.result.value?.correct).toBe(true);
    const text = words(m);
    expect(text).not.toContain('counts say no');
    expect(text).not.toContain('Your evidence');
    expect(text).toContain('Your marker was a ball of radius 2.5 m');
    expect(text).toContain('the counts judge a ball, not your find');
    // the number is kept, as the secondary tooltip
    const note = find(m.root, (e) => hasClass(e, 'result-evidence'))!;
    expect(note.attributes.title).toContain('12.9');
  });

  it('says plainly that a wrong ball fits worse than nothing', async () => {
    const m = await mount();
    await dug(m, -3, [-9, 5, 9]);
    expect(m.store.result.value?.correct).toBe(false);
    const text = words(m);
    expect(text).not.toContain('counts say no');
    expect(text).toContain('Your marker was a ball of radius 2.5 m');
    expect(text).toContain('worse than they fit nothing there');
  });
});

describe('the readout under the picture', () => {
  it('lists every patch the picture labels, strongest first', async () => {
    const { Readout } = await import('../../src/ui/Radiograph');
    const fill = (v: number): Float32Array => new Float32Array(16).fill(v);
    const image = {
      detectorId: 'A', bins: 4, uMax: 1.25, days: 5, total: 5000,
      counts: fill(50), expected: fill(50), sigma: fill(0), opacity: fill(50), impliedOpacity: fill(50),
    } as unknown as DetectorImage;
    const placement = { id: 'A', padId: 'p1', position: [0, 0.2, 0], azimuthDeg: 90, tiltDeg: 0, size: 'standard' } as unknown as Placement;
    const peaks = [20.5, 18.4, 11.2].map((sigma, i) => ({
      detectorId: 'A', sigma, sign: 1, u: 0.1 * i, v: 0.1, direction: [0, 1, 0], origin: [0, 0, 0],
    })) as unknown as Peak[];
    const root = env.document.createElement('div') as unknown as FakeElement;
    render(h(Readout, { image, placement, cursor: null, peaks, density: 2.2, rock: 'limestone' }), root as unknown as HTMLElement);
    await later();
    const items = elements(root).filter((e) => e.localName === 'li');
    expect(items).toHaveLength(3);
    expect(items.map((e) => /([+-−]?[\d.]+)σ/.exec(e.textContent)?.[1])).toEqual(['+20.5', '+18.4', '+11.2']);
  });
});

describe('the live region', () => {
  it('forgets the result once the card is gone (Try again)', async () => {
    const m = await mount();
    await dug(m, 5, [4, 9, -3]);
    const status = (): string => find(m.root, (e) => hasClass(e, 'sr-only') && e.attributes.role === 'status')!.textContent;
    expect(status()).toContain('Result:');
    m.store.actions.retry();
    await m.store.idle();
    await later();
    expect(status()).not.toContain('Result:');
    expect(status()).toBe('');
  });
});

describe('the level screen', () => {
  it('is one main landmark with labelled regions inside it, and two buttons that jump past the field book', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    await later();
    const mains = elements(m.root).filter((e) => e.localName === 'main');
    expect(mains).toHaveLength(1);
    const labelled = elements(m.root).filter((e) => e.localName === 'section' && e.attributes['aria-label']).map((e) => e.attributes['aria-label']);
    expect(labelled).toEqual(expect.arrayContaining(['Field book', 'Instruments']));
    expect(elements(m.root).some((e) => e.localName === 'aside')).toBe(false);
    expect(button(m.root, 'Jump to the radiograph')).not.toBeNull();
    expect(button(m.root, 'Jump to your answer')).not.toBeNull();
  });
});

describe('selecting a link on iOS', () => {
  it('asks for a selection range as well as select()', () => {
    const calls: string[] = [];
    const input = {
      value: 'https://example.invalid/#lab=abc',
      select: () => calls.push('select'),
      setSelectionRange: (a: number, b: number) => calls.push(`range ${a}-${b}`),
    } as unknown as HTMLInputElement;
    selectText(input);
    expect(calls).toEqual(['select', 'range 0-32']);
    // a field with no setSelectionRange, or none at all, is left alone
    expect(() => selectText({ value: 'x', select() {} } as unknown as HTMLInputElement)).not.toThrow();
    expect(() => selectText(null)).not.toThrow();
  });
});

describe('the address of a saved picture', () => {
  it('stays valid for a minute (a slow iOS viewer), and goes at once when the page is left', () => {
    vi.useFakeTimers();
    const revoked: string[] = [];
    const listeners = new Map<string, () => void>();
    const g = globalThis as Record<string, unknown>;
    const saved = { URL: g.URL, add: g.addEventListener, remove: g.removeEventListener };
    g.URL = Object.assign(function URLStub() {}, {
      createObjectURL: () => `blob:${revoked.length}`,
      revokeObjectURL: (u: string) => void revoked.push(u),
    });
    g.addEventListener = (type: string, fn: () => void) => void listeners.set(type, fn);
    g.removeEventListener = (type: string) => void listeners.delete(type);
    const link = { click() {}, remove() {}, style: {} as Record<string, string> };
    const saved2 = g.document;
    g.document = { createElement: () => link, body: { appendChild: () => undefined } };
    try {
      expect(URL_LIFETIME_MS).toBeGreaterThanOrEqual(60_000);
      pageEnv.download(new Blob(['x']), 'a.png');
      vi.advanceTimersByTime(2_500);
      expect(revoked).toEqual([]);
      vi.advanceTimersByTime(URL_LIFETIME_MS);
      expect(revoked).toEqual(['blob:0']);
      // and a second one, released by leaving the page
      pageEnv.download(new Blob(['y']), 'b.png');
      listeners.get('pagehide')?.();
      expect(revoked).toHaveLength(2);
    } finally {
      g.document = saved2;
      g.URL = saved.URL;
      g.addEventListener = saved.add;
      g.removeEventListener = saved.remove;
      vi.useRealTimers();
    }
  });
});

describe('what the style sheets promise (a plain read; scripts/axe.mjs measures the real thing)', () => {
  const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');
  const ui = read('../../src/ui/styles.css');
  const tour = read('../../src/tour/tour.css');
  const pages = read('../../src/pages/pages.css');

  it('lets the last stop of the tour wrap its three buttons instead of running off a 296 px card', () => {
    expect(/\.tour-card\.is-last \.tour-actions\s*\{[^}]*flex-wrap:\s*wrap/.test(tour)).toBe(true);
  });

  it('gives the 3D view a ring of its own (the scene sets outline: none inline) and honours more contrast and forced colors', () => {
    expect(/#stage:focus-visible\s*\{[^}]*outline:[^;]*!important/.test(ui)).toBe(true);
    expect(ui).toMatch(/@media \(prefers-contrast: more\)/);
    expect(ui).toMatch(/@media \(forced-colors: active\)/);
    expect(pages).toMatch(/@media \(forced-colors: active\)/);
  });

  it('makes the sheet the one box that scrolls on a phone, so the dig bar can stick to its foot', () => {
    expect(/\.is-compact \.result, \.is-compact \.claim\.marking[^{]*\{[^}]*overflow:\s*visible/.test(ui)).toBe(true);
    expect(/\.is-compact \.claim-foot\s*\{[^}]*bottom:\s*0;/.test(ui)).toBe(true);
  });

  it("keeps the title's words on a shade of at least 0.7 where they end", () => {
    const rule = /\.title-screen::before\s*\{([^}]*)\}/.exec(ui)![1]!;
    const stops = [...rule.matchAll(/rgba\(\d+, \d+, \d+, ([\d.]+)\) ([\d.]+)%/g)].map((m) => [Number(m[2]), Number(m[1])] as const);
    const at = (pct: number): number => stops.filter(([p]) => p <= pct).at(-1)![1];
    expect(at(66)).toBeGreaterThanOrEqual(0.7);
  });
});

