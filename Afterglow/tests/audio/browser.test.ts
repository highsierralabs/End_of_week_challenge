// The real browser environment's animation clock, with the document, the window and the timers
// faked: a paint asked for while the tab is visible may never come once it is hidden, and queued
// controls must still reach the engine (review finding 17, docs/reviews/engine-review-20261203.md;
// the first test is the review's demonstration with its assertion unchanged). The worklet URL that
// browser.ts imports through Vite is replaced, since Node cannot bundle it.
import { afterEach, expect, it, vi } from 'vitest';
import { FRAME_FALLBACK_MS, browserEnv } from '../../src/audio/browser';
import { createHost } from '../../src/audio/host';
vi.mock('../../src/audio/worklet.ts?worker&url', () => ({ default: 'module.js' }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function fakePage() {
  vi.useFakeTimers();
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const win = new EventTarget();
  const paints: FrameRequestCallback[] = [];
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', win);
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn((cb: FrameRequestCallback) => paints.push(cb)),
  );
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  return { doc, paints };
}

it('review 17: queued controls flush when a pending paint becomes hidden', async () => {
  const { doc } = fakePage();
  const sent: string[] = [];
  const host = createHost({
    ...browserEnv(),
    createContext: () =>
      ({
        sampleRate: 48000,
        state: 'running',
        resume: async () => {},
        close: async () => {},
        audioWorklet: { addModule: async () => {} },
        createAnalyser: () => ({ frequencyBinCount: 1024, fftSize: 2048 }),
      }) as unknown as AudioContext,
    createNode: () => ({ port: { postMessage: (m: { id: string }) => sent.push(m.id) }, connect() {}, disconnect() {} }) as unknown as AudioWorkletNode,
  });
  try {
    await host.start();
    host.setParam('fx', 'duck.depth', 0.8);
    doc.hidden = true;
    doc.dispatchEvent(new Event('visibilitychange'));
    host.setParam('fx', 'duck.release', 0.25);
    vi.advanceTimersByTime(2000);
    expect(sent).toEqual(['duck.depth', 'duck.release']);
  } finally {
    await host.dispose();
  }
});

it('a requested paint runs its callback once: at the paint when it comes, else on the fallback timer', () => {
  const { paints } = fakePage();
  const env = browserEnv();
  const cb = vi.fn();
  env.requestFrame(cb);
  expect(paints.length).toBe(1);
  paints[0]!(16);
  expect(cb).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(FRAME_FALLBACK_MS * 2);
  expect(cb).toHaveBeenCalledTimes(1);

  const late = vi.fn();
  env.requestFrame(late);
  vi.advanceTimersByTime(FRAME_FALLBACK_MS - 1);
  expect(late).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(late).toHaveBeenCalledTimes(1);
  paints[1]!(32);
  expect(late).toHaveBeenCalledTimes(1);
});

it('a hidden tab is served by a timer alone', () => {
  const { doc, paints } = fakePage();
  doc.hidden = true;
  const cb = vi.fn();
  browserEnv().requestFrame(cb);
  expect(paints.length).toBe(0);
  vi.advanceTimersByTime(16);
  expect(cb).toHaveBeenCalledTimes(1);
});
