// The time machine in the interface: a slider under the radiograph that replays the counting.
import { h, render } from 'preact';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createStore, type MuonStore } from '../../src/game/store';
import type { App as AppComponent } from '../../src/ui/App';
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
const slider = (m: Mounted): FakeElement | null => find(m.root, (e) => hasClass(e, 'time-slider'));
const meta = (m: Mounted): string => find(m.root, (e) => hasClass(e, 'radio-meta'))?.textContent ?? '';
const nameOf = (m: Mounted): string => find(m.root, (e) => hasClass(e, 'slider-name') && e.textContent.includes('Show day'))?.textContent ?? '';

const WIDTH = 200;

/** a pointer on the track, at the position of a value (0 to the last), the way a mouse or a finger would */
function point(m: Mounted, kind: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel', at: number, init: Record<string, unknown> = {}): void {
  const input = slider(m)!;
  const last = Number(input.attributes['aria-valuemax']);
  (input as unknown as { getBoundingClientRect: () => unknown }).getBoundingClientRect = () => ({ left: 0, top: 0, width: WIDTH, height: 22, right: WIDTH, bottom: 22 });
  input.fire(kind, { pointerId: 1, pointerType: 'mouse', clientX: (at / last) * WIDTH, clientY: 5, currentTarget: input, ...init });
}

async function slideTo(m: Mounted, index: number): Promise<void> {
  point(m, 'pointerdown', index);
  point(m, 'pointerup', index);
  await later();
}

/** a telescope that has counted 2, 3, 4, 5, 6 and 7 days (the fake engine reports halfway and at the end) */
async function counted(m: Mounted): Promise<void> {
  m.store.actions.startLevel('one');
  await m.store.idle();
  m.store.actions.addDetector('p1');
  await m.store.idle();
  for (const days of [3, 2, 2]) {
    m.store.actions.expose(days);
    await m.store.idle();
  }
  await later();
}

