// Independent review 5, the interface: where the keyboard goes when the control that had it is taken away
// (Clear the counts, Try again, the tour's question), the radiograph heading "Jump to" lands on, the live
// region that must change for a sentence that repeats, and the tour's own run kept out of the resume slot.
import { h, render } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LevelDef, Pad, SiteDef, SiteId } from '../../src/contracts';
import { RESUME_KEY } from '../../src/game/resume';
import { createStore, type MuonStore } from '../../src/game/store';
import type { App as AppComponent } from '../../src/ui/App';
import { fakeSession, ManualTimers, type FakeSession } from '../game/resumekit';
import { LEVEL_ONE, rig, SITE, SITES } from '../game/fixtures';
import { button, buttonExact, elements, find, focused, hasClass, install, later, type FakeElement } from './fakedom';

let env: ReturnType<typeof install>;
let App: typeof AppComponent;

beforeEach(async () => {
  env = install();
  ({ App } = await import('../../src/ui/App'));
});

afterEach(() => env.restore());

interface Mounted { root: FakeElement; store: MuonStore; session: FakeSession; timers: ManualTimers }

const PAD: Pad = { id: 'trench-mid', label: 'Trench, middle', position: [0, 0.2, 0], azimuthDeg: 90, tiltDeg: 0, kind: 'passage' };
const tourLevel: LevelDef = { ...LEVEL_ONE, id: 'test-block', title: 'The test block', pads: ['trench-mid'], maxDetectors: 1 };
const tourSite: SiteDef = { ...SITE, pads: [PAD, ...SITE.pads] };

async function mount(compact = false, withTour = false): Promise<Mounted> {
  (globalThis as Record<string, unknown>).matchMedia = (query: string) => ({
    matches: (compact && query.startsWith('(max-width')) || query.includes('prefers-reduced-motion'),
    addEventListener() {},
    removeEventListener() {},
  });
  const r = withTour
    ? rig({ levels: [tourLevel, LEVEL_ONE], sites: { ...SITES, block: tourSite } as Record<SiteId, SiteDef> })
    : rig();
  const session = fakeSession();
  const timers = new ManualTimers();
  const store = createStore({ ...r.deps, session, timers });
  const root = env.document.createElement('div') as unknown as FakeElement;
  const tour = withTour ? { scene: { flyTo: () => Promise.resolve(), reveal: () => Promise.resolve() } } : undefined;
  render(h(App, { store, tour }), root as unknown as HTMLElement);
  await later();
  return { root, store, session, timers };
}

const press = async (m: Mounted, label: string | RegExp, wait = 30): Promise<void> => {
  const b = button(m.root, label);
  expect(b, `button "${String(label)}"`).not.toBeNull();
  b!.fire('click');
  await later(wait);
};
const heading = (): string => `${focused()?.localName}:${focused()?.textContent}`;

async function counted(compact = false): Promise<Mounted> {
  const m = await mount(compact);
  m.store.actions.startLevel('one');
  await m.store.idle();
  m.store.actions.addDetector('p1');
  m.store.actions.expose(2);
  await m.store.idle();
  await later(40);
  return m;
}

