// The decisions behind the sound: modes and chords, ink and position to pitch, the loose grid,
// how busy the score is, the foley mappings, and who gets a strip when the desk is full.
import { describe, expect, it } from 'vitest';
import {
  addActivity,
  chooseMode,
  chooseTempo,
  chooseTonic,
  chordBeats,
  chordLadder,
  chordTones,
  cleanInk,
  clamp,
  decayActivity,
  degreeSemitone,
  density,
  DROP_BANDS,
  dropFoley,
  dropLength,
  dropVelocity,
  gridSlot,
  hueLean,
  hueWeights,
  humanize,
  inkBand,
  ladderIndex,
  melodyStep,
  METRIC,
  midiToHz,
  MODE_CHORDS,
  MODE_NAMES,
  MODES,
  nextChord,
  num,
  padFloor,
  padVoicing,
  paletteCharacter,
  panFor,
  pitchGain,
  planStrip,
  PRIORITY,
  QUIET,
  quantizeLoose,
  radiusNorm,
  revealFigure,
  rollCount,
  scatterCount,
  speedCurve,
  sprinklePlan,
  stepProbability,
  STRIPS,
  strokeFoley,
  strumPosition,
  stylusPosition,
  VOICE_CAP,
  willFade,
  type Key,
  type ModeName,
  type VoiceSlot,
} from '../../../src/audio/logic';
import { createRng } from '../../../src/audio/rng';

const mod = (a: number, n: number): number => ((a % n) + n) % n;
const TONICS = [41, 43, 45, 46, 48, 50, 52, 53, 55, 57];
const everyKey = (): Key[] => MODE_NAMES.flatMap((mode) => TONICS.map((tonic) => ({ mode, tonic })));
const everyChord = (): { key: Key; degree: number }[] => everyKey().flatMap((key) => MODE_CHORDS[key.mode].map((c) => ({ key, degree: c.degree })));
const inScale = (key: Key, midi: number): boolean => (MODES[key.mode] as readonly number[]).includes(mod(midi - key.tonic, 12));

describe('helpers', () => {
  it('num replaces anything that is not a finite number', () => {
    expect(num(3, 9)).toBe(3);
    for (const bad of [NaN, Infinity, -Infinity, '3', null, undefined, {}]) expect(num(bad, 9)).toBe(9);
  });

  it('midiToHz knows concert pitch', () => {
    expect(midiToHz(69)).toBeCloseTo(440, 9);
    expect(midiToHz(57)).toBeCloseTo(220, 9);
    expect(midiToHz(60)).toBeCloseTo(261.6256, 3);
  });
});

// ---------------------------------------------------------------------------------------------

