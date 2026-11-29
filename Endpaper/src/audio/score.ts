// The generative score. A sequencer counts sixteenths at 60 to 72 beats a minute and moves a
// quiet pad through a few related chords; on a bare bath it adds only a rare note of its own.
// Whatever the visitor does is turned into notes of the chord sounding at that moment, nudged
// onto the sixteenth grid, so the work on the bath plays the piece and cannot play it wrong.

import { type InkTone } from './api';
import { holdThenFall, type Mixer } from './graph';
import {
  addActivity,
  chooseMode,
  chooseTempo,
  chooseTonic,
  chordBeats,
  chordLadder,
  clamp,
  decayActivity,
  density,
  DROP_BANDS,
  dropLength,
  dropVelocity,
  gridSlot,
  hueLean,
  hueWeights,
  humanize,
  inkBand,
  ladderIndex,
  melodyStep,
  midiToHz,
  NEUTRAL_PALETTE,
  nextChord,
  padFloor,
  padVoicing,
  paletteCharacter,
  panFor,
  pitchGain,
  PRIORITY,
  QUIET,
  quantizeLoose,
  revealFigure,
  rollCount,
  scatterCount,
  speedCurve,
  stepProbability,
  strumPosition,
  stylusPosition,
  type Activity,
  type ActivityKind,
  type Key,
  type LadderNote,
  type PaletteCharacter,
} from './logic';
import { pickWeighted, type Rng } from './rng';
import { sumInto, type Loose, type Voice, type VoicePool } from './voices';

/** How far ahead of the clock the sequencer schedules, in seconds. */
const LOOKAHEAD = 0.25;
/** An action up to this fraction of a grid step late still sounds at once. */
const TOLERANCE = 0.3;
/** Human error on every note, in seconds either way. */
const HUMAN = 0.012;
const MAX_STROKES = 4;
const STROKE_TIMEOUT = 8;
const UPDATE_GAP = 0.02;
/** The paper is assumed forgotten if nothing follows it for this long. */
const HOLD_TIMEOUT = 20;
const DUCKED = 0.3;
/** A pad chord that has to make way at once is closed over this many seconds. */
const PAD_CUT = 0.02;
/** A pad chord taken down this soon after it came up has not been heard: it is simply let go. */
const PAD_UNHEARD = 0.005;

/** Voice levels, before the score bus. Set by measurement: see scripts/audio-check.mjs. */
const LEVEL = { pluck: 0.095, glass: 0.036, pad: 0.007 } as const;
/** Bass, fifth, tenth, colour. */
const PAD_BALANCE = [1, 0.6, 0.72, 0.45] as const;

interface Tone {
  readonly attack: number;
  /** A second, short-lived partial at this multiple of the pitch: the character of the attack. */
  readonly ratio: number;
  readonly partial: number;
  readonly partialDecay: number;
}

const TONES = {
  /** Low notes: a slow, soft attack with the octave in it, like a felted hammer. */
  felt: { attack: 0.012, ratio: 2, partial: 0.22, partialDecay: 0.28 },
  /** The middle: a tine with its brief high overtone. */
  kalimba: { attack: 0.004, ratio: 5.4, partial: 0.09, partialDecay: 0.06 },
  /** High notes: a glass bar, slightly inharmonic. */
  bell: { attack: 0.003, ratio: 2.76, partial: 0.11, partialDecay: 0.32 },
} as const satisfies Record<string, Tone>;

/** What the lab page reports about the piece. */
export interface ScoreState {
  readonly mode: string;
  readonly tonic: number;
  readonly bpm: number;
  /** Scale degree of the chord that is up. */
  readonly chord: number;
  readonly fill: number;
  readonly energy: number;
  /** True while the paper is on the bath. */
  readonly held: boolean;
  /** Notes asked for so far, by what caused them, and chords the pad has moved through. */
  readonly played: Readonly<Record<'own' | 'bass' | 'drop' | 'scatter' | 'strum' | 'turn' | 'glass' | 'reveal' | 'chords', number>>;
}