describe.each([['desktop', false], ['phone', true]])('focus after a press that takes the pressed control away, %s layout', (_name, compact) => {
  it('Try again after a miss: the screen\'s heading, not the page', async () => {
    const m = await counted(compact);
    m.store.actions.submit({ kind: 'sphere', center: [-8, 4, 8], radiusM: 1, sign: 'void' });
    await m.store.idle();
    await later(40);
    expect(m.store.result.value?.correct).toBe(false);
    const again = buttonExact(m.root, 'Try again')!;
    expect(again).not.toBeNull();
    again.focus();
    again.fire('click');
    await m.store.idle();
    await later(60);
    // the same level: the screen did not change, and the button is gone
    expect(m.store.level.value?.id).toBe('one');
    expect(m.store.result.value).toBeNull();
    expect(again.isConnected).toBe(false);
    expect(focused()?.isConnected).toBe(true);
    expect(heading()).toBe('h1:One');
  });

  it('Try again from the bar that follows a put-away result', async () => {
    const m = await counted(compact);
    m.store.actions.submit({ kind: 'sphere', center: [-8, 4, 8], radiusM: 1, sign: 'void' });
    await m.store.idle();
    await later(40);
    await press(m, 'Look around');
    expect(m.store.result.value).toBeNull();
    const again = buttonExact(m.root, 'Try again')!;
    again.focus();
    again.fire('click');
    await m.store.idle();
    await later(60);
    expect(again.isConnected).toBe(false);
    expect(heading()).toBe('h1:One');
  });

  it('"Clear counts, try again" in the lab', async () => {
    const m = await mount(compact);
    m.store.actions.openLab('block');
    await m.store.idle();
    m.store.actions.addDetector('p1');
    m.store.actions.expose(2);
    await m.store.idle();
    m.store.actions.submit({ kind: 'nothing' });
    await m.store.idle();
    await later(60);
    const clear = button(m.root, 'Clear counts, try again')!;
    expect(clear).not.toBeNull();
    clear.focus();
    clear.fire('click');
    await m.store.idle();
    await later(60);
    expect(clear.isConnected).toBe(false);
    // a phone's header names the lab by its site
    expect(heading()).toBe(compact ? 'h1:Test rock' : 'h1:The lab');
  });
});

describe('Clear the counts', () => {
  it('hands the keyboard to the first count button: the pressed control is gone with the counts', async () => {
    const m = await counted(false);
    const clear = button(m.root, 'Clear the counts')!;
    expect(clear).not.toBeNull();
    clear.focus();
    clear.fire('click');
    expect(focused()).toBe(buttonExact(m.root, '1 day'));
    await m.store.idle();
    await later(60);
    expect(m.store.exposure.value?.day).toBe(0);
    expect(button(m.root, 'Clear the counts')).toBeNull();
    expect(clear.isConnected).toBe(false);
    expect(focused()?.isConnected).toBe(true);
    expect(focused()?.textContent.trim()).toBe('1 day');
  });
});

describe('the tour\'s question', () => {
  async function asking(m: Mounted, focusOpener: boolean): Promise<FakeElement> {
    const how = button(m.root, 'How it works')!;
    if (focusOpener) how.focus();
    how.fire('click');
    await later(40);
    await press(m, 'Take the guided tour');
    expect(m.root.textContent).toContain('Leave this attempt for the tour?');
    return how;
  }

  it('"Stay here" gives the keyboard back to the control that opened the dialog before it, not to the page', async () => {
    const m = await counted();
    const how = await asking(m, true);
    expect(focused()?.textContent).toContain('Stay here');
    await press(m, 'Stay here', 60);
    expect(m.root.textContent).not.toContain('Leave this attempt');
    expect(focused()).toBe(how);
    expect(m.store.exposure.value?.detectorDays).toBe(2);
  });

  it('falls back to the screen\'s heading when that control is gone', async () => {
    const m = await counted();
    const how = await asking(m, true);
    how.remove();
    await press(m, 'Stay here', 60);
    expect(how.isConnected).toBe(false);
    expect(heading()).toBe('h1:One');
  });

  it('and to the heading when nothing had focus', async () => {
    const m = await counted();
    (env.document as { activeElement: unknown }).activeElement = null;
    await asking(m, false);
    (env.document as { activeElement: unknown }).activeElement = null;
    await press(m, 'Stay here', 60);
    expect(heading()).toBe('h1:One');
  });
});

describe('"Jump to the radiograph"', () => {
  it('goes to the radiograph\'s own heading before any telescope is placed, not to the switch below the empty panel', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    await later(40);
    expect(m.store.placements.value).toEqual([]);
    await press(m, 'Jump to the radiograph');
    expect(focused()?.attributes.id).toBe('radiograph-heading');
    expect(focused()?.localName).toBe('h2');
    expect(focused()?.textContent).toBe('Radiograph');
    // the heading takes focus by script only: it is not a Tab stop of its own
    expect(focused()?.attributes.tabindex).toBe('-1');
  });

  it('goes to the same heading once a telescope is placed, which then names it', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    m.store.actions.addDetector('p1');
    await m.store.idle();
    await later(40);
    await press(m, 'Jump to the radiograph');
    expect(focused()?.attributes.id).toBe('radiograph-heading');
    expect(focused()?.textContent).toBe('Hall, middle');
  });
});