describe('planStrip', () => {
  const voice = (id: number, strip: number, start: number, end: number, priority: number, dying = false): VoiceSlot => ({ id, strip, start, end, priority, dying });

  it('has 24 strips in all', () => {
    expect(VOICE_CAP).toBe(24);
    expect(STRIPS.foley + STRIPS.ui + STRIPS.score).toBe(24);
  });

  it('takes the first strip nobody needs in the span', () => {
    expect(planStrip([], 3, 0, 1, PRIORITY.event)).toEqual({ strip: 0, steal: [] });
    const busy = [voice(1, 0, 0, 2, 1), voice(2, 1, 0, 2, 1)];
    expect(planStrip(busy, 3, 1, 3, PRIORITY.ambient)).toEqual({ strip: 2, steal: [] });
    // A strip whose voice has ended, or has not begun, by the span is free too.
    expect(planStrip([voice(1, 0, 0, 1, 4)], 1, 1, 2, PRIORITY.ambient)).toEqual({ strip: 0, steal: [] });
    expect(planStrip([voice(1, 0, 5, 6, 4)], 1, 1, 5, PRIORITY.ambient)).toEqual({ strip: 0, steal: [] });
  });

  it('steals the least important voice when every strip is busy', () => {
    const busy = [voice(1, 0, 0, 4, PRIORITY.gesture), voice(2, 1, 0, 4, PRIORITY.ambient), voice(3, 2, 0, 4, PRIORITY.event)];
    expect(planStrip(busy, 3, 1, 2, PRIORITY.event)).toEqual({ strip: 1, steal: [2] });
  });

  it('among equals, steals the voice furthest through its life', () => {
    const busy = [voice(1, 0, 0.9, 4, 1), voice(2, 1, 0, 1.2, 1), voice(3, 2, 0.5, 4, 1)];
    expect(planStrip(busy, 3, 1, 2, PRIORITY.ambient)).toEqual({ strip: 1, steal: [2] });
  });

  it('never steals a held voice or one that outranks the newcomer', () => {
    const held = [voice(1, 0, 0, Infinity, PRIORITY.held), voice(2, 1, 0, 9, PRIORITY.gesture)];
    expect(planStrip(held, 2, 1, 2, PRIORITY.event)).toBeNull();
    expect(planStrip(held, 2, 1, 2, PRIORITY.gesture)).toEqual({ strip: 1, steal: [2] });
    expect(planStrip(held, 2, 1, 2, PRIORITY.held)).toEqual({ strip: 1, steal: [2] });
    expect(planStrip([held[0]!], 1, 1, 2, PRIORITY.held)).toBeNull();
  });

  it('drops whole a voice that was only scheduled, and fades only one already sounding', () => {
    // Now is 1. A voice due at 1.2 is in the way of a newcomer at 1.5: it has not sounded, so
    // it does not count as a fade, even with a fading voice already in the strip.
    const scheduled = [voice(1, 0, 0, 1.51, 1, true), voice(2, 0, 1.2, 4, 1)];
    expect(planStrip(scheduled, 1, 1.5, 3, PRIORITY.event, 1)).toEqual({ strip: 0, steal: [2] });
    // Without knowing the time, a voice that starts before the newcomer is taken to be sounding.
    expect(planStrip(scheduled, 1, 1.5, 3, PRIORITY.event)).toBeNull();
    // A voice sounding now does count.
    const sounding = [voice(1, 0, 0, 1.51, 1, true), voice(2, 0, 0.9, 4, 1)];
    expect(planStrip(sounding, 1, 1.5, 3, PRIORITY.event, 1)).toBeNull();
  });

  it('clears out voices scheduled later in the span along with the one sounding', () => {
    const busy = [voice(1, 0, 0, 1.5, 1), voice(2, 0, 2, 3, 1), voice(3, 0, 3.5, 4, 1)];
    expect(planStrip(busy, 1, 1, 5, PRIORITY.event)).toEqual({ strip: 0, steal: [1, 2, 3] });
  });

  it('prefers the strip with fewer voices to silence', () => {
    const busy = [voice(1, 0, 0, 1.5, 1), voice(2, 0, 2, 3, 1), voice(3, 1, 0.2, 3, 1)];
    expect(planStrip(busy, 2, 1, 5, PRIORITY.event)).toEqual({ strip: 1, steal: [3] });
  });

  it('uses a strip where a stolen voice is still fading, but never fades two under one newcomer', () => {
    // Strip 0: only a fading voice in the way. As good as free.
    expect(planStrip([voice(1, 0, 0, 1.01, 1, true), voice(2, 1, 0, 4, 1)], 2, 1, 2, PRIORITY.ambient)).toEqual({ strip: 0, steal: [] });
    // Strip 0: a fading voice and a sounding one. Taking it would fade two at once: use strip 1.
    const crowded = [voice(1, 0, 0, 1.01, 1, true), voice(2, 0, 0.99, 4, 1), voice(3, 1, 0, 4, 2)];
    expect(planStrip(crowded, 2, 1, 2, PRIORITY.event)).toEqual({ strip: 1, steal: [3] });
    expect(planStrip(crowded.slice(0, 2), 1, 1, 2, PRIORITY.event)).toBeNull();
    // A fading voice plus one that has not started yet is fine: the latter never sounds.
    expect(planStrip([voice(1, 0, 0, 1.01, 1, true), voice(2, 0, 1.5, 4, 1)], 1, 1, 2, PRIORITY.event)).toEqual({ strip: 0, steal: [2] });
  });

  it('keeps every strip to one voice, and at most one more fading, through ten thousand requests', () => {
    const rng = createRng(11);
    const FADE = 0.012;
    const strips = 5;
    let voices: (VoiceSlot & { start: number; end: number; dying: boolean })[] = [];
    let now = 0;
    let nextId = 1;
    let stolenHeld = 0;
    let admitted = 0;
    let refused = 0;
    for (let i = 0; i < 10000; i++) {
      now += rng() * 0.05;
      voices = voices.filter((v) => v.end + 0.1 >= now);
      // Now and then a held voice is released.
      for (const v of voices) if (v.end === Infinity && rng() < 0.02) v.end = now + 0.5;
      const held = rng() < 0.05;
      const priority = held ? PRIORITY.held : 1 + Math.floor(rng() * 3);
      const start = now + (rng() < 0.6 ? 0 : rng() * 0.5);
      const end = held ? Infinity : start + 0.02 + rng() ** 2 * 3;
      const plan = planStrip(voices, strips, start, end, priority, now);
      if (!plan) {
        refused++;
        // A refusal means no strip could be had: none is free.
        for (let s = 0; s < strips; s++) expect(voices.some((v) => v.strip === s && v.end > start && v.start < end)).toBe(true);
        continue;
      }
      admitted++;
      for (const id of plan.steal) {
        const victim = voices.find((v) => v.id === id)!;
        expect(victim.dying).toBe(false);
        expect(victim.priority).toBeLessThanOrEqual(priority);
        if (victim.priority >= PRIORITY.held) stolenHeld++;
        if (!willFade(victim, start, now)) voices = voices.filter((v) => v !== victim);
        else {
          victim.end = start + FADE;
          victim.dying = true;
        }
      }
      voices.push({ id: nextId++, strip: plan.strip, start, end, priority, dying: false });
      const mine = voices.filter((v) => v.strip === plan.strip);
      // No two living voices share the strip at any time.
      const living = mine.filter((v) => !v.dying);
      for (const a of living) for (const b of living) if (a.id < b.id) expect(a.end <= b.start || b.end <= a.start).toBe(true);
      // And counting the fading ones, never more than two voices sound in it at once.
      for (const at of mine) expect(mine.filter((v) => v.start <= at.start && v.end > at.start).length).toBeLessThanOrEqual(2);
    }
    expect(stolenHeld).toBe(0);
    expect(admitted).toBeGreaterThan(3000);
    expect(refused).toBeGreaterThan(50);
  });
});

// ---------------------------------------------------------------------------------------------