interface PadChord {
  readonly item: Loose;
  /** Slow rise and fall of the chord. */
  readonly env: GainNode;
  /** Closes to exact zero at the chord's end. */
  readonly gate: GainNode;
  /** Which of the pad's two inputs the chord plays into. */
  readonly side: number;
  readonly start: number;
}

interface Glass {
  readonly voice: Voice;
  readonly a: OscillatorNode;
  readonly b: OscillatorNode;
  readonly tone: BiquadFilterNode;
  readonly level: GainNode;
  readonly pan: StereoPannerNode;
  midi: number;
}

interface StrokeState {
  readonly tines: number;
  x: number;
  y: number;
  /** Place on the strum ladder at the last note. */
  index: number;
  rolled: boolean;
  /** Grid slot of the last glissando note. */
  slot: number;
  /** The glissando waits until the opening roll has sounded. */
  rollEnd: number;
  glass: Glass | null;
  touched: number;
  updated: number;
}

export class Score {
  private key: Key = { mode: 'dorian', tonic: 45 };
  private character: PaletteCharacter = NEUTRAL_PALETTE;
  /** Hues of the inks on the bench: an ink's note is chosen by where it stands among them. */
  private hues: number[] = [];
  /** Step at which a note last sounded, the visitor's or the score's own. */
  private lastNote = 0;
  private rekeyPending = false;
  private stepDur = 0.23;
  /** The next sixteenth to schedule, and when it falls. */
  private step = 0;
  private nextStep = 0;
  private chord = 0;
  private chordEnd = 0;
  private awayFromTonic = 0;
  /** Step before which the score adds nothing of its own. */
  private restUntil = 0;
  private activity: Activity = QUIET;
  private lastEvent = -1e9;
  private lastPump = 0;
  private enabled = true;
  private started = false;
  private awake = false;
  private held = false;
  private holdUntil = 0;
  private cutoff = 520;
  /**
   * The pad is never more than three chords: the one that is up, the one before it while it
   * fades, and at most one that was cut short to make room and is closing.
   */
  private pad: PadChord | null = null;
  private fading: PadChord | null = null;
  private closing: PadChord | null = null;
  private melody = -1;
  private lastDropMidi = -1;
  private slotIndex = NaN;
  private slotCount = 0;
  private readonly strokes = new Map<number, StrokeState>();
  private readonly ladders = new Map<string, LadderNote[]>();
  private readonly played = { own: 0, bass: 0, drop: 0, scatter: 0, strum: 0, turn: 0, glass: 0, reveal: 0, chords: 0 };

  constructor(
    private readonly mix: Mixer,
    private readonly pool: VoicePool,
    private readonly rng: Rng,
  ) {}

  get state(): ScoreState {
    return {
      mode: this.key.mode,
      tonic: this.key.tonic,
      bpm: 15 / this.stepDur,
      chord: this.chord,
      fill: this.activity.fill,
      energy: this.activity.energy,
      held: this.held,
      played: { ...this.played },
    };
  }

  // -------------------------------------------------------------------------------------------
  // Lifecycle

  setPalette(inks: readonly InkTone[]): void {
    this.character = paletteCharacter(inks);
    this.hues = inks.map((ink) => ink.hue);
    // Taken up at the next chord change if the bath is still bare, otherwise at the next clear.
    this.rekeyPending = true;
  }

  setEnabled(now: number, on: boolean): void {
    if (on === this.enabled) return;
    this.enabled = on;
    if (!this.started || !this.awake) return;
    if (on) this.padUp(now, 0.9);
    else this.silence(now);
  }

  /** The engine can play: start counting (the first time) and bring the pad up. */
  wake(now: number): void {
    if (!this.started) {
      this.started = true;
      this.rekey(true);
      this.nextStep = now + 0.06;
      this.chordEnd = chordBeats(this.rng()) * 4;
    }
    this.awake = true;
    this.lastPump = now;
    if (this.enabled && !this.pad) this.padUp(now, 0.9);
  }

  /** The engine is suspending: let every held sound go. */
  sleep(now: number): void {
    this.awake = false;
    this.silence(now);
  }

