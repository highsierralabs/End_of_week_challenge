// Sound (plan T06) against a fake AudioContext: no browser, no speakers.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Sound } from '../../src/contracts';
import { createAudio, MAX_TICKS_PER_SECOND } from '../../src/audio/audio';

const SOUNDS: Sound[] = ['click', 'place', 'find', 'miss', 'star', 'dig', 'page'];

class FakeParam {
  private current = 0;
  /** every value this parameter was told to take */
  values: number[] = [];
  exponentialTargets: number[] = [];
  get value(): number {
    return this.current;
  }
  set value(v: number) {
    this.current = v;
    this.values.push(v);
  }
  setValueAtTime(v: number): this {
    this.current = v;
    this.values.push(v);
    return this;
  }
  linearRampToValueAtTime(v: number): this {
    this.values.push(v);
    return this;
  }
  exponentialRampToValueAtTime(v: number): this {
    this.values.push(v);
    this.exponentialTargets.push(v);
    return this;
  }
  cancelScheduledValues(): this {
    return this;
  }
}

class FakeNode {
  connected: FakeNode[] = [];
  disconnected = false;
  onended: (() => void) | null = null;
  connect<T extends FakeNode>(to: T): T {
    this.connected.push(to);
    return to;
  }
  disconnect(): void {
    this.disconnected = true;
  }
}

class FakeGain extends FakeNode {
  gain = new FakeParam();
}
class FakeSource extends FakeNode {
  started: number[] = [];
  stopped: number[] = [];
  frequency = new FakeParam();
  playbackRate = new FakeParam();
  type = 'sine';
  buffer: unknown = null;
  loop = false;
  start(at = 0): void {
    this.started.push(at);
  }
  stop(at = 0): void {
    this.stopped.push(at);
  }
}
class FakeFilter extends FakeNode {
  type = 'lowpass';
  frequency = new FakeParam();
  Q = new FakeParam();
}
class FakeCompressor extends FakeNode {
  threshold = new FakeParam();
  knee = new FakeParam();
  ratio = new FakeParam();
  attack = new FakeParam();
  release = new FakeParam();
}

let contexts: FakeContext[] = [];

class FakeContext {
  currentTime = 0;
  sampleRate = 44100;
  state: 'suspended' | 'running' | 'closed' = 'suspended';
  destination = new FakeNode();
  gains: FakeGain[] = [];
  sources: FakeSource[] = [];
  filters: FakeFilter[] = [];
  resumes = 0;
  suspends = 0;
  closes = 0;
  constructor() {
    contexts.push(this);
  }
  createGain(): FakeGain {
    const g = new FakeGain();
    this.gains.push(g);
    return g;
  }
  createOscillator(): FakeSource {
    const s = new FakeSource();
    this.sources.push(s);
    return s;
  }
  createBufferSource(): FakeSource {
    const s = new FakeSource();
    this.sources.push(s);
    return s;
  }
  createBiquadFilter(): FakeFilter {
    const f = new FakeFilter();
    this.filters.push(f);
    return f;
  }
  createDynamicsCompressor(): FakeCompressor {
    return new FakeCompressor();
  }
  createBuffer(_channels: number, length: number): { getChannelData(): Float32Array } {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  }
  resume(): Promise<void> {
    this.resumes++;
    this.state = 'running';
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    this.suspends++;
    this.state = 'suspended';
    return Promise.resolve();
  }
  close(): Promise<void> {
    this.closes++;
    this.state = 'closed';
    return Promise.resolve();
  }
}

/** unlock() builds the context a moment after the click: let that moment pass (timers are faked) */
const unlockNow = (audio: { unlock(): void }): void => {
  audio.unlock();
  vi.advanceTimersByTime(100);
};

const started = (c: FakeContext) => c.sources.filter((s) => s.started.length > 0).length;

