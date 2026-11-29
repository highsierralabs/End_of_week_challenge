// Bounded work: every sounding thing is a voice on a channel strip of its layer's desk, and
// there are 24 strips in all. A voice owns a patch (the nodes it created), is silenced early
// if something more important needs its strip, and has its nodes disconnected once it has
// ended. Outside its span a voice puts out exact zeros, which, with one voice to a strip, is
// what makes an offline render the same to the last bit every time (see sumInto).

import { planStrip, willFade, type DeskName, type VoiceSlot } from './logic';

/** Running totals, read by the lab page through inspectAudio(). */
export interface Counters {
  /** Voice nodes alive now, their high-water mark, and how many were ever made. */
  nodes: number;
  nodesPeak: number;
  created: number;
  /** Most voices ever sounding at one instant, over all desks. */
  voicesPeak: number;
  stolen: number;
  refused: number;
  /** Exceptions swallowed by the engine's guard; stays 0 in normal use. */
  errors: number;
}

export const newCounters = (): Counters => ({ nodes: 0, nodesPeak: 0, created: 0, voicesPeak: 0, stolen: 0, refused: 0, errors: 0 });

/** The nodes of one voice: created through here so that they can all be let go together. */
export class Patch {
  private readonly nodes: AudioNode[] = [];
  private readonly sources: AudioScheduledSourceNode[] = [];
  private dead = false;

  constructor(
    readonly ctx: BaseAudioContext,
    private readonly counters: Counters,
  ) {}

  private track<T extends AudioNode>(node: T): T {
    this.nodes.push(node);
    const c = this.counters;
    c.created++;
    c.nodes++;
    if (c.nodes > c.nodesPeak) c.nodesPeak = c.nodes;
    return node;
  }

  gain(value: number): GainNode {
    const g = this.track(this.ctx.createGain());
    g.gain.value = value;
    return g;
  }

  osc(shape: 'sine' | 'triangle', hz: number): OscillatorNode {
    const o = this.track(this.ctx.createOscillator());
    o.type = shape;
    o.frequency.value = hz;
    this.sources.push(o);
    return o;
  }

  /** An oscillator with a spectrum of its own. */
  wave(spectrum: PeriodicWave, hz: number): OscillatorNode {
    const o = this.track(this.ctx.createOscillator());
    o.setPeriodicWave(spectrum);
    o.frequency.value = hz;
    this.sources.push(o);
    return o;
  }

  source(buffer: AudioBuffer, loop: boolean): AudioBufferSourceNode {
    const s = this.track(this.ctx.createBufferSource());
    s.buffer = buffer;
    s.loop = loop;
    this.sources.push(s);
    return s;
  }

  filter(type: BiquadFilterType, hz: number, q: number): BiquadFilterNode {
    const f = this.track(this.ctx.createBiquadFilter());
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    return f;
  }

  panner(pan: number): StereoPannerNode {
    const p = this.track(this.ctx.createStereoPanner());
    p.pan.value = pan;
    return p;
  }

  /** Stop every source at a time (a source may be told to stop more than once; the last wins). */
  stopAt(time: number): void {
    for (const s of this.sources) {
      try {
        s.stop(time);
      } catch {
        // Not started: nothing to stop.
      }
    }
  }

  dispose(): void {
    if (this.dead) return;
    this.dead = true;
    for (const s of this.sources) {
      try {
        s.stop();
      } catch {
        // Never started, or already ended.
      }
    }
    for (const n of this.nodes) {
      try {
        n.disconnect();
      } catch {
        // Already disconnected.
      }
    }
    this.counters.nodes -= this.nodes.length;
    this.nodes.length = 0;
    this.sources.length = 0;
  }
}

/**
 * Connect any number of nodes to one destination two at a time, through unity gains made in
 * `patch`. A browser sums the connections to an input in no fixed order, and floating-point
 * addition gives the same bits in either order for two terms but not for three; pairing them
 * off keeps a render repeatable to the last bit.
 */
export function sumInto(patch: Patch, nodes: readonly AudioNode[], dest: AudioNode): void {
  let level = [...nodes];
  while (level.length > 2) {
    const next: AudioNode[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const a = level[i]!;
      const b = level[i + 1];
      if (!b) {
        next.push(a);
        continue;
      }
      const pair = patch.gain(1);
      a.connect(pair);
      b.connect(pair);
      next.push(pair);
    }
    level = next;
  }
  for (const node of level) node.connect(dest);
}

export interface Voice extends VoiceSlot {
  readonly desk: DeskName;
  readonly patch: Patch;
  /** Last node of the voice; its gain is the voice's level, and closes to exact zero at the end. */
  readonly out: GainNode;
  readonly level: number;
  /** Where the strip's panner is set for this voice. */
  readonly pan: number;
  start: number;
  end: number;
  dying: boolean;
}

/** Something sounding outside the strips (a pad chord): just nodes to let go of when it ends. */
export interface Loose {
  readonly patch: Patch;
  end: number;
}

/** A stolen voice fades over this many seconds. */
const STEAL_FADE = 0.012;
/** Every voice closes to exact zero over its last few milliseconds. */
const CLOSE = 0.003;
/** A voice's nodes are let go this long after it ends. */
const LINGER = 0.1;