describe('modes and chords', () => {
  it('degreeSemitone walks the scale across octaves', () => {
    expect(degreeSemitone('ionian', 0)).toBe(0);
    expect(degreeSemitone('ionian', 4)).toBe(7);
    expect(degreeSemitone('ionian', 7)).toBe(12);
    expect(degreeSemitone('dorian', 9)).toBe(15);
    expect(degreeSemitone('aeolian', -1)).toBe(-2);
    expect(degreeSemitone('lydian', 3)).toBe(6);
  });

  it('every mode is a seven-note scale starting on its tonic', () => {
    for (const mode of MODE_NAMES) {
      const steps = MODES[mode] as readonly number[];
      expect(steps.length).toBe(7);
      expect(steps[0]).toBe(0);
      for (let i = 1; i < 7; i++) expect(steps[i]! - steps[i - 1]!).toBeGreaterThanOrEqual(1);
      expect(steps[6]).toBeLessThan(12);
    }
  });

  it('every chord a mode may use is a major or minor triad, the tonic among them', () => {
    for (const mode of MODE_NAMES) {
      const degrees = MODE_CHORDS[mode].map((c) => c.degree);
      expect(degrees).toContain(0);
      expect(new Set(degrees).size).toBe(degrees.length);
      for (const c of MODE_CHORDS[mode]) {
        expect(c.weight).toBeGreaterThan(0);
        const [root, third, fifth] = chordTones(mode, c.degree);
        expect(root!.interval).toBe(0);
        expect([3, 4]).toContain(third!.interval);
        expect(fifth!.interval).toBe(7);
      }
    }
  });

  it('the notes over a major chord are its major pentatonic, over a minor chord its minor pentatonic', () => {
    for (const mode of MODE_NAMES) {
      for (const c of MODE_CHORDS[mode]) {
        const intervals = chordTones(mode, c.degree).map((t) => t.interval).sort((a, b) => a - b);
        const major = intervals.includes(4);
        expect(intervals).toEqual(major ? [0, 2, 4, 7, 9] : [0, 3, 5, 7, 10]);
      }
    }
  });

  it('nothing in a chord set can sound wrong: every note is in the key and clear of the triad', () => {
    for (const { key, degree } of everyChord()) {
      const ladder = chordLadder(key, degree, 36, 96);
      const triad = chordLadder(key, degree, 36, 96, false);
      expect(ladder.length).toBeGreaterThan(20);
      for (const note of ladder) {
        expect(inScale(key, note.midi)).toBe(true);
        if (note.role !== 'colour') continue;
        for (const t of triad) expect([1, 6, 11]).not.toContain(mod(note.midi - t.midi, 12));
      }
    }
  });

  it('a ladder is sorted, stays in its range, and holds five notes to the octave (three without colours)', () => {
    for (const { key, degree } of everyChord()) {
      for (const [low, high] of DROP_BANDS) {
        const full = chordLadder(key, degree, low, high);
        expect(full.length).toBe(5);
        expect(chordLadder(key, degree, low, high, false).length).toBe(3);
        for (let i = 0; i < full.length; i++) {
          expect(full[i]!.midi).toBeGreaterThanOrEqual(low);
          expect(full[i]!.midi).toBeLessThanOrEqual(high);
          if (i > 0) expect(full[i]!.midi).toBeGreaterThan(full[i - 1]!.midi);
        }
      }
    }
    expect(chordLadder({ mode: 'ionian', tonic: 48 }, 0, 60, 72, false).map((n) => n.midi)).toEqual([60, 64, 67, 72]);
    expect(chordLadder({ mode: 'ionian', tonic: 48 }, 0, 80, 70)).toEqual([]);
  });

  it('nextChord never repeats a chord, never leaves the mode, and repeats itself for the same u', () => {
    const rng = createRng(5);
    for (const mode of MODE_NAMES) {
      const allowed = MODE_CHORDS[mode].map((c) => c.degree);
      for (const from of allowed) {
        for (let i = 0; i < 200; i++) {
          const u = rng();
          const next = nextChord(mode, from, i % 5, u);
          expect(allowed).toContain(next);
          expect(next).not.toBe(from);
          expect(nextChord(mode, from, i % 5, u)).toBe(next);
        }
      }
    }
  });

  it('nextChord is pulled home the longer the harmony has been away', () => {
    const home = (away: number, mode: ModeName): number => {
      const rng = createRng(9);
      let n = 0;
      for (let i = 0; i < 4000; i++) if (nextChord(mode, 3, away, rng()) === 0) n++;
      return n / 4000;
    };
    for (const mode of ['ionian', 'dorian', 'aeolian'] as const) {
      expect(home(4, mode)).toBeGreaterThan(home(0, mode) + 0.1);
      expect(home(0, mode)).toBeGreaterThan(0.1);
      expect(home(4, mode)).toBeLessThan(0.8);
    }
  });

  it('a random walk through the chords visits all of them and returns to the tonic often', () => {
    for (const mode of MODE_NAMES) {
      const rng = createRng(21);
      const seen = new Map<number, number>();
      let chord = 0;
      let away = 0;
      let longest = 0;
      for (let i = 0; i < 3000; i++) {
        chord = nextChord(mode, chord, away, rng());
        away = chord === 0 ? 0 : away + 1;
        longest = Math.max(longest, away);
        seen.set(chord, (seen.get(chord) ?? 0) + 1);
      }
      expect(seen.size).toBe(MODE_CHORDS[mode].length);
      expect(seen.get(0)! / 3000).toBeGreaterThan(0.25);
      expect(longest).toBeLessThan(12);
    }
  });

  it('a chord lasts 8, 12 or 16 beats', () => {
    const rng = createRng(2);
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) seen.add(chordBeats(rng()));
    expect([...seen].sort((a, b) => a - b)).toEqual([8, 12, 16]);
  });

  it('the pad voices the root in the bass, the fifth, the third a tenth up, and a colour once the piece has filled in', () => {
    for (const { key, degree } of everyChord()) {
      for (const floor of [36, 38, 40]) {
        const plain = padVoicing(key, degree, false, floor);
        const rich = padVoicing(key, degree, true, floor);
        expect(plain.length).toBe(3);
        expect(rich.length).toBe(4);
        expect(rich.slice(0, 3)).toEqual(plain);
        const tones = chordTones(key.mode, degree);
        // The root is the lowest note, within an octave of the floor.
        expect(mod(plain[0]!, 12)).toBe(mod(key.tonic + degreeSemitone(key.mode, degree), 12));
        expect(plain[0]!).toBeGreaterThanOrEqual(floor);
        expect(plain[0]!).toBeLessThan(floor + 12);
        expect(plain[1]! - plain[0]!).toBe(7);
        expect(plain[2]! - plain[0]!).toBe(12 + tones[1]!.interval);
        expect(mod(rich[3]! - rich[0]!, 12)).toBe(tones[1]!.interval === 4 ? 2 : 10);
        // Low to high, and the colour sits clear above the tenth.
        for (let i = 1; i < 4; i++) expect(rich[i]!).toBeGreaterThan(rich[i - 1]!);
        expect(rich[3]! - rich[2]!).toBeGreaterThanOrEqual(2);
        expect(rich[3]!).toBeLessThan(80);
        for (const midi of rich) expect(inScale(key, midi)).toBe(true);
      }
    }
    expect(padVoicing({ mode: 'ionian', tonic: 48 }, 0, true)).toEqual([48, 55, 64, 74]);
    expect(padVoicing({ mode: 'aeolian', tonic: 45 }, 0, true)).toEqual([45, 52, 60, 67]);
    expect(padFloor(0)).toBe(36);
    expect(padFloor(1)).toBe(40);
    expect(padFloor(0.5)).toBe(38);
    expect(padFloor(7)).toBe(40);
  });

  it('pitchGain favours the bass a little and never runs away', () => {
    expect(pitchGain(64)).toBe(1);
    expect(pitchGain(40)).toBeGreaterThan(pitchGain(64));
    expect(pitchGain(90)).toBeLessThan(pitchGain(64));
    expect(pitchGain(0)).toBe(1.5);
    expect(pitchGain(127)).toBe(0.55);
  });
});

