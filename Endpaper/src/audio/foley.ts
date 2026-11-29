// Foley: the small sounds of the bath. Drops and droplets are bubbles (a sine that chirps
// upward as it dies, after a tick of impact noise); tools part the water as filtered noise
// that follows their speed; the paper rustles down, settles, peels off wet and drips.

import { renderSprinkle, SPRINKLE_TAIL, type Samples } from './dsp';
import { holdThenFall, type Mixer } from './graph';
import { clamp, clamp01, dropFoley, panFor, PRIORITY, radiusNorm, sprinklePlan, strokeFoley } from './logic';
import { type Rng } from './rng';
import { sumInto, type Voice, type VoicePool } from './voices';

/** Voice levels, before the foley bus. Set by measurement: see scripts/audio-check.mjs. */
const LEVEL = {
  drop: 0.45,
  tick: 0.22,
  thump: 0.3,
  sprinkle: 0.21,
  stroke: 0.92,
  gurgle: 0.48,
  swirl: 0.47,
  rustle: 0.27,
  settle: 0.5,
  peel: 0.5,
  skim: 0.53,
  ui: 0.07,
} as const;

const MAX_STROKES = 4;
/** A tool or sheet that has reported nothing for this long is taken to have gone away. */
const STROKE_TIMEOUT = 8;
const SHEET_TIMEOUT = 1.5;
/** Level and filter updates closer together than this are skipped. */
const UPDATE_GAP = 0.015;

interface StrokeSound {
  readonly voice: Voice;
  readonly tines: number;
  readonly soften: BiquadFilterNode;
  readonly body: BiquadFilterNode;
  readonly bodyLevel: GainNode;
  readonly gurgle: BiquadFilterNode;
  readonly gurgleLevel: GainNode;
  readonly pan: StereoPannerNode;
  touched: number;
  updated: number;
}

interface SheetSound {
  readonly voice: Voice | null;
  readonly tone: BiquadFilterNode | null;
  readonly level: GainNode | null;
  readonly grit: GainNode | null;
  progress: number;
  touched: number;
  updated: number;
  done: boolean;
}

const UI_SOUNDS = {
  tap: [[1040, 0, 0.035]],
  pick: [[784, 0, 0.04], [1175, 0.045, 0.05]],
  save: [[659, 0, 0.06], [880, 0.07, 0.06], [1319, 0.14, 0.09]],
} as const satisfies Record<string, readonly (readonly [number, number, number])[]>;

export type UiKind = keyof typeof UI_SOUNDS;

function curve(points: number, at: (t: number) => number): Samples {
  const out = new Float32Array(points);
  for (let i = 0; i < points; i++) out[i] = at(i / (points - 1));
  return out;
}

/** Half a sine arch over 0..1, never negative. */
const arch = (t: number): number => Math.max(0, Math.sin(Math.PI * t));

/** Attack to `peak`, exponential fall to a thousandth of it at `length`, then exactly zero. */
function pluckEnvelope(param: AudioParam, t: number, peak: number, attack: number, length: number): void {
  param.setValueAtTime(0, t);
  param.linearRampToValueAtTime(peak, t + attack);
  param.exponentialRampToValueAtTime(peak * 0.001, t + length);
  param.linearRampToValueAtTime(0, t + length + 0.004);
}

/** Rendered sprinkles are kept for reuse: this many kinds, this many takes of each. */
const BANK_KINDS = 6;
const BANK_TAKES = 2;

export class Foley {
  private readonly strokes = new Map<number, StrokeSound>();
  private readonly bank = new Map<string, { takes: AudioBuffer[]; turn: number }>();
  private lay: SheetSound | null = null;
  private lift: SheetSound | null = null;
  /** When the last drip of the sheet last lifted falls. */
  private dripsUntil = -1;

  constructor(
    private readonly mix: Mixer,
    private readonly pool: VoicePool,
    private readonly rng: Rng,
  ) {}

  // -------------------------------------------------------------------------------------------
  // Drops

  drop(now: number, x: number, r: number): void {
    this.plip(now, x, r, 1, PRIORITY.event);
  }

