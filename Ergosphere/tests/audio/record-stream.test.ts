// The sound's stream for clips (plan T28 Rev, asked for by plan T32): the host taps its output
// gain once, into a MediaStream destination, only while the sound is running, and lets the tap go
// with the context.
import { describe, expect, it } from 'vitest';
import { SoundHost, type SoundEnv } from '../../src/audio/host';

interface Rec { connects: unknown[]; destinations: number; closed: boolean }

function env(rec: Rec): { env: SoundEnv; finish: () => Promise<void> } {
  let release: (() => void) | null = null;
  return {
    env: {
      createContext() {
        const ctx = {
          state: 'running',
          currentTime: 0,
          destination: { kind: 'speakers' },
          onstatechange: null,
          resume: () => Promise.resolve(),
          suspend: () => Promise.resolve(),
          close() {
            rec.closed = true;
            return Promise.resolve();
          },
          createGain: () => ({
            gain: { value: 0, cancelScheduledValues() {}, setTargetAtTime() {} },
            connect: (to: unknown) => rec.connects.push(to),
            disconnect() {},
          }),
          createMediaStreamDestination() {
            rec.destinations++;
            return { context: ctx, stream: { id: `stream-${rec.destinations}` } };
          },
        };
        return ctx as unknown as AudioContext;
      },
      loadWorklet: () => new Promise<void>((resolve) => { release = resolve; }),
      createNode: () => ({ port: { postMessage() {}, onmessage: null }, onprocessorerror: null, connect() {}, disconnect() {} }) as unknown as AudioWorkletNode,
    },
    async finish() {
      release?.();
      for (let i = 0; i < 5; i++) await Promise.resolve();
    },
  };
}

describe('SoundHost.stream', () => {
  it('is null before the sound runs, then one stream fed from the output gain, made once', async () => {
    const rec: Rec = { connects: [], destinations: 0, closed: false };
    const e = env(rec);
    const host = new SoundHost(e.env);
    expect(host.stream()).toBeNull();
    const started = host.start();
    expect(host.stream()).toBeNull();
    await e.finish();
    await started;
    expect(host.state).toBe('running');
    const a = host.stream();
    const b = host.stream();
    expect(a).not.toBeNull();
    expect(b).toBe(a);
    expect(rec.destinations).toBe(1);
    // The gain feeds the speakers and the tap.
    expect(rec.connects).toHaveLength(2);
    expect(rec.connects[0]).toEqual({ kind: 'speakers' });
  });

  it('lets the tap go with the context', async () => {
    const rec: Rec = { connects: [], destinations: 0, closed: false };
    const e = env(rec);
    const host = new SoundHost(e.env);
    const started = host.start();
    await e.finish();
    await started;
    expect(host.stream()).not.toBeNull();
    await host.dispose();
    expect(rec.closed).toBe(true);
    expect(host.stream()).toBeNull();
  });
});