// ---------------------------------------------------------------------------------------------

describe('the palette chooses the key', () => {
  const ink = (hue: number, light = 0.5, chroma = 0.8) => ({ index: 0, hue, light, chroma });

  it('reads warmth, lightness and colourfulness from the inks', () => {
    expect(paletteCharacter([])).toEqual({ warmth: 0, light: 0.5, chroma: 0.5 });
    const warm = paletteCharacter([ink(0.02), ink(0.08), ink(0.13)]);
    const cool = paletteCharacter([ink(0.55), ink(0.62), ink(0.5)]);
    const grey = paletteCharacter([ink(0.05, 0.5, 0), ink(0.6, 0.5, 0)]);
    expect(warm.warmth).toBeGreaterThan(0.5);
    expect(cool.warmth).toBeLessThan(-0.5);
    expect(grey.warmth).toBe(0);
    expect(paletteCharacter([ink(0.1, 0.2), ink(0.1, 0.6)]).light).toBeCloseTo(0.4, 9);
    expect(warm.chroma).toBeCloseTo(0.8, 9);
  });

  it('cleans up inks that are not what they should be', () => {
    expect(cleanInk(null)).toEqual({ index: 0, hue: 0, light: 0.5, chroma: 0.5 });
    expect(cleanInk({ index: 99, hue: 1.25, light: 7, chroma: -2 })).toEqual({ index: 15, hue: 0.25, light: 1, chroma: 0 });
    expect(cleanInk({ hue: NaN, light: Infinity })).toEqual({ index: 0, hue: 0, light: 0.5, chroma: 0.5 });
    expect(cleanInk({ hue: -0.25 }).hue).toBeCloseTo(0.75, 9);
    const mess = paletteCharacter([null, {}, { hue: NaN }] as never);
    expect(Number.isFinite(mess.warmth) && Number.isFinite(mess.light) && Number.isFinite(mess.chroma)).toBe(true);
  });

  it('warm palettes lean to the major-sided modes, cool ones to the minor-sided', () => {
    const rng = createRng(6);
    for (let i = 0; i < 300; i++) {
      expect(['mixolydian', 'ionian', 'lydian']).toContain(chooseMode(0.6, rng()));
      expect(['dorian', 'aeolian']).toContain(chooseMode(-0.6, rng()));
      expect(MODE_NAMES).toContain(chooseMode(0, rng()));
    }
    expect(chooseMode(0.6, 0)).toBe('mixolydian');
    expect(chooseMode(-0.6, 0.99)).toBe('aeolian');
  });

  it('the tonic sits in the bass register, higher for light palettes, and moves to a near key', () => {
    const rng = createRng(8);
    for (let i = 0; i < 500; i++) {
      const light = rng();
      const first = chooseTonic(null, light, rng());
      expect(first).toBeGreaterThanOrEqual(41);
      expect(first).toBeLessThanOrEqual(57);
      expect([0, 2, 3, 5, 7, 9, 10]).toContain(mod(first, 12));
      const next = chooseTonic(first, light, rng());
      expect(next).toBeGreaterThanOrEqual(41);
      expect(next).toBeLessThanOrEqual(57);
      expect([7, 5, 2, 10, 3, 9]).toContain(mod(next - first, 12));
    }
    expect(chooseTonic(null, 0, 0)).toBeLessThan(chooseTonic(null, 1, 0) + 12);
    expect(Math.min(...[0, 0.2, 0.5, 0.9].map((u) => chooseTonic(null, 1, u)))).toBeGreaterThanOrEqual(46);
    expect(Math.max(...[0, 0.2, 0.5, 0.9].map((u) => chooseTonic(null, 0, u)))).toBeLessThanOrEqual(52);
  });

  it('the tempo is 60 to 72 beats a minute', () => {
    expect(chooseTempo(0)).toBe(60);
    expect(chooseTempo(1)).toBe(72);
    expect(chooseTempo(0.5)).toBe(66);
    expect(chooseTempo(-3)).toBe(60);
    expect(chooseTempo(9)).toBe(72);
  });
});

// ---------------------------------------------------------------------------------------------

