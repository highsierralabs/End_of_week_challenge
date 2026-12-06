// The whole interface, rendered by Preact into a fake DOM, driven through a real store with a fake
// engine: every screen renders without throwing, the words are there, and the buttons act.
import { h, render } from 'preact';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createStore, type MuonStore } from '../../src/game/store';
import type { App as AppComponent } from '../../src/ui/App';
import { rig, type Rig } from '../game/fixtures';
import { button, buttonExact, elements, find, hasClass, install, later, type FakeElement } from './fakedom';

let env: ReturnType<typeof install>;
let App: typeof AppComponent;

beforeEach(async () => {
  env = install();
  ({ App } = await import('../../src/ui/App'));
});

afterEach(() => env.restore());

interface Mounted { root: FakeElement; store: MuonStore; rig: Rig; insets: unknown[] }

async function mount(compact = false, reducedMotion = true): Promise<Mounted> {
  (globalThis as Record<string, unknown>).matchMedia = (query: string) => ({
    matches: (compact && query.startsWith('(max-width')) || (reducedMotion && query.includes('prefers-reduced-motion')),
    addEventListener() {},
    removeEventListener() {},
  });
  const r = rig();
  const store = createStore(r.deps);
  const root = env.document.createElement('div') as unknown as FakeElement;
  const insets: unknown[] = [];
  render(h(App, { store, onInsets: (i) => insets.push(i) }), root as unknown as HTMLElement);
  await later();
  return { root, store, rig: r, insets };
}

const words = (m: Mounted): string => m.root.textContent;
const click = async (el: FakeElement | null, label: string): Promise<void> => {
  expect(el, `button "${label}"`).not.toBeNull();
  el!.fire('click');
  await later();
};
const press = async (m: Mounted, label: string | RegExp): Promise<void> => click(button(m.root, label), String(label));