describe('the live region', () => {
  const ZERO_WIDTH = '​';
  const region = (m: Mounted): FakeElement => find(m.root, (e) => hasClass(e, 'sr-only') && e.attributes.role === 'status')!;

  it('changes for a sentence that repeats: A placed, taken away and placed on the same pad again is a new announcement', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    await later(40);
    m.store.actions.addDetector('p1');
    await m.store.idle();
    await later(40);
    const sentence = 'Telescope A placed on Hall, middle.';
    const first = region(m).childNodes[0] as FakeElement;
    expect(region(m).textContent).toBe(sentence);

    m.store.actions.removeDetector('A');
    await m.store.idle();
    await later(40);
    expect(region(m).textContent).toBe(sentence); // nothing was said about the removal
    m.store.actions.addDetector('p1');
    await m.store.idle();
    await later(40);
    const second = region(m).childNodes[0] as FakeElement;
    expect(region(m).textContent.replace(ZERO_WIDTH, '')).toBe(sentence);
    // a fresh node in the region, and text that is not the text of before
    expect(second).not.toBe(first);
    expect(region(m).textContent).not.toBe(sentence);

    // and a third time, again different from the one before it
    m.store.actions.removeDetector('A');
    await m.store.idle();
    m.store.actions.addDetector('p1');
    await m.store.idle();
    await later(40);
    expect(region(m).textContent.replace(ZERO_WIDTH, '')).toBe(sentence);
    expect(region(m).textContent).not.toBe(second.textContent);
    expect(region(m).childNodes[0]).not.toBe(second);
  });

  it('is not changed by the mark when the sentences differ, and is empty on a new screen', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    m.store.actions.addDetector('p1');
    await m.store.idle();
    await later(40);
    m.store.actions.addDetector('p2');
    await m.store.idle();
    await later(40);
    expect(region(m).textContent).toBe('Telescope B placed on Hall, east.');
    m.store.actions.openCampaign();
    await later(40);
    expect(region(m).textContent).toBe('');
  });
});

describe('the tour\'s own run', () => {
  it('is kept out of the resume slot while the tour has the screen, and the interface hands the screen back afterwards', async () => {
    const m = await mount(false, true);
    const hold = vi.spyOn(m.store, 'holdSaves');
    await press(m, 'Tour', 60);
    await m.store.idle();
    await later(120);
    expect(hold).toHaveBeenCalledWith(true);
    expect(m.store.level.value?.id).toBe('test-block');
    // what the tour does on its level: a telescope, some counts
    m.store.actions.addDetector('trench-mid');
    m.store.actions.expose(2);
    await m.store.idle();
    m.timers.fire();
    expect(m.session.data.has(RESUME_KEY)).toBe(false);
    await press(m, 'Skip', 80);
    await m.store.idle();
    m.timers.fire();
    expect(hold).toHaveBeenLastCalledWith(false);
    expect(m.session.data.has(RESUME_KEY)).toBe(false);
    // the visitor's own play after it is saved again
    m.store.actions.startLevel('test-block');
    await m.store.idle();
    m.store.actions.addDetector('trench-mid');
    await m.store.idle();
    m.timers.fire();
    expect(m.session.data.has(RESUME_KEY)).toBe(true);
  });

  it('keeps nothing while it asks first: a visitor\'s own run is saved until they agree', async () => {
    const m = await mount(false, true);
    m.store.actions.startLevel('one');
    await m.store.idle();
    m.store.actions.addDetector('p1');
    m.store.actions.expose(2);
    await m.store.idle();
    await later(40);
    m.timers.fire();
    expect(m.session.data.has(RESUME_KEY)).toBe(true);
    const hold = vi.spyOn(m.store, 'holdSaves');
    await press(m, 'How it works', 40);
    await press(m, 'Take the guided tour', 40);
    expect(hold).not.toHaveBeenCalled();
    await press(m, 'Stay here', 40);
    expect(hold).not.toHaveBeenCalled();
    expect(m.session.data.has(RESUME_KEY)).toBe(true);
  });
});

// the elements helper is used by the fake DOM's other tests; keep the import honest here
void elements;
