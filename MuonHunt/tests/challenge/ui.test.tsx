// A challenge on screen, in the fake DOM the interface tests use: the maker in the lab, the level a
// friend gets (no reveal, no stars), and the result card.
import { h, render } from 'preact';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Body } from '../../src/contracts';
import { buildChallenge, decodeChallenge, encodeChallenge } from '../../src/challenge';
import { createStore, type MuonStore } from '../../src/game/store';
import type { App as AppComponent } from '../../src/ui/App';
import { rig, SITES } from '../game/fixtures';
import { button, elements, find, hasClass, install, later, type FakeElement } from '../ui/fakedom';

let env: ReturnType<typeof install>;
let App: typeof AppComponent;

beforeEach(async () => {
  env = install();
  ({ App } = await import('../../src/ui/App'));
});

afterEach(() => env.restore());

interface Mounted { root: FakeElement; store: MuonStore }

async function mount(compact = false): Promise<Mounted> {
  (globalThis as Record<string, unknown>).matchMedia = (query: string) => ({
    matches: (compact && query.startsWith('(max-width')) || query.includes('prefers-reduced-motion'),
    addEventListener() {},
    removeEventListener() {},
  });
  const r = rig();
  const store = createStore(r.deps);
  const root = env.document.createElement('div') as unknown as FakeElement;
  render(h(App, { store }), root as unknown as HTMLElement);
  await later();
  return { root, store };
}

const room = (x: number, y: number, z: number): Body =>
  ({ id: 'a', material: 'air', shape: { kind: 'box', center: [x, y, z], size: [4, 3, 4] } });
const lump = (x: number, y: number, z: number): Body =>
  ({ id: 'c', material: 'ore', shape: { kind: 'box', center: [x, y, z], size: [2, 2, 2] } });

const words = (m: Mounted): string => m.root.textContent;
const press = async (m: Mounted, label: string | RegExp): Promise<void> => {
  const b = button(m.root, label);
  expect(b, `button "${String(label)}"`).not.toBeNull();
  b!.fire('click');
  await later();
};
const input = (m: Mounted, label: string): FakeElement | null =>
  find(m.root, (e) => e.localName === 'input' && String(e.attributes['aria-label']) === label);

function open(m: Mounted, secrets: Body[], title = 'Find my room'): void {
  const c = buildChallenge(SITES, { siteId: 'block', title, secrets })!.challenge;
  expect(m.store.openChallenge(encodeChallenge(c)!)).toBe(true);
}

describe.each([['desktop', false], ['phone', true]])('a challenge, %s layout', (_name, compact) => {
  it('shows the maker\'s name, what was hidden by kind and the hints, and nothing of where', async () => {
    const m = await mount(compact);
    open(m, [room(4, 9, -3), lump(-5, 8, 5)]);
    await m.store.idle();
    await later();
    const text = words(m);
    expect(text).toContain('Find my room');
    expect(text).toContain('Challenge');
    expect(text).toContain('Someone hid a room and a dense block in Test rock. Find the room.');
    expect(text).toContain('Someone made this puzzle for you');
    // no par, no weather, no live meter, no lab controls
    expect(text).not.toMatch(/par \d|\/ par/);
    expect(text).not.toContain('Show hidden things');
    expect(text).not.toContain('Real weather');
    expect(text).not.toContain('Surprise me');
    expect(text).not.toContain('Give up and reveal');
    // the position of the target is nowhere in the page text
    expect(text).not.toMatch(/4 m east|9 m up|-3/);
    expect(document.title).toContain('Challenge');
  });

  it('goes back to the title, not the expeditions', async () => {
    const m = await mount(compact);
    open(m, [room(4, 9, -3)]);
    await later();
    expect(button(m.root, 'Title')).not.toBeNull();
    expect(button(m.root, 'Expeditions')).toBeNull();
    await press(m, 'Title');
    expect(m.store.screen.value).toBe('title');
  });

  it('says what the answer cost, without a par', async () => {
    const m = await mount(compact);
    open(m, [room(4, 9, -3)]);
    m.store.actions.addDetector('p1');
    await m.store.idle();
    m.store.actions.expose(2);
    await m.store.idle();
    await later();
    expect(words(m)).toMatch(/2 detector-days used/);
    expect(words(m)).not.toMatch(/par \d/);
  });

  it('ends with "Challenge solved", no stars, and a way to make your own', async () => {
    const m = await mount(compact);
    open(m, [room(4, 9, -3)]);
    m.store.actions.addDetector('p1');
    await m.store.idle();
    m.store.actions.expose(2);
    await m.store.idle();
    m.store.actions.submit({ kind: 'sphere', center: [4, 9, -3], radiusM: 2, sign: 'void' });
    await m.store.idle();
    await later();
    if (!find(m.root, (e) => e.attributes['aria-label'] === 'Result')) await press(m, 'Show the result now');
    const text = words(m);
    expect(text).toContain('Challenge solved');
    expect(text).toContain('Marker to middle');
    expect(text).toContain('Detector-days');
    expect(elements(m.root).filter((e) => hasClass(e, 'stars'))).toHaveLength(0);
    expect(button(m.root, 'Try again')).not.toBeNull();
    await press(m, 'Make your own');
    expect(m.store.screen.value).toBe('lab');
    expect(m.store.site.value?.id).toBe('block');
  });

  it('says "Missed" with the distance, and the way on is to try again', async () => {
    const m = await mount(compact);
    open(m, [room(4, 9, -3)]);
    m.store.actions.addDetector('p1');
    await m.store.idle();
    m.store.actions.expose(2);
    await m.store.idle();
    m.store.actions.submit({ kind: 'sphere', center: [-8, 14, 8], radiusM: 2, sign: 'void' });
    await m.store.idle();
    await later();
    if (!find(m.root, (e) => e.attributes['aria-label'] === 'Result')) await press(m, 'Show the result now');
    const text = words(m);
    expect(text).toContain('Missed');
    expect(text).toContain('starts the challenge over');
    const primary = find(m.root, (e) => e.localName === 'button' && hasClass(e, 'primary') && e.textContent.includes('Try again'));
    expect(primary).not.toBeNull();
    await press(m, 'Try again');
    await m.store.idle();
    expect(m.store.result.value).toBeNull();
    expect(m.store.level.value?.id.startsWith('challenge-')).toBe(true);
  });

  it('keeps "Make your own" after the result is put away', async () => {
    const m = await mount(compact);
    open(m, [room(4, 9, -3)]);
    m.store.actions.addDetector('p1');
    await m.store.idle();
    m.store.actions.expose(1);
    await m.store.idle();
    m.store.actions.submit({ kind: 'sphere', center: [4, 9, -3], radiusM: 2, sign: 'void' });
    await m.store.idle();
    await later();
    if (!find(m.root, (e) => e.attributes['aria-label'] === 'Result')) await press(m, 'Show the result now');
    await press(m, /Look around/);
    expect(words(m)).toContain('The stone is open');
    expect(button(m.root, 'Make your own')).not.toBeNull();
    expect(button(m.root, 'Next expedition')).toBeNull();
  });
});

