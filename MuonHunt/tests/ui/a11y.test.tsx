// What a keyboard or screen-reader visitor meets: names for the sliders, a real focus trap, focus that
// follows the interface from one control to its successor, calm live regions, and honest feedback.
import { h, render } from 'preact';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createStore, type MuonStore } from '../../src/game/store';
import type { App as AppComponent } from '../../src/ui/App';
import { level, rig, type Rig } from '../game/fixtures';
import { button, elements, find, focused, hasClass, install, later, pressKey, type FakeElement } from './fakedom';

let env: ReturnType<typeof install>;
let App: typeof AppComponent;
let COMPACT_QUERY: string;
let SIDE_QUERY: string;

beforeEach(async () => {
  env = install();
  ({ App, COMPACT_QUERY, SIDE_QUERY } = await import('../../src/ui/App'));
});

afterEach(() => env.restore());

interface Mounted { root: FakeElement; store: MuonStore; rig: Rig }

async function mount(patch: Parameters<typeof rig>[0] = {}): Promise<Mounted> {
  (globalThis as Record<string, unknown>).matchMedia = (query: string) => ({
    matches: query.includes('prefers-reduced-motion'), addEventListener() {}, removeEventListener() {},
  });
  const r = rig(patch);
  const store = createStore(r.deps);
  const root = env.document.createElement('div') as unknown as FakeElement;
  render(h(App, { store }), root as unknown as HTMLElement);
  await later();
  return { root, store, rig: r };
}

const words = (m: Mounted): string => m.root.textContent;
const press = async (m: Mounted, label: string | RegExp): Promise<void> => {
  const b = button(m.root, label);
  expect(b, `button "${String(label)}"`).not.toBeNull();
  b!.fire('click');
  await later();
};
// the marker's sliders: the time machine's slider under the radiograph is another control (see timemachine.test.tsx)
const ranges = (m: Mounted): FakeElement[] =>
  elements(m.root).filter((e) => e.localName === 'input' && e.attributes.type === 'range' && !hasClass(e, 'time-slider'));

async function marking(m: Mounted): Promise<void> {
  m.store.actions.startLevel('one');
  await m.store.idle();
  m.store.actions.addDetector('p1');
  m.store.actions.expose(2);
  await m.store.idle();
  m.store.actions.startClaim();
  m.store.actions.updateClaim({ center: [0, 9, 0] });
  await m.store.idle();
  await later();
}

describe('sliders', () => {
  it('are named by their label, not by the number beside them, and read their value in words', async () => {
    const m = await mount();
    await marking(m);
    const found = ranges(m);
    expect(found.length).toBeGreaterThanOrEqual(4);
    const names = found.map((input) => {
      const id = input.attributes['aria-labelledby'];
      const label = find(m.root, (e) => e.attributes.id === id);
      expect(label, 'the label an input names').not.toBeNull();
      expect(label!.localName).toBe('label');
      expect(label!.attributes.for).toBe(input.attributes.id);
      return label!.textContent;
    });
    expect(names).toEqual(expect.arrayContaining(['East', 'North', 'Height', 'Size (radius)']));
    const east = found[0]!;
    expect(east.attributes['aria-valuetext']).toBe('0 m (middle)');
    const height = found.find((i) => i.attributes['aria-valuetext']?.includes('above ground'));
    expect(height?.attributes['aria-valuetext']).toBe('9.0 m above ground');
    // the number beside the input is not read out twice
    const output = elements(m.root).find((e) => e.localName === 'output');
    expect(output?.attributes['aria-hidden']).toBe('true');
  });

  it('move by a coarse step with an arrow key and a fine one with Shift', async () => {
    const m = await mount();
    await marking(m);
    const east = ranges(m)[0]!;
    // a key press is followed by a draw before the next one, as in a browser
    const key = async (init: Record<string, unknown>): Promise<void> => {
      east.fire('keydown', init);
      await m.store.idle();
      await later(20);
    };
    await key({ key: 'ArrowRight' });
    // the fixture site has 1 m voxels: one arrow key is a meter, not a tenth of one
    expect(m.store.claim.value?.center[0]).toBeCloseTo(1);
    await key({ key: 'ArrowRight', shiftKey: true });
    expect(m.store.claim.value?.center[0]).toBeCloseTo(1.1);
    await key({ key: 'ArrowLeft' });
    expect(m.store.claim.value?.center[0]).toBeCloseTo(0.1);
  });
});

