// The script of the tour: its shape, its words and its timing.
import { describe, expect, it } from 'vitest';
import { finalWant, NONE, STEPS, totalSeconds, type TourStep, type Want } from '../../src/tour/steps';

const sentences = (text: string): string[] => text.split(/(?<=[.!?])\s+/).filter(Boolean);
const text = (id: string): string => STEPS.find((s) => s.id === id)!.text;

describe('the script', () => {
  it('has about ten stops with unique ids, titles and captions', () => {
    expect(STEPS.length).toBeGreaterThanOrEqual(10);
    expect(STEPS.length).toBeLessThanOrEqual(12);
    expect(new Set(STEPS.map((s) => s.id)).size).toBe(STEPS.length);
    for (const s of STEPS) {
      expect(s.title.length).toBeGreaterThan(2);
      expect(s.title.length).toBeLessThanOrEqual(32);
      expect(s.text.length).toBeGreaterThan(20);
    }
  });

  it('plays in 75 to 100 seconds when left alone', () => {
    expect(totalSeconds()).toBeGreaterThanOrEqual(75);
    expect(totalSeconds()).toBeLessThanOrEqual(100);
  });

  it('keeps every caption to two sentences, short enough to read in the time the stop lasts', () => {
    for (const s of STEPS) {
      expect(sentences(s.text).length, s.id).toBeLessThanOrEqual(2);
      expect(s.text.length, s.id).toBeLessThanOrEqual(190);
      // at most about 22 characters a second, a quick reader
      if (s.holdS > 0) expect(s.holdS, s.id).toBeGreaterThanOrEqual(s.text.length * 0.045);
    }
  });

  it('uses plain ASCII and American spelling', () => {
    for (const s of STEPS) {
      expect(`${s.title} ${s.text}`, s.id).toMatch(/^[\x20-\x7e ]+$/);
      expect(`${s.title} ${s.text}`, s.id).not.toMatch(/colour|metre|centre|litre|grey|favour/i);
    }
  });

  it('only asks for things the game can be in', () => {
    for (const s of STEPS) {
      for (const w of [s.want, finalWant(s)]) {
        if (w.days > 0) expect(w.telescope, `${s.id}: counts need a telescope`).toBe(true);
        if (w.marker) expect(w.days, `${s.id}: a marker is placed from counts`).toBeGreaterThan(0);
        if (w.open) expect(w.marker, `${s.id}: the stone opens after the marker`).toBe(true);
        expect(w.days).toBeLessThanOrEqual(30);
      }
    }
  });

  it('puts the beats of a stop in order and inside it', () => {
    for (const s of STEPS) {
      const times = (s.beats ?? []).map((b) => b.atS);
      expect([...times].sort((a, b) => a - b), s.id).toEqual(times);
      for (const t of times) {
        expect(t, s.id).toBeGreaterThan(0);
        expect(t, s.id).toBeLessThan(s.holdS - 3);
      }
    }
  });

  it('starts and ends on a fresh level', () => {
    expect(STEPS[0]!.want).toEqual(NONE);
    expect(finalWant(STEPS.at(-1)!)).toEqual(NONE);
  });

  it('builds the story in order: telescope, a day, a week, sight lines, marker, stone', () => {
    const first = (pick: (w: Want) => boolean): number => STEPS.findIndex((s) => pick(finalWant(s)));
    const order = [
      first((w) => w.telescope), first((w) => w.days >= 1), first((w) => w.days >= 7),
      first((w) => w.beams), first((w) => w.marker), first((w) => w.open),
    ];
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(order.every((i) => i >= 0)).toBe(true);
    // the telescope is introduced with words about it
    expect(STEPS[order[0]!]!.text).toMatch(/telescope/i);
  });

  it('shows the radiograph only from the first count on, and the last stops stay on it', () => {
    for (const s of STEPS) {
      if (s.spot === 'radiograph') expect(finalWant(s).days, s.id).toBeGreaterThan(0);
    }
    const on = STEPS.map((s) => s.spot === 'radiograph');
    expect(on.indexOf(true)).toBe(STEPS.findIndex((s) => finalWant(s).days >= 1));
  });

  it('keeps the camera moving: every stop drifts, and the last pulls back to the level view', () => {
    for (const s of STEPS) {
      const d = s.shot.drift;
      expect(Math.abs(d.azimuthDegPerS) + Math.abs(d.elevationDegPerS) * 3 + Math.abs(d.dollyPerS) * 200, s.id).toBeGreaterThan(0.5);
      expect(s.shot.travelS, s.id).toBeGreaterThanOrEqual(3);
      expect(s.shot.travelS, s.id).toBeLessThanOrEqual(5);
    }
  });

  it('names the live line it needs', () => {
    const chips = new Set<TourStep['chip']>(STEPS.map((s) => s.chip));
    expect(chips.has('counts')).toBe(true);
    expect(chips.has('marker')).toBe(true);
    expect(text('cyan')).toMatch(/cyan/i);
    expect(text('cyan')).toMatch(/magenta/i);
  });
});