  /** One drop: impact tick, then the bubble a few milliseconds later; big drops add a low thump. */
  private plip(t: number, x: number, r: number, scale: number, priority: number): void {
    const sound = dropFoley(r);
    const rn = radiusNorm(r);
    const freq = sound.freq * (0.9 + 0.2 * this.rng());
    const delay = 0.004 + 0.012 * rn;
    const end = t + delay + sound.length + 0.02;
    const v = this.pool.spawn('foley', t, end, priority, LEVEL.drop * sound.level * scale, panFor(x));
    if (!v) return;
    const p = v.patch;
    const parts: AudioNode[] = [];

    const bubble = p.osc('sine', freq);
    const bubbleEnv = p.gain(0);
    bubble.frequency.setValueAtTime(freq, t + delay);
    bubble.frequency.exponentialRampToValueAtTime(freq * sound.rise, t + delay + sound.length);
    pluckEnvelope(bubbleEnv.gain, t + delay, 1, 0.002, sound.length);
    bubble.connect(bubbleEnv);
    bubble.start(t + delay);
    parts.push(bubbleEnv);

    const tick = p.source(this.mix.white, false);
    const tickBand = p.filter('bandpass', 1800 + freq * 0.6, 0.9);
    const tickEnv = p.gain(0);
    pluckEnvelope(tickEnv.gain, t, LEVEL.tick, 0.0007, 0.007 + 0.006 * rn);
    tick.connect(tickBand);
    tickBand.connect(tickEnv);
    tick.start(t, this.rng() * 1.8, 0.03);
    parts.push(tickEnv);

    if (rn > 0.35) {
      const thump = p.osc('sine', 170);
      const thumpEnv = p.gain(0);
      thump.frequency.setValueAtTime(170, t);
      thump.frequency.exponentialRampToValueAtTime(85, t + 0.05);
      pluckEnvelope(thumpEnv.gain, t, LEVEL.thump * (rn - 0.35) * 1.5, 0.004, 0.06);
      thump.connect(thumpEnv);
      thump.start(t);
      parts.push(thumpEnv);
    }
    sumInto(p, parts, v.out);
    p.stopAt(end);
  }

  /**
   * A flick of the brush: all the droplets in one buffer, one voice. Rendering a buffer is the
   * one costly thing the foley does on the main thread, so buffers are kept and reused: a few
   * takes of each kind of sprinkle, played back a little faster or slower each time and
   * placed by the strip's panner, so that a brush dragged across the bath costs next to nothing.
   */
  sprinkle(now: number, x: number, count: number, spread: number): void {
    const plan = sprinklePlan(count, spread);
    if (plan.grains < 1) return;
    const seconds = Math.max(0.05, Math.round(plan.seconds * 20) / 20);
    const rate = 0.94 + 0.12 * this.rng();
    const end = now + (seconds + SPRINKLE_TAIL) / rate;
    const v = this.pool.spawn('foley', now, end, PRIORITY.event, LEVEL.sprinkle, panFor(x));
    if (!v) return;
    const kind = `${plan.grains}|${plan.bed.toFixed(2)}|${seconds}`;
    let entry = this.bank.get(kind);
    if (!entry) {
      if (this.bank.size >= BANK_KINDS) {
        const oldest = this.bank.keys().next();
        if (!oldest.done) this.bank.delete(oldest.value);
      }
      entry = { takes: [], turn: 0 };
      this.bank.set(kind, entry);
    }
    if (entry.takes.length < BANK_TAKES) {
      const { left, right } = renderSprinkle({ ...plan, seconds, pan: 0 }, this.mix.ctx.sampleRate, this.rng);
      entry.takes.push(this.mix.buffer([left, right]));
    }
    const src = v.patch.source(entry.takes[entry.turn++ % entry.takes.length]!, false);
    src.playbackRate.value = rate;
    src.connect(v.out);
    src.start(now);
    v.patch.stopAt(end);
  }

  // -------------------------------------------------------------------------------------------
  // Tools