beforeEach(() => {
  vi.useFakeTimers();
  contexts = [];
  vi.stubGlobal('AudioContext', FakeContext);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('createAudio before unlock', () => {
  it('creates nothing until unlock(), and every call is safe', () => {
    const audio = createAudio();
    expect(() => {
      audio.tick();
      audio.play('find');
      audio.ambience(true);
      audio.ambience(false);
      audio.setMuted(true);
      audio.setMuted(false);
    }).not.toThrow();
    expect(contexts).toHaveLength(0);
  });

  it('is safe in a browser without Web Audio', () => {
    vi.stubGlobal('AudioContext', undefined);
    const audio = createAudio();
    expect(() => {
      unlockNow(audio);
      audio.tick();
      audio.play('dig');
      audio.ambience(true);
      audio.setMuted(true);
      audio.dispose();
    }).not.toThrow();
  });

  it('survives a context that cannot be built', () => {
    vi.stubGlobal(
      'AudioContext',
      class {
        constructor() {
          throw new Error('no audio device');
        }
      },
    );
    const audio = createAudio();
    expect(() => {
      unlockNow(audio);
      audio.play('star');
      audio.tick();
    }).not.toThrow();
  });

  it('exposes the whole contract', () => {
    const audio = createAudio();
    for (const name of ['unlock', 'setMuted', 'tick', 'play', 'ambience', 'dispose'] as const) {
      expect(typeof audio[name]).toBe('function');
    }
  });
});

describe('unlock', () => {
  it('builds one context and wakes it; a second unlock builds no more', () => {
    const audio = createAudio();
    unlockNow(audio);
    unlockNow(audio);
    expect(contexts).toHaveLength(1);
    expect(contexts[0]!.state).toBe('running');
  });

  it('starts the wind asked for before the first gesture', () => {
    const audio = createAudio();
    audio.ambience(true);
    expect(contexts).toHaveLength(0);
    unlockNow(audio);
    const c = contexts[0]!;
    // two noise layers and four slow swells
    expect(started(c)).toBe(6);
    expect(c.sources.filter((s) => s.loop)).toHaveLength(2);
  });
});

describe('the context is made just after the first gesture', () => {
  it('makes nothing before the gesture, however long the page waits', () => {
    createAudio();
    vi.advanceTimersByTime(60_000);
    expect(contexts).toHaveLength(0);
  });

  it('does not build inside the click itself, but a moment after it', () => {
    const audio = createAudio();
    audio.unlock();
    expect(contexts).toHaveLength(0);
    vi.advanceTimersByTime(100);
    expect(contexts).toHaveLength(1);
  });

  it('builds one context however often the gesture comes, and none after dispose', () => {
    const audio = createAudio();
    audio.unlock();
    audio.unlock();
    audio.unlock();
    vi.advanceTimersByTime(100);
    audio.unlock();
    expect(contexts).toHaveLength(1);
    const other = createAudio();
    other.unlock();
    other.dispose();
    vi.advanceTimersByTime(100);
    expect(contexts).toHaveLength(1);
  });

  it('starts the wind that was asked for before the gesture once the context exists', () => {
    const audio = createAudio();
    audio.ambience(true);
    unlockNow(audio);
    expect(contexts).toHaveLength(1);
    expect(started(contexts[0]!)).toBeGreaterThan(0);
  });
});

describe('sounds', () => {
  it.each(SOUNDS)('%s makes sound that is gentle and well formed', (sound) => {
    const audio = createAudio();
    unlockNow(audio);
    const c = contexts[0]!;
    const before = { gains: c.gains.length, sources: c.sources.length };
    audio.play(sound);
    expect(c.sources.length).toBeGreaterThan(before.sources);
    for (const s of c.sources.slice(before.sources)) {
      expect(s.started).toHaveLength(1);
      expect(s.stopped).toHaveLength(1);
      expect(s.stopped[0]!).toBeGreaterThan(s.started[0]!);
    }
    for (const g of c.gains.slice(before.gains)) {
      for (const v of g.gain.values) {
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThan(0);
        // one voice never goes past 0.6 before the master and the limiter
        expect(v).toBeLessThanOrEqual(0.6);
      }
      // an exponential ramp may never aim at zero
      for (const v of g.gain.exponentialTargets) expect(v).toBeGreaterThan(0);
    }
    for (const f of c.filters) {
      for (const v of f.frequency.values) expect(v).toBeGreaterThan(0);
      for (const v of f.frequency.exponentialTargets) expect(v).toBeGreaterThan(0);
    }
  });

  it('all sounds use only the seeded generator', () => {
    const random = vi.spyOn(Math, 'random');
    const audio = createAudio();
    unlockNow(audio);
    for (const s of SOUNDS) audio.play(s);
    audio.tick();
    audio.ambience(true);
    expect(random).not.toHaveBeenCalled();
  });
});

describe('tick', () => {
  it('is limited to about fifteen a second however often it is called', () => {
    const audio = createAudio();
    unlockNow(audio);
    const c = contexts[0]!;
    const base = started(c);
    for (let ms = 0; ms < 1000; ms++) {
      c.currentTime = ms / 1000;
      audio.tick();
    }
    // each tick is a tone and a noise tick
    const ticks = (started(c) - base) / 2;
    expect(ticks).toBeGreaterThan(MAX_TICKS_PER_SECOND - 3);
    expect(ticks).toBeLessThanOrEqual(MAX_TICKS_PER_SECOND + 1);
  });

  it('varies from tick to tick', () => {
    const audio = createAudio();
    unlockNow(audio);
    const c = contexts[0]!;
    const base = c.sources.length;
    for (let i = 0; i < 6; i++) {
      c.currentTime = i * 0.2;
      audio.tick();
    }
    const pitches = c.sources
      .slice(base)
      .filter((s) => s.frequency.values.length > 0 && s.type === 'sine')
      .map((s) => s.frequency.values[0]);
    expect(new Set(pitches).size).toBeGreaterThan(3);
  });
});

describe('mute', () => {
  it('suspends when muted, wakes when not, and makes no sound while muted', () => {
    const audio = createAudio();
    unlockNow(audio);
    const c = contexts[0]!;
    audio.setMuted(true);
    expect(c.state).toBe('suspended');
    const before = c.sources.length;
    audio.play('find');
    audio.tick();
    expect(c.sources.length).toBe(before);
    audio.setMuted(false);
    expect(c.state).toBe('running');
    audio.play('find');
    expect(c.sources.length).toBeGreaterThan(before);
  });

  it('stays asleep when unlocked while muted', () => {
    const audio = createAudio();
    audio.setMuted(true);
    unlockNow(audio);
    const c = contexts[0]!;
    expect(c.state).toBe('suspended');
    audio.play('place');
    expect(started(c)).toBe(0);
  });
});

describe('ambience', () => {
  it('starts once, however often it is asked, and stops after a fade', () => {
    const audio = createAudio();
    unlockNow(audio);
    const c = contexts[0]!;
    audio.ambience(true);
    audio.ambience(true);
    expect(started(c)).toBe(6);
    audio.ambience(false);
    const winds = c.sources.filter((s) => s.loop || s.started.length > 0);
    for (const s of winds) expect(s.stopped.length).toBeGreaterThan(0);
    // and it can come back
    audio.ambience(true);
    expect(started(c)).toBe(12);
  });

  it('keeps the wind layers quiet under the master', () => {
    const audio = createAudio();
    unlockNow(audio);
    audio.ambience(true);
    const c = contexts[0]!;
    const master = c.gains[0]!;
    const windOut = c.gains.find((g) => g.connected.includes(master))!;
    const layers = c.gains.filter((g) => g.connected.includes(windOut));
    expect(layers).toHaveLength(2);
    const loudest = layers.map((g) => Math.max(...g.gain.values));
    for (const level of loudest) expect(level).toBeLessThanOrEqual(0.1);
    expect(loudest.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(0.15);
  });
});

describe('dispose', () => {
  it('closes the context and makes later calls harmless', () => {
    const audio = createAudio();
    unlockNow(audio);
    audio.ambience(true);
    const c = contexts[0]!;
    audio.dispose();
    audio.dispose();
    expect(c.closes).toBe(1);
    const sources = c.sources.length;
    audio.play('find');
    audio.tick();
    unlockNow(audio);
    audio.ambience(true);
    expect(c.sources.length).toBe(sources);
    expect(contexts).toHaveLength(1);
  });
});

describe('a wind that is stopped while the clock is not running', () => {
  it('stops at once, and lets go of its nodes, when the sound is muted (a fade would never end)', () => {
    const audio = createAudio();
    unlockNow(audio);
    audio.ambience(true);
    const c = contexts[0]!;
    audio.setMuted(true);
    expect(c.state).toBe('suspended');
    const winds = c.sources.filter((s) => s.loop || s.started.length > 0);
    expect(winds.length).toBeGreaterThan(0);
    audio.ambience(false);
    for (const s of winds) {
      // stopped now (time 0), not scheduled for the end of a fade on a clock that stands still
      expect(s.stopped).toEqual([0]);
      expect(s.disconnected).toBe(true);
    }
    // and it does not come back when the sound does
    const before = winds.map((s) => s.stopped.length);
    audio.setMuted(false);
    expect(winds.map((s) => s.stopped.length)).toEqual(before);
  });

  it('fades out as before while the clock runs, and is cut if the sound is muted half way', () => {
    const audio = createAudio();
    unlockNow(audio);
    audio.ambience(true);
    const c = contexts[0]!;
    audio.ambience(false);
    const winds = c.sources.filter((s) => s.loop || s.started.length > 0);
    for (const s of winds) {
      expect(s.stopped).toHaveLength(1);
      expect(s.stopped[0]).toBeGreaterThan(1);
      expect(s.disconnected).toBe(false);
    }
    audio.setMuted(true);
    for (const s of winds) {
      expect(s.stopped.length).toBe(2);
      expect(s.disconnected).toBe(true);
    }
  });

  it('is cut at once on dispose, fade or none', () => {
    const audio = createAudio();
    unlockNow(audio);
    audio.ambience(true);
    const c = contexts[0]!;
    const winds = c.sources.filter((s) => s.loop || s.started.length > 0);
    audio.dispose();
    for (const s of winds) {
      expect(s.stopped).toEqual([0]);
      expect(s.disconnected).toBe(true);
    }
  });

  it('is cut when the context never woke (the browser kept it asleep)', () => {
    const audio = createAudio();
    unlockNow(audio);
    audio.ambience(true);
    const c = contexts[0]!;
    c.state = 'suspended';
    const winds = c.sources.filter((s) => s.loop || s.started.length > 0);
    audio.ambience(false);
    for (const s of winds) expect(s.stopped).toEqual([0]);
  });
});

describe('settled', () => {
  it('is false before the first gesture, and true once the context is awake, or meant to sleep', () => {
    const audio = createAudio();
    expect(audio.settled()).toBe(false);
    audio.unlock();
    // the wake-up comes a moment after the click
    expect(audio.settled()).toBe(false);
    vi.advanceTimersByTime(100);
    expect(audio.settled()).toBe(true);
    const muted = createAudio();
    muted.setMuted(true);
    unlockNow(muted);
    expect(muted.settled()).toBe(true);
  });

  it('stays false while the browser keeps the context asleep, so the next gesture tries again', () => {
    const audio = createAudio();
    unlockNow(audio);
    contexts[0]!.state = 'suspended';
    expect(audio.settled()).toBe(false);
    audio.unlock();
    expect(contexts[0]!.resumes).toBeGreaterThan(1);
  });
});