describe('ink and position to pitch', () => {
  it('lightness picks the octave: dark low, light high', () => {
    expect(inkBand(0)).toBe(0);
    expect(inkBand(0.35)).toBe(0);
    expect(inkBand(0.5)).toBe(1);
    expect(inkBand(0.7)).toBe(2);
    expect(inkBand(1)).toBe(2);
    expect(DROP_BANDS[0][1]).toBeLessThan(DROP_BANDS[1][0]);
    expect(DROP_BANDS[1][1]).toBeLessThan(DROP_BANDS[2][0]);
    expect(midiToHz(DROP_BANDS[2][1])).toBeLessThan(1000);
  });

  it('hue leans the choice towards one note of the chord, round the colour wheel', () => {
    const base = [1, 1, 1, 1, 1];
    for (let k = 0; k < 5; k++) {
      const w = hueWeights(base, (k + 0.5) / 5);
      expect(w.indexOf(Math.max(...w))).toBe(k);
      for (const v of w) expect(v).toBeGreaterThan(0);
      expect(w[k]! / w[(k + 2) % 5]!).toBeGreaterThan(3);
    }
    // Just below 1 is next to just above 0.
    const nearEnd = hueWeights(base, 0.999);
    const nearStart = hueWeights(base, 0.001);
    for (let k = 0; k < 5; k++) expect(nearEnd[k]).toBeCloseTo(nearStart[k]!, 1);
    expect(hueWeights(base, 1.3)).toEqual(hueWeights(base, 0.3));
    // The chord's own preferences survive.
    expect(hueWeights([1, 0, 1], 0.5)[1]).toBe(0);
  });

  it('reads a hue against the palette, so that neighbouring inks do not all play one note', () => {
    // No palette to go by: the hue as it is.
    expect(hueLean(0.3, [])).toBeCloseTo(0.3, 9);
    expect(hueLean(0.3, [0.9])).toBeCloseTo(0.3, 9);
    expect(hueLean(1.3, [])).toBeCloseTo(0.3, 9);
    expect(hueLean(NaN, [])).toBe(0);
    // Three warm inks close together are spread evenly, in their order round the wheel.
    const warm = [0.13, 0.98, 0.08];
    expect(hueLean(0.98, warm)).toBeCloseTo(1 / 6, 9);
    expect(hueLean(0.08, warm)).toBeCloseTo(3 / 6, 9);
    expect(hueLean(0.13, warm)).toBeCloseTo(5 / 6, 9);
    // An ink not on the bench points where its nearest neighbour does.
    expect(hueLean(0.1, warm)).toBeCloseTo(3 / 6, 9);
    expect(hueLean(0.6, warm)).toBeCloseTo(hueLean(0.13, warm) > 0.5 && Math.abs(0.6 - 0.13) < Math.abs(0.6 - 0.98) ? 5 / 6 : 1 / 6, 9);
    // Repeats and nonsense in the palette do not count.
    expect(hueLean(0.08, [0.08, 0.08, 1.08, NaN, 0.5])).toBeCloseTo(hueLean(0.08, [0.08, 0.5]), 9);
    // Every ink of any palette gets its own place, in hue order from the widest gap.
    const rng = createRng(31);
    for (let trial = 0; trial < 200; trial++) {
      const palette = Array.from({ length: 2 + Math.floor(rng() * 10) }, () => rng());
      const leans = palette.map((h) => hueLean(h, palette));
      expect(new Set(leans.map((v) => v.toFixed(6))).size).toBe(palette.length);
      for (const v of leans) {
        expect(v).toBeGreaterThan(0);
        expect(v).toBeLessThan(1);
      }
      const byLean = palette.map((h, i) => ({ h, lean: leans[i]! })).sort((a, b) => a.lean - b.lean);
      let turns = 0;
      for (let i = 1; i < byLean.length; i++) if (byLean[i]!.h < byLean[i - 1]!.h) turns++;
      expect(turns).toBeLessThanOrEqual(1);
    }
    // With five notes to choose from, three inks lean to three different ones.
    const picks = warm.map((h) => {
      const w = hueWeights([1, 1, 1, 1, 1], hueLean(h, warm));
      return w.indexOf(Math.max(...w));
    });
    expect(new Set(picks).size).toBe(3);
  });

  it('an ink leans to its own note: the nearest gets about half the choices, the far ones few', () => {
    for (const hue of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const weights = hueWeights([1, 1, 1, 1, 1], hue);
      const total = weights.reduce((s, w) => s + w, 0);
      const sorted = [...weights].sort((a, b) => b - a);
      expect(sorted[0]! / total).toBeGreaterThan(0.45);
      expect(sorted[0]! / total).toBeLessThan(0.7);
      expect((sorted[0]! + sorted[1]! + sorted[2]!) / total).toBeGreaterThan(0.85);
      expect(sorted[4]! / total).toBeGreaterThan(0.02);
    }
    // A hue between two notes shares itself between them.
    const between = hueWeights([1, 1, 1, 1, 1], 0.4);
    expect(between[1]).toBeCloseTo(between[2]!, 9);
    // The chord's preference for its triad still shows through the lean.
    const ladder = chordLadder({ mode: 'dorian', tonic: 45 }, 0, 60, 71);
    const leaned = hueWeights(ladder.map((n) => n.weight), 0.5);
    const triad = ladder.reduce((s, n, i) => s + (n.role === 'colour' ? 0 : leaned[i]!), 0);
    expect(triad / leaned.reduce((s, w) => s + w, 0)).toBeGreaterThan(0.5);
  });

  it('radius sets loudness and length', () => {
    expect(radiusNorm(0.005)).toBe(0);
    expect(radiusNorm(0.2)).toBeCloseTo(1, 9);
    expect(radiusNorm(0.0001)).toBe(0);
    expect(radiusNorm(5)).toBe(1);
    expect(radiusNorm(0)).toBe(0);
    let lastV = 0;
    let lastL = 0;
    for (const r of [0.005, 0.01, 0.03, 0.08, 0.2]) {
      expect(dropVelocity(r)).toBeGreaterThan(lastV);
      expect(dropLength(r, 60)).toBeGreaterThan(lastL);
      lastV = dropVelocity(r);
      lastL = dropLength(r, 60);
    }
    expect(dropVelocity(0.2)).toBeLessThanOrEqual(1);
    expect(dropLength(0.05, 48)).toBeGreaterThan(dropLength(0.05, 80));
    expect(dropLength(0.2, 36)).toBeLessThan(5);
    expect(dropLength(0.005, 96)).toBeGreaterThan(0.5);
  });

  it('a sprinkle scatters one to six notes', () => {
    expect(scatterCount(0)).toBe(0);
    expect(scatterCount(1)).toBe(1);
    expect(scatterCount(200)).toBe(6);
    expect(scatterCount(1e9)).toBe(6);
    let last = 0;
    for (let n = 1; n < 400; n++) {
      expect(scatterCount(n)).toBeGreaterThanOrEqual(last);
      last = scatterCount(n);
    }
  });

  it('positions map onto ladders without falling off either end', () => {
    expect(ladderIndex(0, 8)).toBe(0);
    expect(ladderIndex(1, 8)).toBe(7);
    expect(ladderIndex(0.5, 8)).toBe(4);
    expect(ladderIndex(-3, 8)).toBe(0);
    expect(ladderIndex(3, 8)).toBe(7);
    expect(ladderIndex(0.5, 0)).toBe(-1);
    expect(stylusPosition(0)).toBe(1);
    expect(stylusPosition(1)).toBe(0);
    expect(strumPosition(0, 1)).toBe(0);
    expect(strumPosition(1, 0)).toBe(1);
    expect(strumPosition(0.5, 0.5)).toBe(0.5);
    expect(strumPosition(0.8, 0.5)).toBeGreaterThan(strumPosition(0.2, 0.5));
    expect(strumPosition(0.5, 0.2)).toBeGreaterThan(strumPosition(0.5, 0.8));
  });

  it('more tines roll more notes, three to six', () => {
    expect(rollCount(2)).toBe(3);
    expect(rollCount(4)).toBe(4);
    expect(rollCount(8)).toBe(5);
    expect(rollCount(16)).toBe(6);
    expect(rollCount(64)).toBe(6);
    expect(rollCount(1)).toBe(3);
  });

  it('the reveal climbs the tonic triad and lands on the tonic, in every key', () => {
    for (const key of everyKey()) {
      const figure = revealFigure(key);
      expect(figure.length).toBe(8);
      const third = chordTones(key.mode, 0)[1]!.interval;
      for (let i = 0; i < figure.length; i++) {
        const n = figure[i]!;
        expect([0, third, 7]).toContain(mod(n.midi - key.tonic, 12));
        expect(n.midi).toBeGreaterThanOrEqual(41);
        expect(n.midi).toBeLessThanOrEqual(93);
        expect(n.velocity).toBeGreaterThan(0);
        expect(n.velocity).toBeLessThanOrEqual(0.7);
        expect(n.length).toBeGreaterThan(1);
        if (i > 0) expect(n.step).toBeGreaterThanOrEqual(figure[i - 1]!.step);
      }
      // Four rising notes an eighth apart, each a little stronger, then the landing.
      for (let i = 1; i < 4; i++) expect(figure[i]!.velocity).toBeGreaterThan(figure[i - 1]!.velocity);
      expect(Math.max(...figure.map((n) => n.velocity))).toBe(figure[5]!.velocity);
      const climb = figure.slice(0, 4);
      expect(climb.map((n) => n.step)).toEqual([0, 2, 4, 6]);
      for (let i = 1; i < 4; i++) expect(climb[i]!.midi).toBeGreaterThan(climb[i - 1]!.midi);
      expect(mod(climb[0]!.midi - key.tonic, 12)).toBe(7);
      expect(mod(climb[1]!.midi - key.tonic, 12)).toBe(0);
      const landing = figure.slice(4);
      expect(landing.filter((n) => mod(n.midi - key.tonic, 12) === 0).length).toBe(3);
      expect(Math.max(...landing.map((n) => n.length))).toBeGreaterThan(4);
      expect(landing.filter((n) => n.bell).length).toBe(1);
      expect(landing[1]!.midi).toBe(climb[1]!.midi + 12);
    }
  });
});