describe('dialogs', () => {
  it('keep Tab and Shift+Tab inside, and give focus back on closing', async () => {
    const m = await mount();
    const opener = button(m.root, 'How it works')!;
    expect(opener).not.toBeNull();
    opener.focus();
    opener.fire('click');
    await later();
    const dialog = find(m.root, (e) => e.attributes.role === 'dialog')!;
    expect(dialog).not.toBeNull();
    // focus starts inside, on the way out
    expect(dialog.contains(focused())).toBe(true);
    expect(focused()?.textContent).toContain('Got it');

    const inside = dialog.querySelectorAll('a[href], button:not([disabled])');
    const last = inside[inside.length - 1]!;
    const first = inside[0]!;
    last.focus();
    const forward = pressKey('Tab');
    expect(forward.defaultPrevented).toBe(true);
    expect(focused()).toBe(first);
    const back = pressKey('Tab', { shiftKey: true });
    expect(back.defaultPrevented).toBe(true);
    expect(focused()).toBe(last);
    // a Tab in the middle is left to the browser
    inside[1]!.focus();
    expect(pressKey('Tab').defaultPrevented).toBe(false);

    await press(m, 'Got it');
    await later(30);
    expect(find(m.root, (e) => e.attributes.role === 'dialog')).toBeNull();
    expect(focused()).toBe(opener);
  });

  it('bring focus back inside when it has strayed, and the large radiographs trap it too', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    m.store.actions.addDetector('p1');
    m.store.actions.expose(1);
    await m.store.idle();
    await later();
    await press(m, /Show the pictures large/);
    const dialog = find(m.root, (e) => e.attributes.role === 'dialog')!;
    expect(dialog.attributes['aria-label']).toBe('Radiographs, large');
    const outside = button(m.root, 'Expeditions')!;
    // focus that has strayed (the interface behind the dialog is inert, so it cannot be focused: the page can only
    // be left with it, by a click on the backdrop or the browser's own focus ring)
    (env.document as { activeElement: unknown }).activeElement = outside;
    expect(dialog.contains(focused())).toBe(false);
    const e = pressKey('Tab');
    expect(e.defaultPrevented).toBe(true);
    expect(dialog.contains(focused())).toBe(true);
  });
});

describe('the sound button', () => {
  it('keeps one name and a pressed state, rather than a name that flips with the state', async () => {
    const m = await mount();
    const get = (): FakeElement => find(m.root, (e) => e.localName === 'button' && e.attributes['aria-label'] === 'Sound')!;
    expect(get().attributes['aria-pressed']).toBe('true');
    expect(get().attributes.title).toContain('Sound is on');
    get().fire('click');
    await later();
    expect(get().attributes['aria-label']).toBe('Sound');
    expect(get().attributes['aria-pressed']).toBe('false');
    expect(get().attributes.title).toContain('Sound is off');
  });
});

describe('focus and titles', () => {
  it('sets the page title for each screen', async () => {
    const m = await mount();
    expect(env.document.title).toBe('Muon Hunt');
    m.store.actions.openCampaign();
    await later();
    expect(env.document.title).toBe('Muon Hunt: Expeditions');
    m.store.actions.startLevel('one');
    await later();
    expect(env.document.title).toBe('Muon Hunt: One');
    m.store.actions.openLab('block');
    await later();
    expect(env.document.title).toBe('Muon Hunt: The lab');
  });

  it('moves focus to the new screen\'s heading', async () => {
    const m = await mount();
    await press(m, 'Campaign');
    await later(30);
    expect(focused()?.localName).toBe('h1');
    expect(focused()?.textContent).toBe('Expeditions');
    await press(m, 'One');
    await later(30);
    expect(focused()?.localName).toBe('h1');
    expect(focused()?.textContent).toBe('One');
  });

  it('follows a telescope placed from a chip to its card, instead of dropping to the page', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    await later();
    const chip = button(m.root, 'Hall, middle')!;
    chip.focus();
    chip.fire('click');
    await m.store.idle();
    await later(30);
    expect(focused()).not.toBeNull();
    expect(hasClass(focused()!, 'scope-head')).toBe(true);
  });

  it('keeps focus on a count button when counting starts, and lets the same button stop it', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    m.store.actions.addDetector('p1');
    await m.store.idle();
    await later();
    m.rig.engine.manual = true;
    const week = button(m.root, '1 week')!;
    week.focus();
    week.fire('click');
    await later(30);
    expect(m.store.running.value).toBe(true);
    // not disabled (a disabled button drops focus): marked as unavailable instead
    expect(focused()).toBe(week);
    expect(week.attributes.disabled).toBeUndefined();
    expect(week.attributes['aria-disabled']).toBe('true');
    // pressing it again does nothing
    week.fire('click');
    expect(m.rig.engine.calls.filter((c) => c.name === 'expose')).toHaveLength(1);
    // Run is the Stop button while counting: one element, so focus can stay on it
    const run = find(m.root, (e) => e.localName === 'button' && e.textContent.includes('Stop'))!;
    expect(run).not.toBeNull();
    run.fire('click');
    await m.store.idle();
    await later(30);
    expect(m.store.running.value).toBe(false);
  });

  it('puts focus on the marker\'s first slider when it opens, and back on "Mark a find" when it is cancelled', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    m.store.actions.addDetector('p1');
    m.store.actions.expose(2);
    await m.store.idle();
    await later();
    await press(m, 'Mark a find');
    await later(30);
    expect(focused()?.attributes.type).toBe('range');
    await press(m, /Cancel the marker/);
    await later(30);
    expect(focused()?.textContent).toContain('Mark a find');
  });
});