  private silence(now: number): void {
    this.padDown(now, 0.12);
    for (const s of this.strokes.values()) {
      if (s.glass) this.glassOff(now, s.glass, 0.1);
      s.glass = null;
    }
  }

  private rekey(first: boolean): void {
    const mode = chooseMode(this.character.warmth, this.rng());
    const tonic = chooseTonic(first ? null : this.key.tonic, this.character.light, this.rng());
    this.key = { mode, tonic };
    this.stepDur = 60 / chooseTempo(this.rng()) / 4;
    this.chord = 0;
    this.awayFromTonic = 0;
    this.melody = -1;
    this.ladders.clear();
    this.rekeyPending = false;
  }

  // -------------------------------------------------------------------------------------------
  // The sequencer

  /** Schedule everything of the score's own that falls within the look-ahead. */
  pump(now: number): void {
    if (!this.started || !this.awake) return;
    this.activity = decayActivity(this.activity, now - this.lastPump);
    this.lastPump = now;
    if (this.held && now > this.holdUntil) this.release(now);
    for (const [id, s] of this.strokes) if (now - s.touched > STROKE_TIMEOUT) this.strokeEnd(now, id);
    if (this.fading && this.fading.item.end < now) this.padGone('fading');
    if (this.closing && this.closing.item.end < now) this.padGone('closing');

    const cutoff = this.held ? 300 : 520 + 900 * this.activity.fill;
    if (Math.abs(cutoff - this.cutoff) > 8) {
      this.cutoff = cutoff;
      this.mix.padFilter.frequency.setTargetAtTime(cutoff, now, 0.6);
    }

    // After a stall (a throttled timer, a suspension) skip what was missed instead of bunching it.
    if (this.nextStep < now - 0.02) {
      const missed = Math.ceil((now - this.nextStep) / this.stepDur);
      this.step += missed;
      this.nextStep += missed * this.stepDur;
    }
    while (this.nextStep < now + LOOKAHEAD) {
      this.onStep(now, this.step, Math.max(now, this.nextStep));
      this.step++;
      // Loosely held: the pulse breathes by about one per cent.
      this.nextStep += this.stepDur * (1 + 0.012 * Math.sin(this.step / 15));
    }
  }

  private onStep(now: number, step: number, t: number): void {
    if (step >= this.chordEnd) {
      if (this.rekeyPending && this.activity.fill < 0.05) {
        this.rekey(false);
      } else {
        this.chord = nextChord(this.key.mode, this.chord, this.awayFromTonic, this.rng());
        this.awayFromTonic = this.chord === 0 ? 0 : this.awayFromTonic + 1;
      }
      this.chordEnd = step + chordBeats(this.rng()) * 4;
      this.enterChord(now, t, 0.9, 1.1, true);
    }
    if (!this.enabled || this.held || step < this.restUntil) return;
    const d = density(this.activity, t - this.lastEvent);
    if (this.rng() < stepProbability(step, d, step - this.lastNote)) this.ambient(now, t, d);
  }

  /** The harmony moved: cross-fade the pad, sound the bass if the piece is under way, retune held tones. */
  private enterChord(now: number, t: number, attack: number, release: number, bass: boolean): void {
    this.ladders.clear();
    this.played.chords++;
    if (!this.enabled) return;
    this.padDown(t, release);
    this.padUp(t, attack);
    const d = density(this.activity, t - this.lastEvent);
    if (bass && !this.held && d > 0.2) {
      const low = padVoicing(this.key, this.chord, false, padFloor(this.character.light))[0]!;
      this.played.bass++;
      this.pluck(humanize(t, now, this.rng(), HUMAN), low < 43 ? low + 12 : low, 0.3 + 0.2 * d, 3.6, 0, TONES.felt, PRIORITY.ambient, 0.4);
    }
    for (const s of this.strokes.values()) {
      if (!s.glass) continue;
      const midi = this.glassMidi(s.y);
      if (midi === s.glass.midi) continue;
      s.glass.midi = midi;
      s.glass.a.frequency.setTargetAtTime(midiToHz(midi), t, 0.12);
      s.glass.b.frequency.setTargetAtTime(midiToHz(midi), t, 0.12);
    }
  }

