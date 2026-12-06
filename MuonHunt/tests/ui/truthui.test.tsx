// The true place of the hidden things on each radiograph, after the dig and not before.
import { h, render } from 'preact';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createStore, type MuonStore } from '../../src/game/store';
import type { App as AppComponent } from '../../src/ui/App';
import { rig } from '../game/fixtures';
import { elements, find, hasClass, install, later, type FakeElement } from './fakedom';

let env: ReturnType<typeof install>;
let App: typeof AppComponent;

beforeEach(async () => {
  env = install();
  ({ App } = await import('../../src/ui/App'));
});

afterEach(() => env.restore());

async function mount(): Promise<{ root: FakeElement; store: MuonStore }> {
  (globalThis as Record<string, unknown>).matchMedia = (query: string) => ({
    matches: query.includes('prefers-reduced-motion'), addEventListener() {}, removeEventListener() {},
  });
  const store = createStore(rig().deps);
  const root = env.document.createElement('div') as unknown as FakeElement;
  render(h(App, { store }), root as unknown as HTMLElement);
  await later();
  return { root, store };
}

const truthCanvases = (root: FakeElement): FakeElement[] => elements(root).filter((e) => hasClass(e, 'truth'));
const key = (root: FakeElement): string => elements(root).filter((e) => hasClass(e, 'truth-key')).map((e) => e.textContent).join('|');

async function counted(m: { store: MuonStore }, level = 'one'): Promise<void> {
  m.store.actions.startLevel(level);
  await m.store.idle();
  m.store.actions.addDetector('p1');
  await m.store.idle();
  m.store.actions.expose(3);
  await m.store.idle();
}

describe('where it really was', () => {
  it('is nowhere on the page before the dig, not in a word, a canvas or a key', async () => {
    const m = await mount();
    await counted(m);
    m.store.actions.startClaim();
    await later();
    expect(truthCanvases(m.root)).toHaveLength(0);
    expect(m.root.textContent).not.toContain('where it really was');
    expect(m.root.textContent).not.toContain('also hidden');
    expect(m.root.textContent).not.toContain('your marker');
  });

  it('shows after the dig: a layer over each radiograph and a key that names it', async () => {
    const m = await mount();
    await counted(m);
    m.store.actions.startClaim();
    m.store.actions.updateClaim({ center: [4, 9, -3] });
    m.store.actions.submit({ kind: 'sphere', center: [4, 9, -3], radiusM: 2, sign: 'void' });
    await m.store.idle();
    await later();
    expect(truthCanvases(m.root).length).toBeGreaterThanOrEqual(1);
    expect(key(m.root)).toContain('where it really was');
    expect(key(m.root)).toContain('your marker');
    // the layer is part of the picture, not a control
    expect(truthCanvases(m.root)[0]!.attributes['aria-hidden']).toBe('true');
  });

  it('stays when the result card is put away, so the radiograph can be studied', async () => {
    const m = await mount();
    await counted(m);
    m.store.actions.submit({ kind: 'sphere', center: [4, 9, -3], radiusM: 2, sign: 'void' });
    await m.store.idle();
    await later();
    m.store.actions.dismissResult();
    await later();
    expect(m.store.result.value).toBeNull();
    expect(truthCanvases(m.root).length).toBeGreaterThanOrEqual(1);
    expect(key(m.root)).toContain('where it really was');
  });

  it('goes with the result: a retry has none', async () => {
    const m = await mount();
    await counted(m);
    m.store.actions.submit({ kind: 'sphere', center: [4, 9, -3], radiusM: 2, sign: 'void' });
    await m.store.idle();
    await later();
    expect(truthCanvases(m.root).length).toBeGreaterThanOrEqual(1);
    m.store.actions.retry();
    await m.store.idle();
    await later();
    expect(truthCanvases(m.root)).toHaveLength(0);
  });

  it('shows in the lab after a dig, for every hidden thing, and not before', async () => {
    const m = await mount();
    m.store.actions.openLab('block');
    await m.store.idle();
    m.store.actions.labSet({
      revealed: true,
      secrets: [{ id: 'x', material: 'air', shape: { kind: 'box', center: [4, 9, -3], size: [3, 3, 3] } }],
    });
    m.store.actions.addDetector('p1', 'standard');
    await m.store.idle();
    m.store.actions.expose(2);
    await m.store.idle();
    await later();
    expect(truthCanvases(m.root)).toHaveLength(0);
    m.store.actions.submit({ kind: 'sphere', center: [4, 9, -3], radiusM: 2, sign: 'void' });
    await m.store.idle();
    await later();
    expect(truthCanvases(m.root).length).toBeGreaterThanOrEqual(1);
    expect(find(m.root, (e) => hasClass(e, 'truth-key'))?.textContent).toContain('where it really was');
  });
});
