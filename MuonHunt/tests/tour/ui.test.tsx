// The tour inside the whole interface, in the same fake DOM the interface tests use: the way in from
// the title and from the help panel, the card, and the way out. Keyboard, layout and the camera are
// checked in the browser, not here.
import { h, render } from 'preact';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Body, LevelDef, Pad, SiteDef, SiteId } from '../../src/contracts';
import { createStore, type MuonStore } from '../../src/game/store';
import type { App as AppComponent } from '../../src/ui/App';
import { LEVEL_ONE, rig, SITE, SITES } from '../game/fixtures';
import { button, elements, find, hasClass, install, later, type FakeElement } from '../ui/fakedom';

let env: ReturnType<typeof install>;
let App: typeof AppComponent;

beforeEach(async () => {
  env = install();
  ({ App } = await import('../../src/ui/App'));
});

afterEach(() => env.restore());

// the tour's own level and pad ids, in the small made-up site of the store tests
const PAD: Pad = { id: 'trench-mid', label: 'Trench, middle', position: [0, 0.2, 0], azimuthDeg: 90, tiltDeg: 0, kind: 'passage' };
const block: SiteDef = { ...SITE, pads: [PAD] };
const tourLevel: LevelDef = { ...LEVEL_ONE, id: 'test-block', title: 'The test block', pads: ['trench-mid'], maxDetectors: 1 };

interface Mounted { root: FakeElement; store: MuonStore; flights: unknown[]; reveals: Array<Body[] | null>; unmount: () => void }

async function mount(compact = false, reducedMotion = true): Promise<Mounted> {
  (globalThis as Record<string, unknown>).matchMedia = (query: string) => ({
    matches: (compact && query.startsWith('(max-width')) || (reducedMotion && query.includes('prefers-reduced-motion')),
    addEventListener() {},
    removeEventListener() {},
  });
  const r = rig({ levels: [tourLevel], sites: { ...SITES, block } as Record<SiteId, SiteDef> });
  const store = createStore(r.deps);
  const root = env.document.createElement('div') as unknown as FakeElement;
  const flights: unknown[] = [];
  const reveals: Array<Body[] | null> = [];
  const scene = {
    flyTo: (pose: unknown) => (flights.push(pose), Promise.resolve()),
    reveal: (bodies: Body[] | null) => (reveals.push(bodies), Promise.resolve()),
  };
  render(h(App, { store, tour: { scene } }), root as unknown as HTMLElement);
  await later();
  return { root, store, flights, reveals, unmount: () => render(null, root as unknown as HTMLElement) };
}

const words = (m: Mounted): string => m.root.textContent;
const app = (m: Mounted): FakeElement => find(m.root, (e) => hasClass(e, 'app'))!;
const card = (m: Mounted): FakeElement | null => find(m.root, (e) => hasClass(e, 'tour-card'));
const press = async (m: Mounted, label: string | RegExp): Promise<void> => {
  const b = button(m.root, label);
  expect(b, `button "${String(label)}"`).not.toBeNull();
  b!.fire('click');
  await later(60);
};