  /** A note of the score's own: the next step of a melody that wanders the chord. */
  private ambient(now: number, t: number, d: number): void {
    const ladder = this.ladder(57, 79, true);
    if (ladder.length === 0) return;
    this.melody = this.melody < 0 ? ladderIndex(0.35 + 0.3 * this.rng(), ladder.length) : melodyStep(Math.min(this.melody, ladder.length - 1), ladder.length, this.rng());
    const note = ladder[this.melody]!;
    const when = humanize(t, now, this.rng(), HUMAN);
    const pan = (this.rng() - 0.5) * 0.7;
    this.played.own++;
    this.pluck(when, note.midi, 0.2 + 0.18 * d + 0.08 * this.rng(), 1.6 + 1.2 * this.rng(), pan, TONES.kalimba, PRIORITY.ambient, 0.4);
    const above = ladder[this.melody + 2];
    if (above && d > 0.4 && this.rng() < 0.22) this.pluck(when + 0.03, above.midi, 0.16 + 0.1 * d, 1.4, pan, TONES.kalimba, PRIORITY.ambient, 0.3);
  }

  // -------------------------------------------------------------------------------------------
  // What the visitor does

  /** A drop is a plucked note: lightness picks the octave, hue leans the choice, radius the weight. */
  drop(now: number, x: number, r: number, ink: InkTone): void {
    this.touch(now, 'drop', 1);
    if (!this.playing()) return;
    const when = this.userTime(now, 1, 2);
    if (when === null) return;
    const band = inkBand(ink.light);
    const ladder = this.ladder(DROP_BANDS[band][0], DROP_BANDS[band][1], true);
    const lean = hueLean(ink.hue, this.hues);
    const weights = hueWeights(ladder.map((n) => n.weight), lean).map((w, i) => (ladder[i]!.midi === this.lastDropMidi ? w * 0.4 : w));
    const note = ladder[pickWeighted(weights, this.rng())];
    if (!note) return;
    this.lastDropMidi = note.midi;
    this.played.drop++;
    const tone = band === 0 ? TONES.felt : band === 1 ? TONES.kalimba : TONES.bell;
    this.pluck(when, note.midi, dropVelocity(r), dropLength(r, note.midi), panFor(x) * 0.7, tone, PRIORITY.event, ink.chroma);
  }

  /** A sprinkle is a soft scatter of high notes wandering the chord. */
  sprinkle(now: number, x: number, count: number, spread: number, ink: InkTone): void {
    this.touch(now, 'sprinkle', 1);
    if (!this.playing()) return;
    const n = scatterCount(count);
    const low = 72 + Math.round(4 * ink.light);
    const ladder = this.ladder(low, low + 14, true);
    if (n < 1 || ladder.length === 0) return;
    let i = ladderIndex(hueLean(ink.hue, this.hues), ladder.length);
    const span = Math.max(clamp(spread, 0, 4), n * this.stepDur * 0.5);
    for (let k = 0; k < n; k++) {
      const raw = now + (span * (k + 0.3 + 0.4 * this.rng())) / n;
      const when = humanize(quantizeLoose(raw, this.nextStep, this.stepDur / 2, TOLERANCE), now, this.rng(), HUMAN);
      const pan = clamp(panFor(x) * 0.6 + (this.rng() - 0.5) * 0.5, -0.75, 0.75);
      this.played.scatter++;
      this.pluck(when, ladder[i]!.midi, 0.15 + 0.1 * this.rng(), 0.5 + 0.4 * this.rng(), pan, TONES.bell, PRIORITY.ambient, ink.chroma);
      i = melodyStep(i, ladder.length, this.rng());
    }
  }