export class VoicePool {
  private voices: Voice[] = [];
  private loose: Loose[] = [];
  private nextId = 1;

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly desks: Readonly<Record<DeskName, readonly StereoPannerNode[]>>,
    private readonly counters: Counters,
  ) {}

  /**
   * Ask for a voice sounding over [start, end) on a desk, placed at `pan`. Returns null when
   * every strip is held by something more important; otherwise the voice, its output gain
   * already connected to its strip. A voice with a known end closes itself; a held voice
   * (end = Infinity) must be given one later with release().
   */
  spawn(desk: DeskName, start: number, end: number, priority: number, level: number, pan = 0): Voice | null {
    const strips = this.desks[desk];
    const mine = this.voices.filter((v) => v.desk === desk);
    const plan = planStrip(mine, strips.length, start, end, priority, this.ctx.currentTime);
    if (!plan) {
      this.counters.refused++;
      return null;
    }
    const now = this.ctx.currentTime;
    let dropped = Infinity;
    for (const id of plan.steal) {
      const victim = mine.find((v) => v.id === id);
      if (!victim) continue;
      if (!willFade(victim, start, now)) dropped = Math.min(dropped, victim.start);
      this.steal(victim, start);
    }
    const together = this.together(start, end);
    if (together > this.counters.voicesPeak) this.counters.voicesPeak = together;
    const strip = strips[plan.strip]!;
    if (dropped < Infinity) {
      // A voice dropped before it sounded takes its booking of the strip's panner with it.
      // Bookings cannot be withdrawn one at a time, so later ones are withdrawn and made again.
      strip.pan.cancelScheduledValues(dropped);
      for (const v of this.voices) if (v.desk === desk && v.strip === plan.strip && v.start >= dropped) strip.pan.setValueAtTime(v.pan, v.start);
    }
    strip.pan.setValueAtTime(pan, start);
    const patch = new Patch(this.ctx, this.counters);
    const out = patch.gain(level);
    out.connect(strip);
    const voice: Voice = { id: this.nextId++, desk, strip: plan.strip, priority, start, end, level, pan, patch, out, dying: false };
    if (end !== Infinity) this.close(voice, end);
    this.voices.push(voice);
    return voice;
  }

  /**
   * The most voices that will sound at one instant within [start, end) once a newcomer joins
   * them there. The count can only peak where some voice starts, so those instants are enough.
   * Voices in the few milliseconds of a steal fade are not counted.
   */
  private together(start: number, end: number): number {
    let most = 0;
    const live = this.voices.filter((v) => !v.dying);
    const instants = [start, ...live.filter((v) => v.start > start && v.start < end).map((v) => v.start)];
    for (const t of instants) {
      let n = 1;
      for (const v of live) if (v.start <= t && v.end > t) n++;
      if (n > most) most = n;
    }
    return most;
  }

  private close(v: Voice, end: number): void {
    v.out.gain.setValueAtTime(v.level, Math.max(v.start, end - CLOSE));
    v.out.gain.linearRampToValueAtTime(0, end);
  }

  private steal(v: Voice, at: number): void {
    this.counters.stolen++;
    if (!willFade(v, at, this.ctx.currentTime)) {
      // Not sounding yet: it simply never happens.
      v.patch.dispose();
      this.voices = this.voices.filter((other) => other !== v);
      return;
    }
    const t = Math.max(at, this.ctx.currentTime);
    v.out.gain.cancelScheduledValues(t);
    v.out.gain.setValueAtTime(v.level, t);
    v.out.gain.linearRampToValueAtTime(0, t + STEAL_FADE);
    v.patch.stopAt(t + STEAL_FADE + 0.004);
    v.end = t + STEAL_FADE;
    v.dying = true;
  }

  /** A held voice has been told to fade: it closes, and its sources stop, at `end`. */
  release(v: Voice, end: number): void {
    if (v.end !== Infinity) return;
    v.end = end;
    this.close(v, end);
    v.patch.stopAt(end);
  }

  /** A patch for something that sounds outside the strips; it is let go after `end`. */
  adopt(end: number): Loose {
    const item: Loose = { patch: new Patch(this.ctx, this.counters), end };
    this.loose.push(item);
    return item;
  }

  /** Let go of an adopted patch at once, without waiting for its end. */
  discard(item: Loose): void {
    item.patch.dispose();
    item.end = -Infinity;
    this.loose = this.loose.filter((other) => other !== item);
  }

  /** Let go of the nodes of everything that has ended. */
  sweep(now: number): void {
    if (this.voices.some((v) => v.end + LINGER < now)) {
      const keep: Voice[] = [];
      for (const v of this.voices) {
        if (v.end + LINGER < now) v.patch.dispose();
        else keep.push(v);
      }
      this.voices = keep;
    }
    if (this.loose.some((l) => l.end + LINGER < now)) {
      const keep: Loose[] = [];
      for (const l of this.loose) {
        if (l.end + LINGER < now) l.patch.dispose();
        else keep.push(l);
      }
      this.loose = keep;
    }
  }

  /** Voices sounding at this instant, over all desks. */
  sounding(now: number): number {
    return this.voices.reduce((n, v) => n + (v.start <= now && v.end > now ? 1 : 0), 0);
  }

  clear(): void {
    for (const v of this.voices) v.patch.dispose();
    for (const l of this.loose) l.patch.dispose();
    this.voices = [];
    this.loose = [];
  }
}