  strokeStart(now: number, id: number, x: number, tines: number): void {
    this.strokeEnd(now, id);
    if (this.strokes.size >= MAX_STROKES) {
      const oldest = this.strokes.keys().next();
      if (!oldest.done) this.strokeEnd(now, oldest.value);
    }
    const v = this.pool.spawn('foley', now, Infinity, PRIORITY.held, 1);
    if (!v) return;
    const p = v.patch;
    const shape = strokeFoley(0, tines);
    const src = p.source(this.mix.pink, true);
    const body = p.filter('bandpass', shape.centre, shape.q);
    const bodyLevel = p.gain(0);
    const gurgle = p.filter('bandpass', 260, 3.2);
    const gurgleLevel = p.gain(0);
    const soften = p.filter('lowpass', shape.soften, 0.5);
    const pan = p.panner(panFor(x));
    src.connect(body);
    body.connect(bodyLevel);
    bodyLevel.connect(soften);
    src.connect(gurgle);
    gurgle.connect(gurgleLevel);
    gurgleLevel.connect(soften);
    soften.connect(pan);
    pan.connect(v.out);
    src.start(now, this.rng() * 1.8);
    this.strokes.set(id, { voice: v, tines, soften, body, bodyLevel, gurgle, gurgleLevel, pan, touched: now, updated: -1 });
  }

  strokeMove(now: number, id: number, x: number, speed: number): void {
    const s = this.strokes.get(id);
    if (!s) return;
    s.touched = now;
    if (now - s.updated < UPDATE_GAP) return;
    s.updated = now;
    const shape = strokeFoley(speed, s.tines);
    s.body.frequency.setTargetAtTime(shape.centre, now, 0.05);
    s.soften.frequency.setTargetAtTime(shape.soften, now, 0.05);
    holdThenFall(s.bodyLevel.gain, LEVEL.stroke * shape.level, now, 0.04, 0.16, 0.1);
    holdThenFall(s.gurgleLevel.gain, LEVEL.gurgle * shape.gurgle, now, 0.05, 0.16, 0.1);
    s.gurgle.frequency.setTargetAtTime(170 + 260 * this.rng(), now, 0.07);
    s.pan.pan.setTargetAtTime(panFor(x), now, 0.06);
  }

  strokeEnd(now: number, id: number): void {
    const s = this.strokes.get(id);
    if (!s) return;
    this.strokes.delete(id);
    for (const g of [s.bodyLevel.gain, s.gurgleLevel.gain]) {
      g.cancelScheduledValues(now);
      g.setTargetAtTime(0, now, 0.04);
    }
    this.pool.release(s.voice, now + 0.5);
  }

  /** A twirl on the spot: a band of noise that goes round, in pitch and in the stereo field. */
  swirl(now: number, x: number, turns: number, duration: number): void {
    const d = clamp(duration, 0.15, 6);
    const n = clamp(turns, 0.25, 12);
    const v = this.pool.spawn('foley', now, now + d + 0.03, PRIORITY.gesture, LEVEL.swirl);
    if (!v) return;
    const p = v.patch;
    const points = clamp(Math.ceil(d * 90), 24, 512);
    const centre = panFor(x);
    const phase = this.rng() * 2 * Math.PI;
    const src = p.source(this.mix.pink, true);
    const band = p.filter('bandpass', 700, 1.4);
    const env = p.gain(0);
    const pan = p.panner(centre);
    band.frequency.setValueCurveAtTime(curve(points, (t) => 700 * 2 ** (0.8 * Math.sin(2 * Math.PI * n * t + phase))), now, d);
    env.gain.setValueCurveAtTime(curve(points, (t) => arch(t) ** 0.6 * (0.65 + 0.35 * Math.cos(4 * Math.PI * n * t + phase))), now, d);
    pan.pan.setValueCurveAtTime(curve(points, (t) => clamp(centre + 0.3 * Math.sin(2 * Math.PI * n * t + phase), -1, 1)), now, d);
    src.connect(band);
    band.connect(env);
    env.connect(pan);
    pan.connect(v.out);
    src.start(now, this.rng() * 1.8);
    p.stopAt(now + d + 0.02);
  }

  /** The bath skimmed clean: one sweep of noise across the tray, left to right. */
  clear(now: number): void {
    this.dropSheets(now);
    const d = 0.8;
    const v = this.pool.spawn('foley', now, now + d + 0.03, PRIORITY.gesture, LEVEL.skim);
    if (!v) return;
    const p = v.patch;
    const src = p.source(this.mix.pink, true);
    const band = p.filter('bandpass', 500, 1.2);
    const env = p.gain(0);
    const pan = p.panner(-0.6);
    band.frequency.setValueCurveAtTime(curve(48, (t) => 500 * 2 ** (2.1 * arch(t) ** 1.5 + 0.6 * t)), now, d);
    env.gain.setValueCurveAtTime(curve(48, (t) => arch(t) ** 1.4), now, d);
    pan.pan.setValueCurveAtTime(curve(48, (t) => -0.6 + 1.2 * t), now, d);
    src.connect(band);
    band.connect(env);
    env.connect(pan);
    pan.connect(v.out);
    src.start(now, this.rng() * 1.8);
    p.stopAt(now + d + 0.02);
  }