  strokeStart(now: number, id: number, x: number, y: number, tines: number): void {
    this.strokeEnd(now, id);
    if (this.strokes.size >= MAX_STROKES) {
      const oldest = this.strokes.keys().next();
      if (!oldest.done) this.strokeEnd(now, oldest.value);
    }
    this.strokes.set(id, { tines, x, y, index: -1, rolled: false, slot: NaN, rollEnd: 0, glass: null, touched: now, updated: -1 });
  }

  strokeMove(now: number, id: number, x: number, y: number, speed: number): void {
    // A move for a stroke that never started, or has ended, is not a stroke.
    const s = this.strokes.get(id);
    if (!s) return;
    const dx = x - s.x;
    const dy = y - s.y;
    const travel = Math.min(0.5, Math.hypot(dx, dy));
    if (travel > 0) this.touch(now, 'stroke', travel * (1 + 0.15 * Math.log2(Math.max(1, s.tines))));
    s.x = x;
    s.y = y;
    s.touched = now;
    if (!this.playing()) return;
    if (s.tines <= 1) this.glassMove(now, s, speed);
    else this.strum(now, s, speed, dx - dy >= 0 ? 1 : -1);
  }

  strokeEnd(now: number, id: number): void {
    const s = this.strokes.get(id);
    if (!s) return;
    this.strokes.delete(id);
    if (s.glass) this.glassOff(now, s.glass, 0.25);
  }

  /** A twirl is a turn: a note, its upper neighbour in the chord, and back. */
  swirl(now: number, x: number, y: number): void {
    this.touch(now, 'swirl', 1);
    if (!this.playing()) return;
    const ladder = this.ladder(64, 88, true);
    if (ladder.length < 2) return;
    const i = clamp(Math.round(stylusPosition(y) * (ladder.length - 1)), 0, ladder.length - 2);
    const t0 = quantizeLoose(now, this.nextStep, this.stepDur, TOLERANCE);
    this.played.turn += 3;
    [i, i + 1, i].forEach((index, k) => {
      const when = humanize(t0 + k * this.stepDur, now, this.rng(), HUMAN);
      this.pluck(when, ladder[index]!.midi, k === 2 ? 0.24 : 0.18, k === 2 ? 1.4 : 0.7, panFor(x) * 0.6, TONES.bell, PRIORITY.event, 0.4);
    });
  }

  /** The paper is on the bath (going down or coming off): the music ducks and holds its breath. */
  paper(now: number): void {
    this.holdUntil = now + HOLD_TIMEOUT;
    if (this.held) return;
    this.held = true;
    this.mix.duck.gain.cancelScheduledValues(now);
    this.mix.duck.gain.setTargetAtTime(DUCKED, now, 0.22);
    this.cutoff = 300;
    this.mix.padFilter.frequency.setTargetAtTime(300, now, 0.3);
  }

  private release(now: number): void {
    if (!this.held) return;
    this.held = false;
    this.mix.duck.gain.cancelScheduledValues(now);
    this.mix.duck.gain.setTargetAtTime(1, now, 0.12);
  }

  /** The print is shown: the harmony comes home and a short figure resolves onto the tonic. */
  reveal(now: number): void {
    this.lastEvent = now;
    this.release(now);
    if (!this.playing()) return;
    const t0 = quantizeLoose(now + 0.03, this.nextStep, this.stepDur, TOLERANCE);
    this.chord = 0;
    this.awayFromTonic = 0;
    this.chordEnd = this.step + 64;
    this.restUntil = this.step + 28;
    this.enterChord(now, t0, 0.35, 0.8, false);
    revealFigure(this.key).forEach((n, k) => {
      this.played.reveal++;
      const when = humanize(t0 + n.step * this.stepDur, now, this.rng(), HUMAN * 0.6);
      const tone = n.bell ? TONES.bell : n.midi < 60 ? TONES.felt : TONES.kalimba;
      this.pluck(when, n.midi, n.velocity, n.length, ((k % 3) - 1) * 0.25, tone, PRIORITY.gesture, 0.5);
    });
  }

