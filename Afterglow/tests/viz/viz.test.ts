// Node checks for the visualizer's pure parts: the synthetic frames stay inside every range the
// VizFrame contract documents and keep the kick on the beat; palettes are complete and distinct;
// scene ids are unique; every shader source starts with the GLSL ES 3.00 version line and
// declares a precision. The GPU checks live in a browser script, not here.

import { describe, expect, it } from 'vitest';
import { TRACK_ROLES } from '../../src/contracts';
import { PALETTES, SCENES, createFakeFrames, paletteForSong } from '../../src/viz';
import { ALL_SOURCES } from '../../src/viz/scenes';

describe('createFakeFrames', () => {
  it('keeps every field in its documented range over 60 seconds, playing and stopped', () => {
    const fake = createFakeFrames({ bpm: 112, seed: 3 });
    let prevBeat = -1;
    for (let i = 0; i <= 60 * 60; i++) {
      const t = i / 60;
      if (i === 40 * 60) fake.stop(t);
      if (i === 50 * 60) fake.play(t);
      const f = fake(t);
      expect(f.time).toBe(t);
      expect(f.bpm).toBe(112);
      expect(f.beat).toBeGreaterThanOrEqual(0);
      if (f.playing || i === 40 * 60) expect(f.beat).toBeGreaterThanOrEqual(prevBeat);
      else expect(f.beat).toBe(prevBeat);
      prevBeat = f.beat;
      for (const v of [f.beatPhase, f.barPhase, f.progress]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThan(1);
      }
      expect(Number.isInteger(f.section)).toBe(true);
      expect(f.section).toBeGreaterThanOrEqual(0);
      expect(f.section).toBeLessThan(f.sectionCount);
      for (const v of [f.kick, f.snare, f.hat, f.level, f.low]) {
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      expect(f.levels.length).toBe(f.roles.length);
      for (const v of f.levels) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      for (const r of f.roles) expect(TRACK_ROLES).toContain(r);
      expect(f.notes.length).toBeLessThanOrEqual(32);
      let prevAge = 0;
      for (const n of f.notes) {
        expect(TRACK_ROLES).toContain(n.role);
        expect(n.pitch).toBeGreaterThanOrEqual(0);
        expect(n.pitch).toBeLessThanOrEqual(127);
        expect(n.velocity).toBeGreaterThan(0);
        expect(n.velocity).toBeLessThanOrEqual(1);
        expect(n.age).toBeGreaterThanOrEqual(prevAge);
        prevAge = n.age;
      }
      expect(f.spectrum.length).toBe(64);
      expect(f.wave.length).toBe(512);
      expect(Math.min(...f.spectrum)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...f.spectrum)).toBeLessThanOrEqual(1);
      expect(Math.min(...f.wave)).toBeGreaterThanOrEqual(-1);
      expect(Math.max(...f.wave)).toBeLessThanOrEqual(1);
      for (const v of [f.chordRoot, f.keyRoot]) {
        expect(Number.isInteger(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThan(12);
      }
      expect(Number.isInteger(f.palette)).toBe(true);
    }
  });

  it('puts a kick impulse on every beat of the sections that have a kick, and decays it between', () => {
    const bpm = 120;
    const fake = createFakeFrames({ bpm });
    const spb = 60 / bpm;
    let onBeat = 0;
    for (let b = 0; b < 64; b++) {
      const bar = Math.floor(b / 4) % 16;
      const breakdown = Math.floor(bar / 4) === 3 && bar % 4 < 2;
      const at = fake(b * spb + 0.004);
      if (!breakdown) {
        expect(at.kick).toBeGreaterThan(0.9);
        onBeat++;
      }
      const between = fake(b * spb + spb * 0.5);
      expect(between.kick).toBeLessThan(0.05);
    }
    expect(onBeat).toBe(56);
  });

  it('rings out and holds the beat when stopped', () => {
    const fake = createFakeFrames({ bpm: 112 });
    fake(10);
    fake.stop(10);
    const a = fake(10.01);
    const beat = a.beat;
    const level = a.level;
    const b = fake(12);
    expect(b.playing).toBe(false);
    expect(b.beat).toBe(beat);
    expect(b.level).toBeLessThan(level);
    expect(b.kick).toBeLessThan(0.01);
  });

  it('is deterministic for a seed', () => {
    const a = createFakeFrames({ seed: 7 });
    const b = createFakeFrames({ seed: 7 });
    const fa = a(23.4);
    const sa = Array.from(fa.spectrum);
    const fb = b(23.4);
    expect(Array.from(fb.spectrum)).toEqual(sa);
    expect(fb.chordRoot).toBe(fa.chordRoot);
  });
});

describe('palettes', () => {
  const fields = ['background', 'horizon', 'primary', 'secondary', 'accent', 'glow'] as const;

  it('has six or more complete palettes in 0..1 with unique ids and labels', () => {
    expect(PALETTES.length).toBeGreaterThanOrEqual(6);
    expect(new Set(PALETTES.map((p) => p.id)).size).toBe(PALETTES.length);
    expect(new Set(PALETTES.map((p) => p.label)).size).toBe(PALETTES.length);
    for (const p of PALETTES) {
      expect(p.label.length).toBeGreaterThan(0);
      for (const f of fields) {
        expect(p[f].length).toBe(3);
        for (const c of p[f]) {
          expect(Number.isFinite(c)).toBe(true);
          expect(c).toBeGreaterThanOrEqual(0);
          expect(c).toBeLessThanOrEqual(1);
        }
      }
      // The background is dark: scenes draw bright things on it.
      expect(Math.max(...p.background)).toBeLessThan(0.15);
    }
  });

  it('are pairwise distinct', () => {
    for (let i = 0; i < PALETTES.length; i++) {
      for (let j = i + 1; j < PALETTES.length; j++) {
        let d = 0;
        for (const f of fields) for (let c = 0; c < 3; c++) d += Math.abs(PALETTES[i]![f][c]! - PALETTES[j]![f][c]!);
        expect(d, `${PALETTES[i]!.id} vs ${PALETTES[j]!.id}`).toBeGreaterThan(1);
      }
    }
  });

  it('wraps any index to a palette', () => {
    expect(paletteForSong(0)).toBe(PALETTES[0]);
    expect(paletteForSong(PALETTES.length)).toBe(PALETTES[0]);
    expect(paletteForSong(-1)).toBe(PALETTES[PALETTES.length - 1]);
    expect(paletteForSong(2.7)).toBe(PALETTES[2]);
    expect(paletteForSong(Number.NaN)).toBe(PALETTES[0]);
    expect(paletteForSong(Number.POSITIVE_INFINITY)).toBe(PALETTES[0]);
  });
});

describe('scenes', () => {
  it('have unique ids and labels and make scenes with matching ids', () => {
    expect(SCENES.length).toBeGreaterThanOrEqual(3);
    expect(new Set(SCENES.map((s) => s.id)).size).toBe(SCENES.length);
    expect(new Set(SCENES.map((s) => s.label)).size).toBe(SCENES.length);
    for (const s of SCENES) {
      const scene = s.create();
      expect(scene.id).toBe(s.id);
      expect(scene.label).toBe(s.label);
      expect(s.sources.length).toBeGreaterThan(0);
    }
  });

  it('every shader source starts with #version 300 es and declares precision', () => {
    expect(ALL_SOURCES.length).toBeGreaterThan(8);
    for (const src of ALL_SOURCES) {
      expect(src.startsWith('#version 300 es\n')).toBe(true);
      expect(src).toMatch(/precision (highp|mediump) float;/);
    }
  });
});