describe.each([['desktop', false], ['phone', true]])('%s layout', (_name, compact) => {
  it('draws the title screen with every way in', async () => {
    const m = await mount(compact);
    const text = words(m);
    expect(text).toContain('Muon Hunt');
    for (const label of ['Campaign', 'Daily hunt', 'Lab', 'Tour']) expect(text).toContain(label);
    expect(find(m.root, (e) => e.localName === 'a' && e.attributes.href === './sky.html')).not.toBeNull();
    expect(find(m.root, (e) => e.localName === 'a' && e.attributes.href === './validation.html')).not.toBeNull();
    // the part of the window the title covers is named for the scene
    expect(find(m.root, (e) => 'data-inset' in e.attributes)).not.toBeNull();
  });

  it('lists the expeditions, with stars, and starts one', async () => {
    const m = await mount(compact);
    await press(m, 'Campaign');
    expect(m.store.screen.value).toBe('campaign');
    for (const title of ['One', 'Two', 'Nothing', 'Choose', 'Daily hunt']) expect(words(m)).toContain(title);
    expect(elements(m.root).filter((e) => hasClass(e, 'expedition'))).toHaveLength(5);
    await press(m, 'Two');
    expect(m.store.level.value?.id).toBe('two');
  });

  it('draws a level: goal, briefing, telescope tray, counting, claim bar', async () => {
    const m = await mount(compact);
    m.store.actions.startLevel('one');
    await m.store.idle();
    await later();
    const text = words(m);
    expect(text).toContain('Find the room.');
    expect(text).toContain('Look.');
    expect(text).toContain('Place a telescope');
    // the next step is spelled out, and the pads are offered by name
    if (compact) await press(m, /Telescopes/);
    expect(words(m)).toContain('Hall, middle');
    expect(words(m)).toContain('Hall, east');
    expect(words(m)).not.toContain('Yard');
    expect(find(m.root, (e) => 'data-inset' in e.attributes)).not.toBeNull();
  });

  it('places a telescope, counts, shows the picture, and marks and digs', async () => {
    const m = await mount(compact);
    m.store.actions.startLevel('one');
    await m.store.idle();
    if (compact) await press(m, /Telescopes/);
    await press(m, 'Hall, middle');
    await m.store.idle();
    expect(m.store.placements.value).toHaveLength(1);

    await press(m, '1 week');
    await m.store.idle();
    await later();
    expect(m.store.exposure.value?.day).toBe(7);
    expect(words(m)).toContain('7 days');

    if (compact) await press(m, /Dig/);
    await press(m, 'Mark a find');
    expect(m.store.claim.value).not.toBeNull();
    expect(words(m)).toContain('Your marker');
    // the kind switch is explained where it is: it follows the color of the patch
    expect(words(m)).toContain('Pick the kind that matches the patch you are marking: cyan is Empty space, magenta is Something dense.');
    expect(words(m)).toContain('East');
    expect(words(m)).toContain('North');
    expect(words(m)).toContain('Height');
    await press(m, 'Dig here');
    await m.store.idle();
    await later();
    expect(m.store.result.value).not.toBeNull();
    expect(words(m)).toMatch(/Not this time|Found it|Spot on/);
    expect(words(m)).toContain('What this shows');

    // the result can be put away, and the level goes on or restarts
    await press(m, /Look around/);
    expect(m.store.result.value).toBeNull();
    expect(words(m)).toContain('The stone is open');
    await press(m, 'Try again');
    await m.store.idle();
    expect(m.store.placements.value).toEqual([]);
  });

  it('asks a question and takes an answer', async () => {
    const m = await mount(compact);
    m.store.actions.startLevel('choose');
    await m.store.idle();
    m.store.actions.addDetector('p1');
    m.store.actions.expose(2);
    await m.store.idle();
    await later();
    if (compact) await press(m, /Dig/);
    expect(words(m)).toContain('Which?');
    await click(buttonExact(m.root, 'B'), 'B');
    await press(m, 'Answer');
    await m.store.idle();
    expect(m.store.result.value?.correct).toBe(true);
  });

  it('draws the lab with its editor and a share link', async () => {
    const m = await mount(compact);
    m.store.actions.openLab('block');
    await m.store.idle();
    await later();
    const text = words(m);
    expect(text).toMatch(/The lab|Test rock/);
    expect(text).toContain('Surprise me');
    await press(m, 'Surprise me');
    await m.store.idle();
    await later();
    expect(m.store.lab.value.secrets).toHaveLength(1);
    expect(words(m)).toContain('1 hidden thing');
    await press(m, 'Give up and reveal');
    await later();
    expect(m.store.lab.value.revealed).toBe(true);
    expect(words(m)).toContain('Make a share link');
    await press(m, 'Make a share link');
    const input = find(m.root, (e) => e.localName === 'input' && String(e.attributes['aria-label']).includes('Share link'));
    expect(input?.attributes.value).toContain('#lab=');
  });

  it('opens and closes "How it works" from the title', async () => {
    const m = await mount(compact);
    await press(m, 'How it works');
    expect(words(m)).toContain('Muons rain down');
    expect(words(m)).toContain('Rock stops some');
    expect(words(m)).toContain('Count, and the picture forms');
    expect(find(m.root, (e) => e.attributes.role === 'dialog')).not.toBeNull();
    await press(m, 'Got it');
    expect(find(m.root, (e) => e.attributes.role === 'dialog')).toBeNull();
  });

  it('shows an engine error as a message, not a blank page', async () => {
    const m = await mount(compact);
    m.store.actions.startLevel('one');
    await m.store.idle();
    m.rig.engine.fail = 'the counter broke';
    m.store.actions.addDetector('p1');
    await m.store.idle();
    await later();
    expect(words(m)).toContain('the counter broke');
    await press(m, 'Dismiss');
    expect(words(m)).not.toContain('the counter broke');
  });
});