  /** A clean bath: back to the pad and a rare note, in a new key and mode chosen from the palette. */
  clear(now: number): void {
    this.release(now);
    this.activity = QUIET;
    // A tool still in the bath starts over: its tone fades, and a comb will roll again.
    for (const s of this.strokes.values()) {
      if (s.glass) this.glassOff(now, s.glass, 0.2);
      s.glass = null;
      s.rolled = false;
    }
    if (!this.started) return;
    this.rekey(false);
    this.chordEnd = this.step + chordBeats(this.rng()) * 4;
    this.restUntil = this.step + 12;
    if (this.awake) this.enterChord(now, now + 0.15, 1.2, 1.4, false);
  }

  // -------------------------------------------------------------------------------------------
  // Tools

  /** A rake or comb: a roll of chord notes as it bites, then a glissando that follows it. */
  private strum(now: number, s: StrokeState, speed: number, direction: number): void {
    const sc = speedCurve(speed);
    const ladder = this.ladder(52, 84, true);
    const index = ladderIndex(strumPosition(s.x, s.y), ladder.length);
    const pan = panFor(s.x) * 0.6;
    if (!s.rolled) {
      if (speed <= 0.03) return;
      s.rolled = true;
      s.index = index;
      const triad = this.ladder(52, 84, false);
      const n = Math.min(rollCount(s.tines), triad.length);
      const from = ladderIndex(strumPosition(s.x, s.y), triad.length);
      const first = direction > 0 ? clamp(from, 0, triad.length - n) : clamp(from, n - 1, triad.length - 1);
      // No roll if this beat of the grid already has its share of notes.
      const t0 = this.userTime(now, 1, 3);
      if (t0 === null) return;
      let when = t0;
      this.played.strum += n;
      for (let k = 0; k < n; k++) {
        this.pluck(when, triad[first + direction * k]!.midi, (0.2 + 0.2 * sc) * 0.88 ** k, 1.5, pan, TONES.kalimba, PRIORITY.event, 0.4);
        when += 0.04 + 0.015 * this.rng();
      }
      s.rollEnd = when + 0.05;
      return;
    }
    if (index === s.index || index < 0 || speed <= 0.02 || now < s.rollEnd) return;
    s.index = index;
    // Dozens of tines move quickly through the chord: allow notes on the thirty-second.
    const step = this.stepDur / (s.tines >= 8 ? 2 : 1);
    const t = quantizeLoose(now, this.nextStep, step, TOLERANCE);
    const slot = this.slotOf(t);
    if (slot === s.slot) return;
    s.slot = slot;
    this.played.strum++;
    this.pluck(humanize(t, now, this.rng(), HUMAN), ladder[index]!.midi, 0.14 + 0.22 * sc, 1.1 + 0.5 * this.rng(), pan, TONES.kalimba, PRIORITY.ambient, 0.4);
  }

  /** A stylus: one sustained glassy tone. Pitch follows y, brightness and level follow speed. */
  private glassMove(now: number, s: StrokeState, speed: number): void {
    if (now - s.updated < UPDATE_GAP) return;
    if (!s.glass) {
      if (speed <= 0.01) return;
      s.glass = this.glassOn(now, s);
      if (!s.glass) return;
    }
    s.updated = now;
    const g = s.glass;
    const sc = speedCurve(speed);
    const midi = this.glassMidi(s.y);
    if (midi !== g.midi) {
      g.midi = midi;
      g.a.frequency.setTargetAtTime(midiToHz(midi), now, 0.035);
      g.b.frequency.setTargetAtTime(midiToHz(midi), now, 0.035);
    }
    g.tone.frequency.setTargetAtTime(midiToHz(midi) * (1.5 + 5.5 * sc), now, 0.07);
    holdThenFall(g.level.gain, speed > 0.005 ? LEVEL.glass * pitchGain(midi) * (0.25 + 0.75 * sc) : 0, now, 0.09, 0.3, 0.45);
    g.pan.pan.setTargetAtTime(panFor(s.x) * 0.7, now, 0.08);
  }

  private glassMidi(y: number): number {
    const ladder = this.ladder(60, 84, true);
    if (ladder.length === 0) return 72;
    return ladder[clamp(Math.round(stylusPosition(y) * (ladder.length - 1)), 0, ladder.length - 1)]!.midi;
  }

