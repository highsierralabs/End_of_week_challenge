// A result card that was put away and brought back must go away again (QA: "Look around" did nothing
// the second time, because the card was held by one flag and put away by another).
import { h, render } from 'preact';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createStore, type MuonStore } from '../../src/game/store';
import type { App as AppComponent } from '../../src/ui/App';
import { rig } from '../game/fixtures';
import { button, find, hasClass, install, later, type FakeElement } from './fakedom';

let env: ReturnType<typeof install>;
let App: typeof AppComponent;

beforeEach(async () => {
  env = install();
  ({ App } = await import('../../src/ui/App'));
});

afterEach(() => env.restore());

// the app listens for Escape on the window; the fake window records nothing, so this one does
const windowKeys: Array<(event: Record<string, unknown>) => void> = [];
function pressEscape(): void {
  const event = { type: 'keydown', key: 'Escape', defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
  for (const handler of [...windowKeys]) handler(event);
}

async function dug(): Promise<{ root: FakeElement; store: MuonStore }> {
  windowKeys.length = 0;
  const fakeWindow = (globalThis as unknown as { window: Record<string, unknown> }).window;
  fakeWindow.addEventListener = (type: string, handler: (event: Record<string, unknown>) => void) => {
    if (type === 'keydown') windowKeys.push(handler);
  };
  fakeWindow.removeEventListener = (type: string, handler: (event: Record<string, unknown>) => void) => {
    const at = windowKeys.indexOf(handler);
    if (type === 'keydown' && at >= 0) windowKeys.splice(at, 1);
  };
  (globalThis as Record<string, unknown>).matchMedia = (query: string) => ({
    matches: query.includes('prefers-reduced-motion'), addEventListener() {}, removeEventListener() {},
  });
  const store = createStore(rig().deps);
  const root = env.document.createElement('div') as unknown as FakeElement;
  render(h(App, { store }), root as unknown as HTMLElement);
  await later();
  store.actions.startLevel('one');
  await store.idle();
  store.actions.addDetector('p1');
  await store.idle();
  store.actions.expose(2);
  await store.idle();
  store.actions.submit({ kind: 'sphere', center: [-8, 5, 8], radiusM: 2, sign: 'void' });
  await store.idle();
  await later();
  return { root, store };
}

const card = (root: FakeElement): FakeElement | null => find(root, (e) => hasClass(e, 'result'));

async function press(root: FakeElement, label: string | RegExp): Promise<void> {
  const b = button(root, label);
  expect(b, `button "${String(label)}"`).not.toBeNull();
  b!.fire('click');
  await later();
}

describe('a result that is put away and brought back', () => {
  it('can be put away again with "Look around"', async () => {
    const { root } = await dug();
    expect(card(root)).not.toBeNull();
    await press(root, /Look around/);
    expect(card(root)).toBeNull();
    await press(root, 'Result');
    expect(card(root)).not.toBeNull();
    await press(root, /Look around/);
    expect(card(root)).toBeNull();
    // and brought back and put away once more
    await press(root, 'Result');
    expect(card(root)).not.toBeNull();
    await press(root, /Look around/);
    expect(card(root)).toBeNull();
  });

  it('can be put away with Escape, the first time and when it was brought back', async () => {
    const { root } = await dug();
    pressEscape();
    await later();
    expect(card(root)).toBeNull();
    await press(root, 'Result');
    expect(card(root)).not.toBeNull();
    pressEscape();
    await later();
    expect(card(root)).toBeNull();
    // the bar for coming back is still there
    expect(button(root, 'Result')).not.toBeNull();
  });

  it('is not brought back by itself on another level, or after a retry', async () => {
    const { root, store } = await dug();
    await press(root, /Look around/);
    await press(root, 'Result');
    expect(card(root)).not.toBeNull();
    store.actions.retry();
    await store.idle();
    await later();
    expect(card(root)).toBeNull();
    store.actions.startLevel('two');
    await store.idle();
    await later();
    expect(card(root)).toBeNull();
  });
});