  // -------------------------------------------------------------------------------------------
  // Paper

  /** The sheet going down: a rustle as the contact line advances, then a muffled settle. */
  paperLay(now: number, progress: number): void {
    if (this.lift) this.endSheet(now, this.lift);
    this.lift = null;
    this.lay = this.sheet(now, progress, this.lay, 'lay');
  }

  /** The sheet coming off: a wet peel as it lifts, then a few drips. */
  paperLift(now: number, progress: number): void {
    if (this.lay) this.endSheet(now, this.lay);
    this.lay = null;
    this.lift = this.sheet(now, progress, this.lift, 'lift');
  }

  private sheet(now: number, progress: number, current: SheetSound | null, kind: 'lay' | 'lift'): SheetSound {
    let s = current;
    // A sheet that finished, went quiet and was let go, or whose progress fell back, is a new sheet.
    const finished = s !== null && s.done && (progress < 1 || now - s.touched > 1);
    const dropped = s !== null && !s.done && s.voice !== null && s.voice.end !== Infinity;
    if (s && (finished || dropped || progress < s.progress - 0.25)) {
      this.endSheet(now, s);
      s = null;
    }
    if (!s) s = this.startSheet(now, progress, kind);
    const dt = now - s.updated;
    if (!s.done && s.level && s.tone && s.grit && dt >= UPDATE_GAP) {
      // Loudness follows how fast the sheet is moving; a first report has no rate yet.
      const rate = s.updated < 0 ? 0.6 : Math.max(0, progress - s.progress) / dt;
      const amount = (rate * 1.6) / (rate * 1.6 + 1);
      s.updated = now;
      s.progress = progress;
      if (kind === 'lay') {
        // Duller as more of the sheet is down.
        s.tone.frequency.setTargetAtTime(4200 - 2000 * progress, now, 0.06);
        holdThenFall(s.level.gain, LEVEL.rustle * amount, now, 0.04, 0.14, 0.1);
        holdThenFall(s.grit.gain, LEVEL.rustle * 0.35 * amount, now, 0.04, 0.14, 0.1);
      } else {
        // The peel rises in pitch as less of the sheet holds on.
        s.tone.frequency.setTargetAtTime(800 + 1900 * progress, now, 0.06);
        holdThenFall(s.level.gain, LEVEL.peel * amount, now, 0.04, 0.14, 0.1);
        holdThenFall(s.grit.gain, LEVEL.peel * 0.6 * amount, now, 0.04, 0.14, 0.1);
      }
    }
    s.touched = now;
    if (progress >= 1 && !s.done) {
      s.done = true;
      s.progress = 1;
      this.endSheet(now, s);
      if (kind === 'lay') this.settle(now);
      else this.drips(now);
    }
    return s;
  }

  private startSheet(now: number, progress: number, kind: 'lay' | 'lift'): SheetSound {
    const silent: SheetSound = { voice: null, tone: null, level: null, grit: null, progress, touched: now, updated: -1, done: false };
    // A sheet reported only once, already down or already off, gets just its ending.
    if (progress >= 1) return silent;
    const v = this.pool.spawn('foley', now, Infinity, PRIORITY.held, 1);
    if (!v) return silent;
    const p = v.patch;
    const level = p.gain(0);
    const grit = p.gain(0);
    let tone: BiquadFilterNode;
    if (kind === 'lay') {
      // Crinkle through a wide, fairly high band, with a breath of air under the sheet.
      const paper = p.source(this.mix.crackle, true);
      tone = p.filter('bandpass', 4200, 0.6);
      const soften = p.filter('lowpass', 6500, 0.5);
      paper.connect(tone);
      tone.connect(soften);
      soften.connect(level);
      const air = p.source(this.mix.pink, true);
      const airBand = p.filter('lowpass', 420, 0.5);
      air.connect(airBand);
      airBand.connect(grit);
      paper.start(now, this.rng() * 1.8);
      air.start(now, this.rng() * 1.8);
    } else {
      // A resonant band that climbs, with sticky little ticks from the crinkle noise.
      const wet = p.source(this.mix.pink, true);
      tone = p.filter('bandpass', 800, 3.5);
      wet.connect(tone);
      tone.connect(level);
      const sticky = p.source(this.mix.crackle, true);
      const stickyBand = p.filter('bandpass', 1700, 1.1);
      sticky.connect(stickyBand);
      stickyBand.connect(grit);
      wet.start(now, this.rng() * 1.8);
      sticky.start(now, this.rng() * 1.8);
    }
    level.connect(v.out);
    grit.connect(v.out);
    return { voice: v, tone, level, grit, progress, touched: now, updated: -1, done: false };
  }