describe('the time machine', () => {
  it('is not there before there are two days to compare', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    m.store.actions.addDetector('p1');
    await m.store.idle();
    await later();
    expect(slider(m)).toBeNull();
    m.store.actions.expose(1);
    await m.store.idle();
    await later();
    expect(slider(m)).toBeNull();
    await counted(m);
    expect(slider(m)).not.toBeNull();
  });

  it('stays, asleep, while counting, so the page does not jump', async () => {
    const m = await mount();
    await counted(m);
    m.rig.engine.manual = true;
    m.store.actions.expose(5);
    await later(60);
    expect(m.store.running.value).toBe(true);
    const input = slider(m)!;
    expect(input).not.toBeNull();
    expect(input.attributes['aria-disabled']).toBe('true');
    expect(input.attributes.tabindex).toBe('-1');
    expect(find(m.root, (e) => hasClass(e, 'timemachine'))!.className).toContain('is-busy');
    expect(words(m)).toContain('Replay is back when counting stops.');
    // a press does nothing while it counts
    point(m, 'pointerdown', 1);
    point(m, 'pointerup', 1);
    input.fire('keydown', { key: 'ArrowLeft', preventDefault() {}, stopPropagation() {} });
    await later();
    expect(m.store.timeline.replay.value).toBeNull();
    m.rig.engine.finish();
    await m.store.idle();
    await later();
    expect(slider(m)!.attributes['aria-disabled']).toBeUndefined();
    expect(words(m)).toContain('Slide left');
  });

  it('says "Show day 7 of 7", live, with a hint, and is a named slider', async () => {
    const m = await mount();
    await counted(m);
    const input = slider(m)!;
    const label = find(m.root, (e) => e.attributes.id === input.attributes['aria-labelledby']);
    expect(label!.textContent).toBe('Show day 7 of 7');
    expect(input.attributes.role).toBe('slider');
    expect(input.attributes.tabindex).toBe('0');
    expect(input.attributes['aria-valuemin']).toBe('0');
    expect(input.attributes['aria-valuemax']).toBe(String(m.store.timeline.days.value.length - 1));
    expect(input.attributes['aria-valuenow']).toBe(input.attributes['aria-valuemax']);
    expect(input.attributes['aria-valuetext']).toBe('day 7 of 7, live');
    expect(words(m)).toContain('Slide left to see the picture as it looked on earlier days.');
    expect(meta(m)).toContain('7 days');
  });

  it('replays an earlier day: the readout says which, and the picture is that day\'s', async () => {
    const m = await mount();
    await counted(m);
    expect(m.store.timeline.days.value).toEqual([2, 3, 4, 5, 6, 7]);
    await slideTo(m, 2);
    expect(m.store.timeline.replay.value).toBe(4);
    expect(meta(m)).toMatch(/^Replay · day 4 of 7 · /);
    expect(words(m)).toContain('This is how the picture looked after day 4 of 7. Slide right to watch it sharpen.');
    expect(slider(m)!.attributes['aria-valuetext']).toBe('day 4 of 7');
    expect(nameOf(m)).toBe('Show day 4 of 7');
    expect(button(m.root, 'Back to live')).not.toBeNull();
    // the totals under the picture are that day's: the readout's numbers move with it
    const counted4 = find(m.root, (e) => hasClass(e, 'overall-row'))!.attributes.title;
    await slideTo(m, 5);
    expect(find(m.root, (e) => hasClass(e, 'overall-row'))!.attributes.title).not.toBe(counted4);
  });

  it('follows a mouse that is dragged along the track', async () => {
    const m = await mount();
    await counted(m);
    point(m, 'pointerdown', 5);
    point(m, 'pointermove', 3);
    await later();
    expect(m.store.timeline.replay.value).toBe(5);
    point(m, 'pointermove', 1);
    await later();
    expect(m.store.timeline.replay.value).toBe(3);
    point(m, 'pointerup', 1);
    point(m, 'pointermove', 4);
    await later();
    expect(m.store.timeline.replay.value).toBe(3);
  });

  it('works in every mode of the picture', async () => {
    const m = await mount();
    await counted(m);
    for (const imageMode of ['sigma', 'counts', 'expected', 'thickness'] as const) {
      m.store.actions.setView({ imageMode });
      await later();
      await slideTo(m, 1);
      expect(m.store.timeline.replay.value).toBe(3);
      expect(meta(m)).toMatch(/^Replay · day 3 of 7/);
      await slideTo(m, 5);
      expect(m.store.timeline.replay.value).toBeNull();
    }
  });

  it('returns to live at the far end, by the button, and by Escape', async () => {
    const m = await mount();
    await counted(m);
    await slideTo(m, 1);
    await slideTo(m, 5);
    expect(m.store.timeline.replay.value).toBeNull();
    expect(meta(m)).toContain('Radiograph · 7 days');
    await slideTo(m, 0);
    expect(m.store.timeline.replay.value).toBe(2);
    (button(m.root, 'Back to live') as FakeElement).fire('click');
    await later();
    expect(m.store.timeline.replay.value).toBeNull();
    await slideTo(m, 3);
    slider(m)!.fire('keydown', { key: 'Escape', preventDefault() {}, stopPropagation() {} });
    await later();
    expect(m.store.timeline.replay.value).toBeNull();
    expect(words(m)).toContain('Slide left');
  });

  it('moves with the keys: arrows, page keys, Home and End', async () => {
    const m = await mount();
    await counted(m);
    const key = async (k: string): Promise<void> => {
      slider(m)!.fire('keydown', { key: k, preventDefault() {}, stopPropagation() {} });
      await later();
    };
    await key('ArrowLeft');
    expect(m.store.timeline.replay.value).toBe(6);
    await key('ArrowLeft');
    expect(m.store.timeline.replay.value).toBe(5);
    await key('PageDown');
    expect(m.store.timeline.replay.value).toBe(2);
    await key('ArrowLeft');
    expect(m.store.timeline.replay.value).toBe(2);
    await key('ArrowRight');
    expect(m.store.timeline.replay.value).toBe(3);
    await key('End');
    expect(m.store.timeline.replay.value).toBeNull();
    await key('Home');
    expect(m.store.timeline.replay.value).toBe(2);
  });

  it('goes back to live when counting starts again, and goes away when its telescope changes', async () => {
    const m = await mount();
    await counted(m);
    await slideTo(m, 1);
    m.store.actions.expose(1);
    expect(m.store.timeline.replay.value).toBeNull();
    await m.store.idle();
    await later();
    expect(meta(m)).toContain('Radiograph');
    m.store.actions.updateDetector('A', { azimuthDeg: 20 });
    await m.store.idle();
    await later();
    expect(slider(m)).toBeNull();
    expect(elements(m.root).filter((e) => hasClass(e, 'timemachine'))).toHaveLength(0);
  });

  it('shows every telescope as it was that day', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    m.store.actions.addDetector('p1');
    m.store.actions.addDetector('p2');
    await m.store.idle();
    for (const days of [3, 2]) {
      m.store.actions.expose(days);
      await m.store.idle();
    }
    await later();
    await slideTo(m, 1);
    const day = m.store.timeline.replay.value!;
    expect(m.store.timeline.at(day)!.images.map((i) => i.detectorId)).toEqual(['A', 'B']);
    expect(words(m)).toContain('Replay');
  });
});

