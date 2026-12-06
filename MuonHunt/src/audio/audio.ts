// Sound (plan T06): everything is synthesized with Web Audio, nothing is loaded. The sounds are
// decoration, not data: a tick says a muon reached a detector, not how many were counted.
// Nothing is created before unlock() (the first gesture), and every call is safe without Web Audio at
// all. unlock() builds the context a moment after the click's own frame, because opening the sound
// device and filling the noise takes tens of milliseconds that must not land inside the first click.
import type { AudioApi, Sound } from '../contracts';

/** At most this many muon ticks a second, however often tick() is called. */
export const MAX_TICKS_PER_SECOND = 15;

const MASTER = 0.8;
const SILENT = 0.0001;

interface Graph {
  ctx: AudioContext;
  master: GainNode;
  /** two seconds of white noise, shared by every noisy sound */
  noise: AudioBuffer;
}

interface Wind {
  sources: AudioScheduledSourceNode[];
  gain: GainNode;
  nodes: AudioNode[];
}

function contextClass(): (new () => AudioContext) | undefined {
  const g = globalThis as unknown as { AudioContext?: new () => AudioContext; webkitAudioContext?: new () => AudioContext };
  return g.AudioContext ?? g.webkitAudioContext;
}

/** A small seeded generator, so the noise and the little variations need no Math.random. */
function generator(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createAudio(): AudioApi & { settled(): boolean } {
  const random = generator(0x6d756f6e);
  let graph: Graph | null = null;
  let wind: Wind | null = null;
  let wantWind = false;
  let muted = false;
  let disposed = false;
  // set by unlock(): until then the context, if it is already made, stays asleep and silent
  let unlocked = false;
  let lastTick = -1;

  const swallow = (p: Promise<unknown> | undefined) => void p?.catch?.(() => {});

  function build(): Graph | null {
    const Ctx = contextClass();
    if (!Ctx) return null;
    try {
      const ctx = new Ctx();
      const master = ctx.createGain();
      master.gain.value = MASTER;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -12;
      limiter.knee.value = 6;
      limiter.ratio.value = 14;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.25;
      master.connect(limiter);
      limiter.connect(ctx.destination);
      const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2), ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = random() * 2 - 1;
      return { ctx, master, noise };
    } catch {
      return null;
    }
  }

  /** a gain that rises to `peak` and dies away, feeding `to` */
  function envelope(g: Graph, at: number, peak: number, attack: number, decay: number, to: AudioNode = g.master): GainNode {
    const gain = g.ctx.createGain();
    gain.gain.setValueAtTime(SILENT, at);
    gain.gain.linearRampToValueAtTime(peak, at + attack);
    gain.gain.exponentialRampToValueAtTime(SILENT, at + attack + decay);
    gain.connect(to);
    return gain;
  }

  function tone(g: Graph, type: OscillatorType, from: number, to: number, at: number, peak: number, attack: number, decay: number, out?: AudioNode): void {
    const osc = g.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, at + attack + decay * 0.8);
    const env = envelope(g, at, peak, attack, decay, out);
    osc.connect(env);
    osc.onended = () => {
      osc.disconnect();
      env.disconnect();
    };
    osc.start(at);
    osc.stop(at + attack + decay + 0.05);
  }

  function noiseBurst(g: Graph, filter: BiquadFilterType, from: number, to: number, q: number, at: number, peak: number, attack: number, decay: number): void {
    const source = g.ctx.createBufferSource();
    source.buffer = g.noise;
    const band = g.ctx.createBiquadFilter();
    band.type = filter;
    band.Q.value = q;
    band.frequency.setValueAtTime(from, at);
    if (to !== from) band.frequency.exponentialRampToValueAtTime(to, at + attack + decay);
    const env = envelope(g, at, peak, attack, decay);
    source.connect(band);
    band.connect(env);
    source.onended = () => {
      source.disconnect();
      band.disconnect();
      env.disconnect();
    };
    source.start(at, random() * 0.9);
    source.stop(at + attack + decay + 0.05);
  }

  const sounds: Record<Sound, (g: Graph, t: number) => void> = {
    click(g, t) {
      noiseBurst(g, 'bandpass', 2600, 2600, 2.5, t, 0.6, 0.001, 0.025);
      tone(g, 'sine', 880, 620, t, 0.2, 0.002, 0.045);
    },
    place(g, t) {
      // a case set down on stone, with a little brass
      tone(g, 'sine', 185, 68, t, 0.55, 0.004, 0.17);
      noiseBurst(g, 'lowpass', 1100, 300, 0.7, t, 0.2, 0.002, 0.07);
      tone(g, 'triangle', 523, 521, t + 0.02, 0.035, 0.004, 0.3);
      tone(g, 'sine', 1318, 1316, t + 0.02, 0.014, 0.004, 0.2);
    },
    find(g, t) {
      // a warm bell arpeggio in A major
      [440, 554.37, 659.25, 880].forEach((f, i) => {
        const at = t + i * 0.085;
        tone(g, 'sine', f, f, at, 0.11, 0.008, 1.5);
        tone(g, 'sine', f * 2.01, f * 2.01, at, 0.028, 0.006, 0.7);
        tone(g, 'sine', f * 2.76, f * 2.76, at, 0.012, 0.004, 0.35);
        tone(g, 'triangle', f / 2, f / 2, at, 0.03, 0.03, 0.9);
      });
    },
    miss(g, t) {
      for (const [at, f] of [
        [t, 118],
        [t + 0.23, 92],
      ] as const) {
        tone(g, 'sine', f, f * 0.52, at, 0.34, 0.006, 0.24);
        noiseBurst(g, 'lowpass', 320, 120, 0.8, at, 0.12, 0.004, 0.14);
      }
    },
    star(g, t) {
      [659.25, 830.61, 987.77].forEach((f, i) => {
        const at = t + i * 0.12;
        const decay = i === 2 ? 0.95 : 0.4;
        tone(g, 'triangle', f, f, at, 0.1, 0.006, decay);
        tone(g, 'sine', f * 2, f * 2, at, 0.035, 0.006, decay * 0.7);
        tone(g, 'sine', f * 3.005, f * 3.005, at + 0.01, 0.012, 0.01, decay * 0.5);
      });
    },
    dig(g, t) {
      // stone gives way: a deep thud, a rumble, then falling grit
      tone(g, 'sine', 86, 30, t, 0.5, 0.006, 0.75);
      tone(g, 'triangle', 130, 48, t, 0.14, 0.004, 0.3);
      noiseBurst(g, 'lowpass', 700, 90, 0.6, t, 0.3, 0.01, 0.95);
      for (let i = 0; i < 22; i++) {
        const at = t + 0.05 + random() * 0.9;
        const f = 900 + random() * 2600;
        noiseBurst(g, 'bandpass', f, f * 0.7, 3, at, 0.015 + 0.06 * random() * (1 - (at - t)), 0.002, 0.02 + random() * 0.045);
      }
    },
    page(g, t) {
      for (const [offset, peak, f] of [
        [0, 0.11, 3200],
        [0.05, 0.16, 4300],
        [0.12, 0.085, 2700],
        [0.17, 0.12, 5200],
      ] as const) {
        noiseBurst(g, 'bandpass', f, f * 0.75, 0.9, t + offset, peak, 0.018, 0.07);
      }
    },
  };

  function startWind(): void {
    if (!graph || !unlocked || wind) return;
    const g = graph;
    const { ctx } = g;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(SILENT, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(1, ctx.currentTime + 2.5);
    gain.connect(g.master);
    const nodes: AudioNode[] = [gain];
    const sources: AudioScheduledSourceNode[] = [];

    const layer = (type: BiquadFilterType, frequency: number, q: number, level: number, rate: number) => {
      const source = ctx.createBufferSource();
      source.buffer = g.noise;
      source.loop = true;
      source.playbackRate.value = rate;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      filter.Q.value = q;
      const volume = ctx.createGain();
      volume.gain.value = level;
      source.connect(filter);
      filter.connect(volume);
      volume.connect(gain);
      nodes.push(source, filter, volume);
      sources.push(source);
      source.start();
      return { filter, volume };
    };
    const breathe = (frequency: number, depth: number, target: AudioParam) => {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = frequency;
      const amount = ctx.createGain();
      amount.gain.value = depth;
      lfo.connect(amount);
      amount.connect(target);
      nodes.push(lfo, amount);
      sources.push(lfo);
      lfo.start();
    };

    // the body of the wind and, above it, a thin whistle over the dunes; slow unequal swells
    const low = layer('lowpass', 330, 0.5, 0.085, 0.55);
    const high = layer('bandpass', 760, 3.2, 0.014, 0.83);
    breathe(0.061, 130, low.filter.frequency);
    breathe(0.093, 0.035, low.volume.gain);
    breathe(0.047, 230, high.filter.frequency);
    breathe(0.071, 0.01, high.volume.gain);
    wind = { sources, gain, nodes };
  }

  // winds that are fading out: a fade runs on the context's clock, so it only ends while the clock runs
  const fading = new Set<Wind>();

  /** stop a wind now: no fade, and its nodes let go */
  function cut(old: Wind): void {
    fading.delete(old);
    for (const source of old.sources) {
      try {
        source.stop();
      } catch {
        // already stopped
      }
    }
    for (const node of old.nodes) node.disconnect();
  }

  function stopWind(fade: number): void {
    if (!graph || !wind) return;
    const { ctx } = graph;
    const old = wind;
    wind = null;
    // A fade is scheduled on the context's own clock, which stands still while the context sleeps (muted,
    // or not yet allowed to run): the wind would hang on and be heard again when it wakes. So with no
    // clock running, or no fade asked for, it stops at once.
    if (fade <= 0 || muted || ctx.state !== 'running') {
      cut(old);
      return;
    }
    fading.add(old);
    old.gain.gain.cancelScheduledValues(ctx.currentTime);
    old.gain.gain.setValueAtTime(Math.max(SILENT, old.gain.gain.value), ctx.currentTime);
    old.gain.gain.linearRampToValueAtTime(SILENT, ctx.currentTime + fade);
    for (const s of old.sources) s.stop(ctx.currentTime + fade + 0.05);
    const first = old.sources[0];
    if (first) {
      first.onended = () => {
        fading.delete(old);
        old.nodes.forEach((n) => n.disconnect());
      };
    }
  }

  let waking = false;
  function wake(): void {
    waking = false;
    if (disposed) return;
    graph ??= build();
    if (!graph) return;
    if (muted) {
      for (const old of [...fading]) cut(old);
      swallow(graph.ctx.suspend());
    } else swallow(graph.ctx.resume());
    if (wantWind) startWind();
  }

  const live = (): Graph | null => (!disposed && !muted && unlocked && graph ? graph : null);

  return {
    unlock() {
      if (disposed) return;
      unlocked = true;
      if (graph) {
        wake();
        return;
      }
      if (waking) return;
      waking = true;
      // Opening the sound device and filling the noise takes tens of milliseconds. Do it just after the
      // click's own frame, still inside the browser's user-activation window (so no autoplay warning),
      // and never before a gesture (so the console stays clean in real Chrome).
      setTimeout(wake, 40);
    },
    setMuted(next) {
      if (disposed) return;
      muted = next;
      if (!graph || !unlocked) return;
      // going quiet stops the clock: a wind that was fading out would stall half way and be heard again later
      if (muted) for (const old of [...fading]) cut(old);
      if (muted) swallow(graph.ctx.suspend());
      else swallow(graph.ctx.resume());
    },
    settled() {
      // the gesture has been used and the context is awake, or is meant to sleep (muted): nothing is left to try
      return unlocked && graph !== null && (muted || graph.ctx.state === 'running');
    },
    tick() {
      const g = live();
      if (!g) return;
      const t = g.ctx.currentTime;
      if (lastTick >= 0 && t - lastTick < 1 / MAX_TICKS_PER_SECOND) return;
      lastTick = t;
      const f = 1500 + random() * 1900;
      const loud = 0.55 + random() * 0.45;
      tone(g, 'sine', f, f * 0.8, t, 0.2 * loud, 0.0015, 0.035 + random() * 0.04);
      noiseBurst(g, 'highpass', 5200, 5200, 0.7, t, 0.1 * loud, 0.001, 0.012);
    },
    play(sound) {
      const g = live();
      if (!g) return;
      sounds[sound](g, g.ctx.currentTime + 0.005);
    },
    ambience(on) {
      if (disposed) return;
      wantWind = on;
      if (on) startWind();
      else stopWind(1.2);
    },
    dispose() {
      if (disposed) return;
      stopWind(0);
      for (const old of [...fading]) cut(old);
      disposed = true;
      if (graph) swallow(graph.ctx.close());
      graph = null;
    },
  };
}
