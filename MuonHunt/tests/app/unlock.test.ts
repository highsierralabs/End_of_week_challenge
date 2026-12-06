// The first gesture that lets sound start: a key the browser does not count (Escape) must not use up
// the one chance, and a gesture whose wake-up did not take is tried again by the next one.
import { describe, expect, it, vi } from 'vitest';
import type { AudioApi } from '../../src/contracts';
import { unlockOnGesture } from '../../src/app/boot';

type Listener = (event: { type: string }) => void;

function page(activation?: { isActive: boolean; hasBeenActive: boolean }) {
  const listeners = new Map<string, Listener[]>();
  const win = {
    navigator: activation ? { userActivation: activation } : {},
    addEventListener: (type: string, fn: Listener) => listeners.set(type, [...(listeners.get(type) ?? []), fn]),
    removeEventListener: (type: string, fn: Listener) => listeners.set(type, (listeners.get(type) ?? []).filter((f) => f !== fn)),
  } as unknown as Window;
  const fire = (type: string): void => {
    for (const fn of [...(listeners.get(type) ?? [])]) fn({ type });
  };
  const count = (): number => [...listeners.values()].reduce((n, l) => n + l.length, 0);
  return { win, fire, count };
}

function audio(settledAfter?: number) {
  let unlocks = 0;
  const api = { unlock: vi.fn(() => void unlocks++), setMuted() {}, tick() {}, play() {}, ambience() {}, dispose() {} } as unknown as AudioApi & { settled?: () => boolean };
  if (settledAfter !== undefined) api.settled = () => unlocks >= settledAfter;
  return api;
}

describe('the first gesture', () => {
  it('is not used up by Escape pressed before anything the browser counts as a gesture', () => {
    const activation = { isActive: false, hasBeenActive: false };
    const p = page(activation);
    const a = audio(1);
    unlockOnGesture(a, p.win);
    p.fire('keydown');
    expect(a.unlock).not.toHaveBeenCalled();
    expect(p.count()).toBe(4);
    // a real click: the browser now says it was active
    activation.isActive = true;
    activation.hasBeenActive = true;
    p.fire('pointerdown');
    expect(a.unlock).toHaveBeenCalledTimes(1);
  });

  it('keeps listening until the audio is settled, then lets go', () => {
    const p = page({ isActive: true, hasBeenActive: true });
    const a = audio(2);
    unlockOnGesture(a, p.win);
    p.fire('pointerdown');
    expect(p.count()).toBe(4);
    p.fire('pointerup');
    expect(a.unlock).toHaveBeenCalledTimes(2);
    expect(p.count()).toBe(0);
  });

  it('tries again with the next gesture when the wake-up did not take', () => {
    const p = page({ isActive: true, hasBeenActive: true });
    const a = audio(3);
    unlockOnGesture(a, p.win);
    for (const type of ['pointerdown', 'pointerup', 'keydown']) p.fire(type);
    expect(a.unlock).toHaveBeenCalledTimes(3);
    expect(p.count()).toBe(0);
  });

  it('works where the browser has no activation API (every event counts), and for an audio that cannot say if it is settled', () => {
    const p = page();
    const a = audio();
    unlockOnGesture(a, p.win);
    p.fire('pointerdown');
    expect(a.unlock).toHaveBeenCalledTimes(1);
    // a mouse press counts at pointerdown, so the next event is the touch's end or another: it lets go then
    expect(p.count()).toBe(4);
    p.fire('pointerup');
    expect(p.count()).toBe(0);
  });

  it('can be stopped from outside', () => {
    const p = page();
    const stop = unlockOnGesture(audio(1), p.win);
    stop();
    expect(p.count()).toBe(0);
  });
});