  private glassOn(now: number, s: StrokeState): Glass | null {
    const v = this.pool.spawn('score', now, Infinity, PRIORITY.held, 1);
    if (!v) return null;
    this.played.glass++;
    const p = v.patch;
    const midi = this.glassMidi(s.y);
    const hz = midiToHz(midi);
    const a = p.wave(this.mix.glassWave, hz);
    const b = p.wave(this.mix.glassWave, hz);
    a.detune.value = -4;
    b.detune.value = 5;
    const tone = p.filter('lowpass', hz * 1.5, 0.6);
    const level = p.gain(0);
    const pan = p.panner(panFor(s.x) * 0.7);
    a.connect(tone);
    b.connect(tone);
    tone.connect(level);
    level.connect(pan);
    pan.connect(v.out);
    a.start(now);
    b.start(now);
    return { voice: v, a, b, tone, level, pan, midi };
  }

  private glassOff(now: number, g: Glass, fall: number): void {
    if (g.voice.end !== Infinity) return;
    g.level.gain.cancelScheduledValues(now);
    g.level.gain.setTargetAtTime(0, now, fall);
    this.pool.release(g.voice, now + fall * 8);
  }

  // -------------------------------------------------------------------------------------------
  // Instruments

  /** A struck note: a sine with a two-stage decay, plus the tone's brief second partial. */
  private pluck(t: number, midi: number, velocity: number, length: number, pan: number, tone: Tone, priority: number, bright: number): void {
    const hz = midiToHz(midi);
    const span = Math.max(0.3, length);
    const end = t + span + 0.03;
    const v = this.pool.spawn('score', t, end, priority, LEVEL.pluck * velocity * pitchGain(midi), pan);
    if (!v) return;
    this.lastNote = Math.max(this.lastNote, this.step);
    const p = v.patch;
    const osc = p.osc('sine', hz);
    const env = p.gain(0);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(1, t + tone.attack);
    env.gain.exponentialRampToValueAtTime(0.32, t + tone.attack + span * 0.16);
    env.gain.exponentialRampToValueAtTime(0.001, t + span);
    env.gain.linearRampToValueAtTime(0, t + span + 0.02);
    osc.connect(env);
    env.connect(v.out);
    osc.start(t);
    const level = tone.partial * (0.5 + bright);
    const decay = Math.min(tone.partialDecay, span * 0.8);
    if (hz * tone.ratio < 5000) {
      const over = p.osc('sine', hz * tone.ratio);
      const overEnv = p.gain(0);
      overEnv.gain.setValueAtTime(0, t);
      overEnv.gain.linearRampToValueAtTime(level, t + 0.002);
      overEnv.gain.exponentialRampToValueAtTime(level * 0.001, t + decay);
      overEnv.gain.linearRampToValueAtTime(0, t + decay + 0.01);
      over.connect(overEnv);
      overEnv.connect(v.out);
      over.start(t);
      over.stop(t + decay + 0.02);
    }
    osc.stop(end);
  }

  /**
   * One chord of the pad: each note a detuned pair, one a little left and one a little right.
   * The pad lives outside the strips, so it keeps its own bound: see padDown. A chord takes
   * the input the fading chord is not on, so that a cross-fade is one chord on each of the
   * pad's two inputs.
   */
  private padUp(t: number, attack: number): void {
    if (this.pad) this.padDown(t, 0.12);
    const side = this.fading ? 1 - this.fading.side : 0;
    const start = t;
    const item = this.pool.adopt(Infinity);
    const p = item.patch;
    const env = p.gain(0);
    env.gain.setValueAtTime(0, start);
    env.gain.setTargetAtTime(1, start, attack);
    const gate = p.gain(1);
    const left = p.panner(-0.4);
    const right = p.panner(0.4);
    const lefts: AudioNode[] = [];
    const rights: AudioNode[] = [];
    padVoicing(this.key, this.chord, this.activity.fill > 0.3, padFloor(this.character.light)).forEach((midi, i) => {
      const amp = LEVEL.pad * PAD_BALANCE[i]! * pitchGain(midi);
      for (const [cents, group] of [[-5, lefts], [6, rights]] as const) {
        const osc = p.wave(this.mix.padWave, midiToHz(midi));
        osc.detune.value = cents;
        const g = p.gain(amp);
        osc.connect(g);
        group.push(g);
        osc.start(start);
      }
    });
    sumInto(p, lefts, left);
    sumInto(p, rights, right);
    left.connect(env);
    right.connect(env);
    env.connect(gate);
    gate.connect(this.mix.padIn[side]!);
    this.pad = { item, env, gate, side, start };
  }