// ---------------------------------------------------------------------------------------------

describe('the loose grid', () => {
  it('sounds at once just after a grid line, and otherwise waits for the next', () => {
    expect(quantizeLoose(10.05, 10, 0.25, 0.3)).toBe(10.05);
    expect(quantizeLoose(10.1, 10, 0.25, 0.3)).toBeCloseTo(10.25, 9);
    expect(quantizeLoose(10.24, 10, 0.25, 0.3)).toBeCloseTo(10.25, 9);
    expect(quantizeLoose(10, 10, 0.25, 0.3)).toBe(10);
    // The anchor may be any grid line, ahead of now or behind it.
    expect(quantizeLoose(9.9, 10, 0.25, 0.3)).toBeCloseTo(10, 9);
    expect(quantizeLoose(9.8, 10, 0.25, 0.3)).toBe(9.8);
    expect(quantizeLoose(3.3, 100, 0.25, 0.3)).toBe(3.3);
    expect(quantizeLoose(3.4, 100, 0.25, 0.3)).toBeCloseTo(3.5, 9);
  });

  it('never answers with a time before now, nor more than a step away', () => {
    const rng = createRng(13);
    for (let i = 0; i < 5000; i++) {
      const now = rng() * 100;
      const anchor = rng() * 100;
      const step = 0.05 + rng() * 0.4;
      const tolerance = rng() * 0.6;
      const t = quantizeLoose(now, anchor, step, tolerance);
      expect(t).toBeGreaterThanOrEqual(now);
      expect(t - now).toBeLessThanOrEqual(step * (1 - tolerance) + 1e-9);
      if (t !== now) {
        const lines = (t - anchor) / step;
        expect(Math.abs(lines - Math.round(lines))).toBeLessThan(1e-6);
      }
    }
    expect(quantizeLoose(5, 0, 0, 0.3)).toBe(5);
    expect(quantizeLoose(5, 0, -1, 0.3)).toBe(5);
    expect(quantizeLoose(5, 0, NaN, 0.3)).toBe(5);
  });

  it('with no tolerance everything waits for the line; with full tolerance nothing does', () => {
    expect(quantizeLoose(1.01, 0, 0.5, 0)).toBeCloseTo(1.5, 9);
    expect(quantizeLoose(1.49, 0, 0.5, 1)).toBe(1.49);
  });

  it('gridSlot names the line a time belongs to', () => {
    expect(gridSlot(10.25, 10, 0.25)).toBe(1);
    expect(gridSlot(10.05, 10, 0.25)).toBe(0);
    expect(gridSlot(9.5, 10, 0.25)).toBe(-2);
    expect(gridSlot(3, 10, 0)).toBe(0);
  });

  it('human error is small, two-sided, and never puts a note in the past', () => {
    expect(humanize(5, 0, 0.5, 0.012)).toBe(5);
    expect(humanize(5, 0, 0, 0.012)).toBeCloseTo(4.988, 9);
    expect(humanize(5, 0, 1, 0.012)).toBeCloseTo(5.012, 9);
    expect(humanize(5, 5, 0, 0.012)).toBe(5);
    expect(humanize(5, 4.995, 0, 0.012)).toBe(4.995);
  });
});

// ---------------------------------------------------------------------------------------------

