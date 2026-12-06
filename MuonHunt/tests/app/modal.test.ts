// Telling the scene when a dialog covers it.
import { describe, expect, it, vi } from 'vitest';
import { COVERED, trackModal, type Watcher } from '../../src/app/modal';

function fakePage() {
  let covered = false;
  let callback: () => void = () => {};
  let watching: { target: unknown; options: Record<string, unknown> } | null = null;
  let disconnected = false;
  const root = { querySelector: (selector: string) => (selector === COVERED && covered ? {} : null) };
  const make = (cb: () => void): Watcher => {
    callback = cb;
    return {
      observe: (target, options) => { watching = { target, options }; },
      disconnect: () => { disconnected = true; },
    };
  };
  return {
    root, make,
    cover: (on: boolean) => { covered = on; callback(); },
    touch: () => callback(),
    get watching() { return watching; },
    get disconnected() { return disconnected; },
  };
}

describe('trackModal', () => {
  it('says what is so right away, then each change, and only changes', () => {
    const p = fakePage();
    const apply = vi.fn();
    trackModal(p.root, apply, p.make);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenLastCalledWith(false);
    p.touch();
    expect(apply).toHaveBeenCalledTimes(1);
    p.cover(true);
    expect(apply).toHaveBeenLastCalledWith(true);
    p.cover(true);
    expect(apply).toHaveBeenCalledTimes(2);
    p.cover(false);
    expect(apply).toHaveBeenLastCalledWith(false);
    expect(apply).toHaveBeenCalledTimes(3);
  });

  it('starts with a dialog already open', () => {
    const p = fakePage();
    p.cover(true);
    const apply = vi.fn();
    trackModal(p.root, apply, p.make);
    expect(apply).toHaveBeenCalledWith(true);
  });

  it('watches the inert mark and the tree below the root, and stops when told', () => {
    const p = fakePage();
    const stop = trackModal(p.root, vi.fn(), p.make);
    expect(p.watching?.target).toBe(p.root);
    expect(p.watching?.options).toMatchObject({ attributes: true, attributeFilter: ['inert'], childList: true, subtree: true });
    stop();
    expect(p.disconnected).toBe(true);
  });
});