  private endSheet(now: number, s: SheetSound): void {
    if (!s.voice || s.voice.end !== Infinity) return;
    for (const g of [s.level, s.grit]) {
      if (!g) continue;
      g.gain.cancelScheduledValues(now);
      g.gain.setTargetAtTime(0, now, 0.05);
    }
    this.pool.release(s.voice, now + 0.6);
  }

  /** The sheet lands: a soft low breath of noise over a faint thud. */
  private settle(now: number): void {
    const v = this.pool.spawn('foley', now, now + 0.5, PRIORITY.gesture, LEVEL.settle);
    if (!v) return;
    const p = v.patch;
    const src = p.source(this.mix.pink, true);
    const low = p.filter('lowpass', 240, 0.7);
    const env = p.gain(0);
    env.gain.setValueAtTime(0, now);
    env.gain.linearRampToValueAtTime(1, now + 0.035);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    env.gain.linearRampToValueAtTime(0, now + 0.43);
    src.connect(low);
    low.connect(env);
    env.connect(v.out);
    src.start(now, this.rng() * 1.8);
    const thud = p.osc('sine', 78);
    const thudEnv = p.gain(0);
    thud.frequency.setValueAtTime(78, now);
    thud.frequency.exponentialRampToValueAtTime(52, now + 0.16);
    pluckEnvelope(thudEnv.gain, now, 0.5, 0.012, 0.2);
    thud.connect(thudEnv);
    thudEnv.connect(v.out);
    thud.start(now);
    p.stopAt(now + 0.48);
  }

  /** Three to five drips off the lifted sheet, slowing down. */
  private drips(now: number): void {
    // One sheet drips at a time.
    if (now < this.dripsUntil) return;
    const count = 3 + Math.floor(this.rng() * 3);
    let t = now + 0.12;
    for (let i = 0; i < count; i++) {
      t += 0.1 + (0.12 + 0.1 * i) * this.rng();
      this.plip(t, clamp01(0.5 + (this.rng() - 0.5) * 0.7), 0.007 + 0.016 * this.rng(), 0.7, PRIORITY.ambient);
    }
    this.dripsUntil = t;
  }

  // -------------------------------------------------------------------------------------------
  // Interface

  ui(now: number, kind: UiKind): void {
    for (const [hz, at, length] of UI_SOUNDS[kind]) {
      const t = now + at;
      const v = this.pool.spawn('ui', t, t + length + 0.01, PRIORITY.ambient, LEVEL.ui);
      if (!v) continue;
      const osc = v.patch.osc('sine', hz);
      const env = v.patch.gain(0);
      pluckEnvelope(env.gain, t, 1, 0.0015, length);
      osc.connect(env);
      env.connect(v.out);
      osc.start(t);
      v.patch.stopAt(t + length + 0.008);
    }
  }

  // -------------------------------------------------------------------------------------------
  // Housekeeping

  /** Let go of tools and sheets that stopped reporting without saying goodbye. */
  tick(now: number): void {
    for (const [id, s] of this.strokes) if (now - s.touched > STROKE_TIMEOUT) this.strokeEnd(now, id);
    for (const s of [this.lay, this.lift]) if (s && !s.done && now - s.touched > SHEET_TIMEOUT) this.endSheet(now, s);
  }

  /** Fade every held sound: the engine is suspending, or foley was switched off. */
  releaseAll(now: number): void {
    for (const id of [...this.strokes.keys()]) this.strokeEnd(now, id);
    this.dropSheets(now);
  }

  private dropSheets(now: number): void {
    for (const s of [this.lay, this.lift]) if (s) this.endSheet(now, s);
    this.lay = null;
    this.lift = null;
  }
}