describe('how busy the score is', () => {
  it('work adds to the piece and to the moment, and both are bounded', () => {
    let a = QUIET;
    a = addActivity(a, 'drop');
    expect(a.fill).toBeGreaterThan(0);
    expect(a.energy).toBeGreaterThan(a.fill);
    for (let i = 0; i < 200; i++) a = addActivity(a, 'sprinkle');
    expect(a).toEqual({ fill: 1, energy: 1 });
    expect(addActivity(QUIET, 'stroke', 0)).toEqual(QUIET);
    expect(addActivity(QUIET, 'stroke', -4)).toEqual(QUIET);
    expect(addActivity(QUIET, 'stroke', NaN)).toEqual(QUIET);
    expect(addActivity(QUIET, 'stroke', 2).fill).toBeCloseTo(2 * addActivity(QUIET, 'stroke', 1).fill, 9);
  });

  it('energy drains away; what is on the bath stays', () => {
    const a = { fill: 0.6, energy: 0.8 };
    expect(decayActivity(a, 0)).toEqual(a);
    const later = decayActivity(a, 14);
    expect(later.fill).toBe(0.6);
    expect(later.energy).toBeCloseTo(0.8 / Math.E, 9);
    expect(decayActivity(a, 120).energy).toBeLessThan(0.001);
    expect(decayActivity(a, -5)).toEqual(a);
    // Draining in steps is the same as draining at once.
    let stepped = a;
    for (let i = 0; i < 100; i++) stepped = decayActivity(stepped, 0.14);
    expect(stepped.energy).toBeCloseTo(later.energy, 9);
  });

  it('density is nothing on a bare bath, rises with work, and thins when the visitor stays away', () => {
    expect(density(QUIET, 0)).toBe(0);
    expect(density(QUIET, 1000)).toBe(0);
    expect(density({ fill: 1, energy: 1 }, 0)).toBe(1);
    expect(density({ fill: 0.5, energy: 0.5 }, 0)).toBeCloseTo(0.5, 9);
    const full = { fill: 1, energy: 0 };
    expect(density(full, 0)).toBeCloseTo(0.4, 9);
    expect(density(full, 45)).toBeCloseTo(0.4 / Math.E, 9);
    expect(density(full, 300)).toBeLessThan(0.001);
    expect(density(full, -10)).toBeCloseTo(0.4, 9);
  });

  it('a bare bath gets a rare note, a busy one about three notes in four beats', () => {
    expect(METRIC.length).toBe(16);
    const perBar = (d: number): number => METRIC.reduce((s, _, i) => s + stepProbability(i, d), 0);
    expect(perBar(0)).toBeGreaterThan(0.15);
    expect(perBar(0)).toBeLessThan(0.4);
    expect(perBar(1)).toBeGreaterThan(2);
    expect(perBar(1)).toBeLessThan(3.2);
    expect(perBar(0.5)).toBeGreaterThan(perBar(0.2));
    for (let i = 0; i < 16; i++) {
      for (const d of [0, 0.3, 1, 7, -2]) {
        expect(stepProbability(i, d)).toBeGreaterThan(0);
        expect(stepProbability(i, d)).toBeLessThanOrEqual(0.9);
      }
    }
    // The beat attracts notes more than the sixteenths between.
    expect(stepProbability(0, 0.5)).toBeGreaterThan(stepProbability(4, 0.5));
    expect(stepProbability(4, 0.5)).toBeGreaterThan(stepProbability(2, 0.5));
    expect(stepProbability(2, 0.5)).toBeGreaterThan(stepProbability(1, 0.5));
    expect(stepProbability(16, 0.5)).toBe(stepProbability(0, 0.5));
    expect(stepProbability(-1, 0.5)).toBe(stepProbability(15, 0.5));
  });

  it('the longer nothing has sounded, the likelier a note: a bare bath is sparse but never dead', () => {
    expect(stepProbability(0, 0, 0)).toBe(stepProbability(0, 0));
    expect(stepProbability(0, 0, 80)).toBeCloseTo(stepProbability(0, 0) * 5, 9);
    expect(stepProbability(0, 0, 1e6)).toBeCloseTo(stepProbability(0, 0) * 12, 9);
    expect(stepProbability(0, 0, -50)).toBe(stepProbability(0, 0));
    expect(stepProbability(0, 1, 1e6)).toBe(0.9);
    // Play it out: sixteenths at 66 beats a minute, a note whenever the dice say so.
    const rng = createRng(19);
    const sixteenth = 60 / 66 / 4;
    const gaps: number[] = [];
    let since = 0;
    for (let step = 0; step < 400000; step++) {
      if (rng() < stepProbability(step, 0, since)) {
        gaps.push(since * sixteenth);
        since = 0;
      } else since++;
    }
    const mean = gaps.reduce((s, g) => s + g, 0) / gaps.length;
    gaps.sort((a, b) => a - b);
    expect(mean).toBeGreaterThan(6);
    expect(mean).toBeLessThan(14);
    // Mostly several seconds apart, and hardly ever more than half a minute without one.
    expect(gaps[Math.floor(gaps.length * 0.25)]!).toBeGreaterThan(3);
    expect(gaps[Math.floor(gaps.length * 0.5)]!).toBeGreaterThan(6);
    expect(gaps[Math.floor(gaps.length * 0.99)]!).toBeLessThan(30);
    expect(gaps[gaps.length - 1]!).toBeLessThan(50);
  });

  it('the melody moves by step, stays on its ladder, and drifts back from the ends', () => {
    const rng = createRng(17);
    let index = 4;
    let sum = 0;
    const visits = new Array<number>(9).fill(0);
    for (let i = 0; i < 20000; i++) {
      const next = melodyStep(index, 9, rng());
      expect(next).toBeGreaterThanOrEqual(0);
      expect(next).toBeLessThanOrEqual(8);
      expect(Math.abs(next - index)).toBeLessThanOrEqual(2);
      index = next;
      visits[index]!++;
      sum += index;
    }
    expect(sum / 20000).toBeGreaterThan(3);
    expect(sum / 20000).toBeLessThan(5);
    expect(visits[4]!).toBeGreaterThan(visits[0]!);
    expect(visits[4]!).toBeGreaterThan(visits[8]!);
    for (const v of visits) expect(v).toBeGreaterThan(0);
    expect(melodyStep(0, 1, 0.5)).toBe(0);
    expect(melodyStep(3, 0, 0.5)).toBe(0);
    for (const u of [0, 0.3, 0.7, 0.999]) {
      expect(melodyStep(0, 2, u)).toBeGreaterThanOrEqual(0);
      expect(melodyStep(1, 2, u)).toBeLessThanOrEqual(1);
    }
  });
});