describe('a telescope that is taken away or moved (QA3: the slider disappeared)', () => {
  async function two(): Promise<Mounted> {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    m.store.actions.addDetector('p1');
    m.store.actions.addDetector('p2');
    await m.store.idle();
    m.store.actions.expose(7);
    await m.store.idle();
    await later();
    return m;
  }

  it('leaves the other telescope its slider, and one more day keeps it', async () => {
    const m = await two();
    m.store.actions.select('A');
    m.store.actions.removeDetector('B');
    await m.store.idle();
    await later();
    expect(slider(m)).not.toBeNull();
    expect(nameOf(m)).toBe('Show day 7 of 7');
    m.store.actions.expose(1);
    await m.store.idle();
    await later();
    expect(slider(m)).not.toBeNull();
    expect(nameOf(m)).toBe('Show day 8 of 8');
  });

  it('gives B its slider when A is taken away', async () => {
    const m = await two();
    m.store.actions.removeDetector('A');
    await m.store.idle();
    await later();
    expect(slider(m)).not.toBeNull();
    expect(nameOf(m)).toBe('Show day 7 of 7');
  });

  it('leaves A its slider when B is moved (only B counts afresh)', async () => {
    const m = await two();
    m.store.actions.select('A');
    m.store.actions.updateDetector('B', { azimuthDeg: 200 });
    await m.store.idle();
    await later();
    expect(slider(m)).not.toBeNull();
    expect(nameOf(m)).toBe('Show day 7 of 7');
    m.store.actions.select('B');
    await later();
    // B counted nothing since the move
    expect(slider(m)).toBeNull();
  });
});

describe('on a touch screen (QA3: a swipe jumped the slider)', () => {
  const touch = { pointerType: 'touch' };

  it('is not moved by a vertical swipe that starts on the track, away from the thumb', async () => {
    const m = await mount();
    await counted(m);
    point(m, 'pointerdown', 1, touch);
    point(m, 'pointermove', 1, { ...touch, clientY: 60 });
    point(m, 'pointercancel', 1, touch);
    await later();
    expect(m.store.timeline.replay.value).toBeNull();
    // even if the browser let the finger go as if it had tapped, far from where it began
    point(m, 'pointerdown', 1, touch);
    point(m, 'pointerup', 1, { ...touch, clientY: 90 });
    await later();
    expect(m.store.timeline.replay.value).toBeNull();
  });

  it('is not moved by a horizontal drag that starts on the track, away from the thumb', async () => {
    const m = await mount();
    await counted(m);
    point(m, 'pointerdown', 1, touch);
    point(m, 'pointermove', 3, touch);
    point(m, 'pointermove', 4, touch);
    await later();
    expect(m.store.timeline.replay.value).toBeNull();
    point(m, 'pointerup', 4, touch);
    await later();
    // it moved well over a tap's distance: not a tap either
    expect(m.store.timeline.replay.value).toBeNull();
  });

  it('is moved by a drag that starts on the thumb', async () => {
    const m = await mount();
    await counted(m);
    // the thumb is at the far end (live)
    point(m, 'pointerdown', 5, touch);
    point(m, 'pointermove', 3, touch);
    await later();
    expect(m.store.timeline.replay.value).toBe(5);
    point(m, 'pointermove', 1, touch);
    await later();
    expect(m.store.timeline.replay.value).toBe(3);
    point(m, 'pointerup', 1, touch);
    await later();
    expect(m.store.timeline.replay.value).toBe(3);
  });

  it('is moved by a clean tap on the track', async () => {
    const m = await mount();
    await counted(m);
    point(m, 'pointerdown', 2, touch);
    point(m, 'pointerup', 2, { ...touch, clientX: (2 / 5) * WIDTH + 3 });
    await later();
    expect(m.store.timeline.replay.value).toBe(4);
  });

  it('is not moved by a tap that is really a long press', async () => {
    const m = await mount();
    await counted(m);
    point(m, 'pointerdown', 2, touch);
    const realNow = Date.now;
    Date.now = () => realNow() + 2000;
    try {
      point(m, 'pointerup', 2, touch);
    } finally {
      Date.now = realNow;
    }
    await later();
    expect(m.store.timeline.replay.value).toBeNull();
  });

  it('lets the browser scroll the page from the track', async () => {
    const m = await mount();
    await counted(m);
    // the style sheet says which touches the page keeps (plain read, as the panels' test does)
    const css = (await import('node:fs')).readFileSync(new URL('../../src/ui/styles.css', import.meta.url), 'utf8');
    expect(/\.time-slider\s*\{[^}]*touch-action:\s*pan-y/.test(css)).toBe(true);
  });
});
