// QA3 findings about what the page says: the run status, the stale live region, the briefing button.
import { h, render } from 'preact';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createStore, type MuonStore } from '../../src/game/store';
import type { App as AppComponent } from '../../src/ui/App';
import { FOUR_SIGMA_LONG, FOUR_SIGMA_SHORT } from '../../src/ui/words';
import { rig, type Rig } from '../game/fixtures';
import { button, elements, find, FakeElement, hasClass, install, later } from './fakedom';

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
const status = (m: Mounted): string => find(m.root, (e) => hasClass(e, 'sr-only') && e.attributes.role === 'status')?.textContent ?? '';

describe('one status while counting', () => {
  it('says the plan of the run, not a second day number beside "Day 57"', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    m.store.actions.addDetector('p1');
    await m.store.idle();
    m.store.actions.expose(5);
    await m.store.idle();
    m.rig.engine.manual = true;
    button(m.root, '1 week')!.fire('click');
    await later(60);
    const text = words(m);
    expect(text).toContain('Counting 7 more days');
    expect(text).toContain('Day 5');
    // no "day 2 of 7" or "day 26 of up to 365" beside it
    // (the time machine's own "Show day 5 of 5" is the live picture's days, the same number)
    expect(text.replace(/Show day \d+ of \d+/g, '')).not.toMatch(/day \d+ of (up to )?\d+/i);
    m.rig.engine.finish();
    await m.store.idle();
    await later();
    button(m.root, 'Run')!.fire('click');
    await later(60);
    expect(words(m)).toContain('Runs on until you press Stop, or for up to 365 more days');
    expect(words(m)).not.toMatch(/of up to 365/);
    m.rig.engine.finish();
    await m.store.idle();
  });
});

describe('the live region', () => {
  it('does not carry "Counting finished" to the title or the next screen', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    m.store.actions.addDetector('p1');
    await m.store.idle();
    m.store.actions.expose(5);
    await m.store.idle();
    await later();
    expect(status(m)).toContain('Counting finished at day 5');
    m.store.actions.openTitle();
    await later();
    expect(status(m)).toBe('');
    expect(words(m)).not.toContain('Counting finished');
    // nor onto another level, where the telescope and the count are another's
    m.store.actions.startLevel('one');
    await m.store.idle();
    m.store.actions.addDetector('p1');
    await m.store.idle();
    m.store.actions.expose(2);
    await m.store.idle();
    await later();
    expect(status(m)).toContain('Counting finished at day 2');
    m.store.actions.startLevel('two');
    await m.store.idle();
    await later();
    expect(status(m)).toBe('');
  });
});

describe('the briefing button', () => {
  function sized(scrollHeight: number, clientHeight: number): () => void {
    const proto = FakeElement.prototype as unknown as Record<string, unknown>;
    Object.defineProperty(proto, 'scrollHeight', { get: () => scrollHeight, configurable: true });
    Object.defineProperty(proto, 'clientHeight', { get: () => clientHeight, configurable: true });
    return () => {
      delete proto.scrollHeight;
      delete proto.clientHeight;
    };
  }

  it('is offered whenever the text overflows its box (the card says so), and not when it fits', async () => {
    const undo = sized(900, 300);
    try {
      const m = await mount();
      m.store.actions.startLevel('one');
      await m.store.idle();
      await later();
      const card = find(m.root, (e) => hasClass(e, 'briefing-card'))!;
      expect(card.className).toContain('has-more');
      expect(button(m.root, 'Read the whole briefing')).not.toBeNull();
      button(m.root, 'Read the whole briefing')!.fire('click');
      await later();
      expect(find(m.root, (e) => hasClass(e, 'briefing-card'))!.className).toContain('is-open');
      expect(button(m.root, 'Show less')).not.toBeNull();
    } finally {
      undo();
    }
    const undoFits = sized(250, 300);
    try {
      const m = await mount();
      m.store.actions.startLevel('one');
      await m.store.idle();
      await later();
      expect(find(m.root, (e) => hasClass(e, 'briefing-card'))!.className).not.toContain('has-more');
    } finally {
      undoFits();
    }
  });
});

describe('what the Excess picture says about 4 sigma', () => {
  it('is worth a look, not a real signal', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    m.store.actions.addDetector('p1');
    await m.store.idle();
    m.store.actions.expose(3);
    await m.store.idle();
    await later();
    const text = words(m);
    expect(text).toContain(FOUR_SIGMA_SHORT);
    expect(text).not.toContain('real signal');
    const note = elements(m.root).find((e) => hasClass(e, 'mode-note'))!;
    expect(note.attributes.title).toBe(FOUR_SIGMA_LONG);
    expect(FOUR_SIGMA_LONG).toContain('about one run in five');
    expect(FOUR_SIGMA_LONG).toContain('keeps growing as you count');
  });
});