describe('making a challenge in the lab', () => {
  async function lab(secrets: Body[]): Promise<Mounted> {
    const m = await mount(false);
    m.store.actions.openLab('block');
    await m.store.idle();
    m.store.actions.labSet({ secrets, revealed: true });
    await m.store.idle();
    await later();
    return m;
  }

  it('is not offered with nothing hidden, or while the hidden things are hidden', async () => {
    const m = await lab([]);
    expect(words(m)).not.toContain('Challenge a friend');
    await press(m, 'Surprise me');
    expect(words(m)).not.toContain('Challenge a friend');
    await press(m, 'Give up and reveal');
    expect(words(m)).toContain('Challenge a friend');
  });

  it('shows what the friend will see, then a link a friend can open', async () => {
    const m = await lab([room(4, 9, -3), lump(-5, 8, 5)]);
    expect(words(m)).toContain('Challenge a friend');
    const name = find(m.root, (e) => e.localName === 'input' && e.attributes.maxlength === '40');
    expect(name).not.toBeNull();
    expect(words(m)).toContain('0 / 40');
    name!.attributes.value = 'The little room';
    (name as unknown as { value: string }).value = 'The little room';
    name!.fire('input', { currentTarget: name });
    await later();
    expect(words(m)).toContain('What your friend sees');
    expect(words(m)).toContain('The little room');
    expect(words(m)).toContain('Someone hid a room and a dense block in Test rock. Find the room.');
    expect(words(m)).toContain('Start where the rock is thinnest');
    expect(input(m, 'Challenge link')).toBeNull();
    await press(m, 'Make the challenge link');
    const box = input(m, 'Challenge link');
    expect(box).not.toBeNull();
    const link = box!.attributes.value!;
    expect(link.startsWith('#challenge=')).toBe(true);
    expect(decodeChallenge(link, SITES)?.title).toBe('The little room');
    expect(button(m.root, 'Copy')).not.toBeNull();
    // the answer travels in the link, and the page says so
    expect(words(m)).toContain('inside the link');
  });

  it('warns when the friend could not tell which of two rooms is the first, and when there are too many', async () => {
    const m = await lab([room(4, 9, -3), room(-5, 8, 5)]);
    expect(words(m)).toContain('cannot tell which room is the first');
    const many = await lab([room(4, 9, -3), lump(-5, 8, 5), lump(1, 12, 1), room(-6, 5, -6)]);
    expect(words(many)).toContain('holds 3 things');
  });

  it('forgets the link when the hidden things change', async () => {
    const m = await lab([room(4, 9, -3)]);
    await press(m, 'Make the challenge link');
    expect(input(m, 'Challenge link')).not.toBeNull();
    m.store.actions.labSet({ secrets: [room(-4, 9, 3)] });
    await later();
    expect(input(m, 'Challenge link')).toBeNull();
    expect(button(m.root, 'Make the challenge link')).not.toBeNull();
  });

  it('says so when the first thing is buried under a later one, and offers no link', async () => {
    const buried: Body = { id: 'b', material: 'ore', shape: { kind: 'box', center: [4, 9, -3], size: [4, 3, 4] } };
    const m = await lab([room(4, 9, -3), buried]);
    expect(words(m)).toContain('buried under a later one');
    const make = button(m.root, 'Make the challenge link');
    expect(make?.attributes.disabled).toBeDefined();
  });
});