describe('live regions', () => {
  it('do not talk through a count: only milestones are announced', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    await later();
    const status = (): string => find(m.root, (e) => hasClass(e, 'sr-only'))!.textContent;
    m.store.actions.addDetector('p1');
    await m.store.idle();
    await later();
    expect(status()).toBe('Telescope A placed on Hall, middle.');
    // the numbers on screen change as it counts; none of those places is a live region
    m.store.actions.expose(5);
    await m.store.idle();
    await later();
    expect(status()).toContain('Counting finished at day 5');
    const lives = elements(m.root).filter((e) => 'aria-live' in e.attributes && !hasClass(e, 'sr-only'));
    for (const el of lives) {
      expect(hasClass(el, 'dock-stats'), 'the running count').toBe(false);
      expect(hasClass(el, 'dock-line'), 'the running count').toBe(false);
      expect(hasClass(el, 'guide'), 'the guide').toBe(false);
    }
    // the readout speaks only when the keyboard moves its cursor
    expect(find(m.root, (e) => hasClass(e, 'readout'))?.attributes['aria-live']).toBe('off');
  });

  it('say a result once, in words', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    m.store.actions.addDetector('p1');
    m.store.actions.expose(2);
    await m.store.idle();
    m.store.actions.submit({ kind: 'sphere', center: [-8, 5, 8], radiusM: 2, sign: 'void' });
    await m.store.idle();
    await later();
    const status = find(m.root, (e) => hasClass(e, 'sr-only'))!.textContent;
    expect(status).toContain('Result: not this time.');
    expect(status).toContain('Not there');
  });
});

describe('what is said and shown', () => {
  it('explains Run next to its button, and spells "1 detector-day"', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    m.store.actions.addDetector('p1');
    await m.store.idle();
    await later();
    expect(words(m)).toContain('about 10 days a second');
    expect(words(m)).toContain('until you press Stop');
    m.store.actions.expose(1);
    await m.store.idle();
    await later();
    expect(words(m)).toContain('1 detector-day used');
    expect(words(m)).not.toContain('1 detector-days');
  });

  it('says how a tilted telescope\'s picture is oriented', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    // the second pad of the fixture leans 10 degrees
    m.store.actions.addDetector('p2');
    await m.store.idle();
    await later();
    expect(words(m)).toContain('Leans 10° from straight up, so the middle of the picture looks');
    expect(words(m)).toContain('The top of the picture is toward');
    // a telescope looking straight up has nothing to add: north is at the top, as the letters say
    m.store.actions.removeDetector('A');
    m.store.actions.addDetector('p1');
    await m.store.idle();
    await later();
    expect(words(m)).not.toContain('leans');
  });

  it('does not say the level\'s name twice', async () => {
    const m = await mount({ levels: [level({ id: 'same', title: 'Test rock', order: 1 })] });
    m.store.actions.startLevel('same');
    await later();
    const eyebrow = find(m.root, (e) => hasClass(e, 'eyebrow') && e.textContent.startsWith('Expedition'))!;
    expect(eyebrow.textContent).toBe('Expedition 1 of 1');
    // and the list of expeditions says what the place is, not its name again
    m.store.actions.openCampaign();
    await later();
    const row = find(m.root, (e) => hasClass(e, 'expedition-text'))!;
    expect(row.textContent).toContain('A box of rock.');
    expect(row.textContent.match(/Test rock/g)).toHaveLength(1);
  });

  it('tells the visitor to press Ctrl+C when the link cannot be copied by the page', async () => {
    const m = await mount();
    m.store.actions.openLab('block');
    await m.store.idle();
    await later();
    await press(m, 'Make a share link');
    const input = find(m.root, (e) => e.localName === 'input' && e.attributes['aria-label'] === 'Share link');
    expect(input?.attributes.value).toContain('#lab=');
    await press(m, 'Copy');
    expect(words(m)).toContain('press Ctrl+C');
    expect(words(m)).not.toContain('Copied to the clipboard');
  });
});

describe('the layout threshold', () => {
  it('moves to the sheet layout when the scene between the panels would be under about 420 px', () => {
    // 296 px of field book + 360 px of instruments + four 12 px gaps leave 1120 - 704 = 416 px
    expect(COMPACT_QUERY).toBe('(max-width: 1119px), (max-height: 499px)');
    expect(SIDE_QUERY).toContain('(min-width: 760px) and (max-width: 1119px)');
  });
});