describe.each([['desktop', false], ['phone', true]])('the tour, %s layout', (_name, compact) => {
  it('starts from the Tour button on the title, on level 1, with the interface held still', async () => {
    const m = await mount(compact);
    await press(m, 'Tour');
    await m.store.idle();
    await later(60);
    expect(m.store.level.value?.id).toBe('test-block');
    expect(card(m)).not.toBeNull();
    expect(words(m)).toContain('Guided tour');
    expect(words(m)).toContain('1 of 11');
    expect(words(m)).toContain('Rain from space');
    // the app tells the style sheet a tour is running, and holds the interface behind it
    expect(app(m).attributes['data-tour']).toBe('none');
    expect(find(m.root, (e) => hasClass(e, 'hud'))?.attributes.inert).toBeDefined();
    // the camera was asked to go somewhere
    expect(m.flights.length).toBeGreaterThan(0);
    // on a phone the card names the part of the window it covers; on a wide screen the panels do
    if (compact) expect(card(m)!.attributes['data-inset']).toBe('bottom');
    await press(m, 'Skip');
  });

  it('steps with the buttons and shows the radiograph from the first count', async () => {
    const m = await mount(compact);
    await press(m, 'Tour');
    await m.store.idle();
    const back = button(m.root, /Back/)!;
    expect(back.attributes.disabled).toBeDefined();
    for (let i = 2; i <= 6; i++) {
      await press(m, /^Next/);
      await m.store.idle();
      await later(40);
      expect(words(m)).toContain(`${i} of 11`);
    }
    await m.store.idle();
    await later(60);
    // stop 6: the telescope is down, counting a day, and the radiograph is the part to look at
    expect(m.store.placements.value).toHaveLength(1);
    expect(app(m).attributes['data-tour']).toBe('radiograph');
    expect(words(m)).toContain('Count for a day');
    await press(m, 'Skip');
  });

  it('leaves a fresh level 1 when skipped part way', async () => {
    const m = await mount(compact);
    await press(m, 'Tour');
    await m.store.idle();
    for (let i = 0; i < 7; i++) {
      await press(m, /^Next/);
      await m.store.idle();
    }
    await later(60);
    expect(m.store.placements.value).toHaveLength(1);
    await press(m, 'Skip');
    await m.store.idle();
    await later(60);
    expect(card(m)).toBeNull();
    expect(app(m).attributes['data-tour']).toBeUndefined();
    expect(find(m.root, (e) => hasClass(e, 'hud'))?.attributes.inert).toBeUndefined();
    // the tour began on the title, so that is where a skip goes; nothing it did is left behind
    expect(m.store.screen.value).toBe('title');
    expect(m.store.level.value).toBeNull();
    expect(m.store.placements.value).toEqual([]);
    expect(m.store.exposure.value?.muons ?? 0).toBe(0);
    expect(m.store.claim.value).toBeNull();
    expect(m.store.progress.value.stars).toEqual({});
  });

  it('shows a calm "Preparing the tour" card while the level opens, then the first stop', async () => {
    // with motion allowed the level opens behind a fade: a moment with nothing to read otherwise
    const m = await mount(compact, false);
    button(m.root, 'Tour')!.fire('click');
    await later(40);
    expect(words(m)).toContain('Preparing the tour');
    expect(card(m)).toBeNull();
    await later(1500);
    expect(card(m)).not.toBeNull();
    expect(words(m)).not.toContain('Preparing the tour');
    m.unmount();
  });

  it('lets the visitor leave while it prepares', async () => {
    const m = await mount(compact, false);
    button(m.root, 'Tour')!.fire('click');
    await later(40);
    expect(words(m)).toContain('Preparing the tour');
    await press(m, 'Skip');
    await later(1500);
    expect(words(m)).not.toContain('Preparing the tour');
    expect(card(m)).toBeNull();
    expect(m.store.screen.value).toBe('title');
    m.unmount();
  });

  it('asks before taking the screen from a level with counts, and goes back to it after', async () => {
    const m = await mount(compact);
    m.store.actions.startLevel('test-block');
    await m.store.idle();
    m.store.actions.addDetector('trench-mid');
    m.store.actions.expose(3);
    await m.store.idle();
    await later(40);
    await press(m, 'How it works');
    await press(m, 'Take the guided tour');
    // nothing has started: a question is on screen, with the safe answer first
    expect(words(m)).toContain('Leave this attempt for the tour?');
    expect(words(m)).toContain('3 detector-days');
    expect(card(m)).toBeNull();
    expect(m.store.exposure.value?.detectorDays).toBe(3);
    await press(m, 'Stay here');
    expect(words(m)).not.toContain('Leave this attempt');
    expect(m.store.exposure.value?.detectorDays).toBe(3);
    // asking again and agreeing starts the tour
    await press(m, 'How it works');
    await press(m, 'Take the guided tour');
    await press(m, /^Take the tour$/);
    await m.store.idle();
    await later(120);
    expect(card(m)).not.toBeNull();
    await press(m, 'Skip');
    await m.store.idle();
    await later(60);
    // back on the level it left (fresh)
    expect(m.store.screen.value).toBe('level');
    expect(m.store.level.value?.id).toBe('test-block');
  });

  it('does not ask when there is nothing to lose', async () => {
    const m = await mount(compact);
    m.store.actions.startLevel('test-block');
    await m.store.idle();
    await later(40);
    await press(m, 'How it works');
    await press(m, 'Take the guided tour');
    expect(words(m)).not.toContain('Leave this attempt');
    await m.store.idle();
    await later(120);
    expect(card(m)).not.toBeNull();
    await press(m, 'Skip');
  });

  it('is offered by the help panel of a level, which is otherwise as it was', async () => {
    const m = await mount(compact);
    m.store.actions.startLevel('test-block');
    await m.store.idle();
    await later(40);
    await press(m, 'How it works');
    expect(words(m)).toContain('Muons rain down');
    expect(words(m)).toContain('Take the guided tour');
    await press(m, 'Take the guided tour');
    await m.store.idle();
    await later(60);
    expect(card(m)).not.toBeNull();
    // the help panel is gone, the tour is up
    expect(find(m.root, (e) => e.attributes.role === 'dialog' && e.attributes['aria-labelledby'] === 'how-title')).toBeNull();
    await press(m, 'Skip');
  });

  it('ends with the way into the game: Watch again, and Play level 1', async () => {
    const m = await mount(compact);
    await press(m, 'Tour');
    await m.store.idle();
    for (let i = 0; i < 10; i++) {
      await press(m, /^Next/);
      await m.store.idle();
    }
    await later(60);
    expect(words(m)).toContain('Your turn');
    expect(words(m)).toContain('11 of 11');
    expect(button(m.root, /Watch again/)).not.toBeNull();
    // the stone was opened for the dig stop and is shut again by now
    expect(m.reveals.some((r) => r !== null)).toBe(true);
    expect(m.reveals.at(-1)).toBeNull();
    await press(m, /Play level 1/);
    await m.store.idle();
    await later(60);
    expect(card(m)).toBeNull();
    expect(m.store.level.value?.id).toBe('test-block');
    expect(m.store.placements.value).toEqual([]);
    expect(elements(m.root).some((e) => hasClass(e, 'tour'))).toBe(false);
  });
});