  /**
   * Let the chord that is up fade; it ends, at exact zero, six time constants on. Only one
   * chord fades at a time: one still fading from before is cut short, and a chord taken down
   * before it could be heard (the score switched on and straight off again, say) is let go on
   * the spot. So however fast chords come and go, the pad stays three chords at most.
   */
  private padDown(t: number, release: number): void {
    const pad = this.pad;
    if (!pad) return;
    this.pad = null;
    if (t - pad.start < PAD_UNHEARD) {
      this.pool.discard(pad.item);
      return;
    }
    if (this.fading) this.padCut(this.fading, t);
    this.fading = pad;
    pad.env.gain.cancelScheduledValues(t);
    pad.env.gain.setTargetAtTime(0, t, release);
    const end = t + release * 6;
    pad.item.end = end;
    pad.gate.gain.setValueAtTime(1, end - PAD_CUT);
    pad.gate.gain.linearRampToValueAtTime(0, end);
    pad.item.patch.stopAt(end);
  }

  /** A chord that has ended is at exact zero: let go of its nodes. */
  private padGone(which: 'fading' | 'closing'): void {
    const pad = this[which];
    if (pad) this.pool.discard(pad.item);
    this[which] = null;
  }

  /** Close the fading chord over a fiftieth of a second; whatever was closing before goes at once. */
  private padCut(pad: PadChord, t: number): void {
    this.padGone('closing');
    if (pad.item.end <= t) {
      this.pool.discard(pad.item);
      return;
    }
    this.closing = pad;
    pad.gate.gain.cancelScheduledValues(t);
    pad.gate.gain.setValueAtTime(1, t);
    pad.gate.gain.linearRampToValueAtTime(0, t + PAD_CUT);
    pad.item.end = t + PAD_CUT;
    pad.item.patch.stopAt(t + PAD_CUT + 0.005);
  }

  // -------------------------------------------------------------------------------------------
  // Helpers

  private playing(): boolean {
    return this.enabled && this.awake && this.started;
  }

  private touch(now: number, kind: ActivityKind, amount: number): void {
    this.activity = addActivity(this.activity, kind, amount);
    this.lastEvent = now;
  }

  private ladder(low: number, high: number, colours: boolean): LadderNote[] {
    const id = `${low}|${high}|${colours ? 1 : 0}`;
    let notes = this.ladders.get(id);
    if (!notes) {
      notes = chordLadder(this.key, this.chord, low, high, colours);
      this.ladders.set(id, notes);
    }
    return notes;
  }

  /** The grid slot (in thirty-seconds since the score began) that a time belongs to. */
  private slotOf(t: number): number {
    return this.step * 2 + gridSlot(t, this.nextStep, this.stepDur / 2);
  }

  /**
   * When a note for an action at `now` should sound: on the loose grid, with a little human
   * error. Null when that slot already holds `limit` notes from the visitor.
   */
  private userTime(now: number, divide: number, limit: number): number | null {
    const t = quantizeLoose(now, this.nextStep, this.stepDur / divide, TOLERANCE);
    const slot = this.slotOf(t);
    if (slot === this.slotIndex) {
      if (this.slotCount >= limit) return null;
      this.slotCount++;
    } else {
      this.slotIndex = slot;
      this.slotCount = 1;
    }
    return humanize(t, now, this.rng(), HUMAN);
  }
}