describe('the result after a dig', () => {
  async function dug(reducedMotion: boolean, center: [number, number, number]): Promise<Mounted> {
    const m = await mount(false, reducedMotion);
    m.store.actions.startLevel('one');
    await m.store.idle();
    m.store.actions.addDetector('p1');
    m.store.actions.expose(2);
    await m.store.idle();
    m.store.actions.submit({ kind: 'sphere', center, radiusM: 2, sign: 'void' });
    await m.store.idle();
    await later();
    return m;
  }

  it('holds the card back while the stone opens, and shows it at once on request', async () => {
    const m = await dug(false, [4, 9, -3]);
    expect(m.store.result.value).not.toBeNull();
    expect(words(m)).toContain('The stone is opening');
    expect(words(m)).not.toContain('What this shows');
    await press(m, 'Show the result now');
    expect(words(m)).toContain('What this shows');
    expect(words(m)).not.toContain('The stone is opening');
  });

  it('does not wait when motion is reduced', async () => {
    const m = await dug(true, [4, 9, -3]);
    expect(words(m)).toContain('What this shows');
    expect(words(m)).not.toContain('The stone is opening');
  });

  it('offers the next expedition after a find and "Try again" after a miss', async () => {
    const found = await dug(true, [4, 9, -3]);
    expect(button(found.root, 'Next expedition')?.className).toContain('primary');
    expect(button(found.root, 'Try again')?.className).not.toContain('primary');
    const missed = await dug(true, [-8, 5, 8]);
    expect(button(missed.root, 'Try again')?.className).toContain('primary');
    expect(button(missed.root, 'Next expedition')?.className).not.toContain('primary');
    expect(words(missed)).toContain('Look around to see where it was');
    await press(missed, /Look around/);
    expect(button(missed.root, 'Try again')?.className).toContain('primary');
  });
});

describe('first minute', () => {
  it('tells a first-time visitor each next move, tied to the level\'s par', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    await later();
    expect(words(m)).toContain('Place a telescope');
    m.store.actions.addDetector('p1');
    await m.store.idle();
    await later();
    // level "one" has par 10: a week (7 detector-days) fits
    expect(words(m)).toContain('Count muons: try 1 week');
    expect(words(m)).toContain('Par is 10 detector-days');
    m.store.actions.expose(1);
    await m.store.idle();
    await later();
    expect(words(m)).toMatch(/Nothing clear yet. Count more \(9 detector-days left to par\)/);
  });

  it('explains the empty states', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    await later();
    expect(words(m)).toContain('No telescope yet');
    expect(words(m)).toContain('glowing ring');
    m.store.actions.addDetector('p1');
    await m.store.idle();
    await later();
    expect(words(m)).toContain('No muons counted yet');
  });

  it('shows how far a count has got, and what a detector-day is', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    m.store.actions.addDetector('p1');
    await m.store.idle();
    await later();
    expect(words(m)).toContain('par 10 detector-days');
    await press(m, 'What is a detector-day?');
    expect(words(m)).toContain('one telescope counting for one day');
  });

  it('explains counted vs expected on request, with its units', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    m.store.actions.addDetector('p1');
    m.store.actions.expose(2);
    await m.store.idle();
    await later();
    expect(words(m)).toContain('counted vs expected');
    expect(words(m)).not.toContain('is every muon that reached');
    await press(m, 'What do counted and expected mean?');
    expect(words(m)).toContain('is every muon that reached this telescope');
    expect(words(m)).toMatch(/muons\)\. /);
    expect(words(m)).toContain('usual size of chance');
    // level "one" has no weather, so the note must not send the visitor to a barometer
    expect(words(m)).not.toContain('barometer');
  });
});

describe('words on screen', () => {
  it('uses the "excess" name for the sigma picture', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    m.store.actions.addDetector('p1');
    m.store.actions.expose(1);
    await m.store.idle();
    await later();
    expect(words(m)).toContain('Excess');
    expect(words(m)).not.toContain('Difference');
    expect(words(m)).toContain('Counted');
    expect(words(m)).toContain('Rock depth');
  });

  it('reads positions as meters east and north of the middle, and height above ground', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    m.store.actions.addDetector('p1');
    m.store.actions.expose(1);
    await m.store.idle();
    m.store.actions.startClaim();
    m.store.actions.updateClaim({ center: [4, 9, -3] });
    await m.store.idle();
    await later();
    expect(words(m)).toContain('4.0 m east');
    expect(words(m)).toContain('3.0 m north');
    expect(words(m)).toContain('9.0 m above ground');
  });

  it('shows counted against expected, with its chance, under the picture', async () => {
    const m = await mount();
    m.store.actions.startLevel('nothing');
    await m.store.idle();
    m.store.actions.addDetector('p1');
    m.store.actions.expose(2);
    await m.store.idle();
    await later();
    expect(words(m)).toMatch(/counted vs expected/);
    expect(words(m)).toMatch(/[+−]?0(\.0+)?% ± /);
  });
});