// ---------------------------------------------------------------------------------------------

describe('foley mappings', () => {
  it('pan follows x and keeps inside three quarters of the field', () => {
    expect(panFor(0.5)).toBe(0);
    expect(panFor(0)).toBe(-0.75);
    expect(panFor(1)).toBe(0.75);
    expect(panFor(-9)).toBe(-0.75);
    expect(panFor(9)).toBe(0.75);
    expect(panFor(0.7)).toBeGreaterThan(panFor(0.6));
  });

  it('speed is felt from nothing to nearly everything', () => {
    expect(speedCurve(0)).toBe(0);
    expect(speedCurve(-1)).toBe(0);
    expect(speedCurve(0.5)).toBeCloseTo(0.5, 9);
    expect(speedCurve(1000)).toBeLessThan(1);
    expect(speedCurve(2)).toBeGreaterThan(speedCurve(1));
  });

  it('bigger drops are lower, longer and louder, and every bubble chirps upward', () => {
    const sizes = [0.005, 0.01, 0.03, 0.08, 0.2].map((r) => dropFoley(r));
    for (let i = 1; i < sizes.length; i++) {
      expect(sizes[i]!.freq).toBeLessThan(sizes[i - 1]!.freq);
      expect(sizes[i]!.length).toBeGreaterThan(sizes[i - 1]!.length);
      expect(sizes[i]!.level).toBeGreaterThan(sizes[i - 1]!.level);
    }
    for (const s of sizes) {
      expect(s.rise).toBeGreaterThan(1.2);
      expect(s.rise).toBeLessThan(2);
      expect(s.freq).toBeGreaterThan(400);
      expect(s.freq).toBeLessThanOrEqual(2400);
      expect(s.length).toBeGreaterThan(0.03);
      expect(s.length).toBeLessThan(0.2);
      expect(s.level).toBeGreaterThan(0.2);
      expect(s.level).toBeLessThanOrEqual(1);
    }
  });

  it('a sprinkle is thinned above two dozen droplets and never becomes a wall of noise', () => {
    expect(sprinklePlan(0, 0.5).grains).toBe(0);
    expect(sprinklePlan(-4, 0.5).grains).toBe(0);
    expect(sprinklePlan(NaN, 0.5).grains).toBe(0);
    for (let n = 1; n <= 24; n++) {
      expect(sprinklePlan(n, 0.5).grains).toBe(n);
      expect(sprinklePlan(n, 0.5).bed).toBe(0);
    }
    expect(sprinklePlan(200, 0.6).grains).toBe(48);
    expect(sprinklePlan(1e9, 0.6).grains).toBe(64);
    let lastGrains = 0;
    let lastGain = 1;
    let lastBed = 0;
    for (let n = 1; n < 3000; n = Math.ceil(n * 1.3)) {
      const p = sprinklePlan(n, 0.5);
      expect(p.grains).toBeGreaterThanOrEqual(lastGrains);
      expect(p.gain).toBeLessThanOrEqual(lastGain);
      expect(p.gain).toBeGreaterThan(0.5);
      expect(p.bed).toBeGreaterThanOrEqual(lastBed);
      expect(p.bed).toBeLessThanOrEqual(1);
      lastGrains = p.grains;
      lastGain = p.gain;
      lastBed = p.bed;
    }
    // Loudness of the droplets together goes as gain times the root of their number.
    const loudness = (n: number): number => 20 * Math.log10(sprinklePlan(n, 0.5).gain * Math.sqrt(sprinklePlan(n, 0.5).grains));
    expect(loudness(200) - loudness(12)).toBeGreaterThan(2);
    expect(loudness(200) - loudness(12)).toBeLessThan(6);
    expect(loudness(100000) - loudness(200)).toBeLessThan(1.5);
    expect(sprinklePlan(5, 0).seconds).toBe(0.04);
    expect(sprinklePlan(5, 99).seconds).toBe(2.5);
    expect(sprinklePlan(5, NaN).seconds).toBe(0.3);
  });

  it('a still tool is silent; faster is louder and brighter', () => {
    for (const tines of [1, 6, 32, 64]) {
      const still = strokeFoley(0, tines);
      expect(still.level).toBe(0);
      expect(still.gurgle).toBe(0);
      let last = still;
      for (const speed of [0.1, 0.4, 1, 3]) {
        const s = strokeFoley(speed, tines);
        expect(s.level).toBeGreaterThan(last.level);
        expect(s.centre).toBeGreaterThan(last.centre);
        expect(s.soften).toBeGreaterThan(last.soften);
        expect(s.gurgle).toBeGreaterThan(last.gurgle);
        last = s;
      }
    }
  });

  it('more tines is fuller and slightly louder, never harsh', () => {
    const one = strokeFoley(1, 1);
    const rake = strokeFoley(1, 6);
    const comb = strokeFoley(1, 48);
    expect(rake.level).toBeGreaterThan(one.level);
    expect(comb.level).toBeGreaterThan(rake.level);
    expect(20 * Math.log10(comb.level / one.level)).toBeLessThan(4);
    expect(comb.q).toBeLessThan(rake.q);
    expect(rake.q).toBeLessThan(one.q);
    expect(comb.q).toBeGreaterThan(0.4);
    expect(comb.centre).toBeLessThanOrEqual(one.centre);
    expect(comb.soften).toBeLessThanOrEqual(one.soften);
    expect(comb.gurgle).toBeGreaterThan(one.gurgle);
    for (const tines of [1, 8, 64, 256]) {
      const fast = strokeFoley(20, tines);
      expect(fast.level).toBeLessThan(1);
      expect(fast.centre).toBeLessThan(2600);
      expect(fast.soften).toBeLessThan(4300);
    }
    expect(clamp(strokeFoley(1, 0).level, 0, 1)).toBe(one.level);
  });
});
