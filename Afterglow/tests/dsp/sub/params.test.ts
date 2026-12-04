// The parameter table (plan T02, Checks: every SUB_PARAMS id is unique, has label, group, hint,
// def within min..max, enum options match max).
// Before changing anything here, know that presets are written against this table: the panel
// order and the mix. ban are part of the contract with T12 and the engine.

import { describe, expect, it } from 'vitest';
import { MIX_PARAMS } from '../../../src/contracts';
import { SUB_DEF, SUB_PARAMS } from '../../../src/dsp/sub';

describe('SUB_PARAMS', () => {
  it('is the table the def publishes, with about 45 entries', () => {
    expect(SUB_DEF.kind).toBe('sub');
    expect(SUB_DEF.params).toBe(SUB_PARAMS);
    expect(SUB_PARAMS.length).toBeGreaterThanOrEqual(40);
    expect(SUB_PARAMS.length).toBeLessThanOrEqual(55);
  });

  it('has unique ids, none in the mixer strip namespace', () => {
    const ids = SUB_PARAMS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id.startsWith('mix.')).toBe(false);
      expect(MIX_PARAMS.some((m) => m.id === id)).toBe(false);
    }
  });

  it('gives every spec a short label, a group, a hint and a default in range', () => {
    for (const p of SUB_PARAMS) {
      expect(p.label.length, p.id).toBeGreaterThan(0);
      expect(p.label.length, p.id).toBeLessThanOrEqual(12);
      expect(p.group.length, p.id).toBeGreaterThan(0);
      expect(p.hint && p.hint.length > 10, p.id).toBe(true);
      expect(p.min, p.id).toBeLessThan(p.max);
      expect(p.def, p.id).toBeGreaterThanOrEqual(p.min);
      expect(p.def, p.id).toBeLessThanOrEqual(p.max);
      if (p.curve === 'exp') expect(p.min, p.id).toBeGreaterThan(0);
      if (p.curve === 'enum') {
        expect(p.options, p.id).toBeDefined();
        expect(p.options!.length - 1, p.id).toBe(p.max);
        expect(p.min, p.id).toBe(0);
      }
      if (p.curve === 'bool') expect([p.min, p.max], p.id).toEqual([0, 1]);
      if (p.curve === 'int' || p.curve === 'enum' || p.curve === 'bool') expect(Number.isInteger(p.def), p.id).toBe(true);
    }
  });

  it('lists its groups in panel order', () => {
    const groups: string[] = [];
    for (const p of SUB_PARAMS) if (!groups.includes(p.group)) groups.push(p.group);
    expect(groups).toEqual(['Oscillator 1', 'Oscillator 2', 'Mixer', 'Filter', 'Filter envelope', 'Amp envelope', 'LFO', 'Voice']);
  });

  it('makes envelope times exponential from 1 ms to 10 s', () => {
    for (const id of ['fenv.a', 'fenv.d', 'fenv.r', 'aenv.a', 'aenv.d', 'aenv.r']) {
      const p = SUB_PARAMS.find((q) => q.id === id)!;
      expect([p.curve, p.min, p.max, p.unit]).toEqual(['exp', 0.001, 10, 's']);
    }
    const cutoff = SUB_PARAMS.find((q) => q.id === 'filter.cutoff')!;
    expect([cutoff.curve, cutoff.min, cutoff.max]).toEqual(['exp', 30, 18000]);
  });

  it('ignores unknown ids', () => {
    const s = SUB_DEF.create(48000, 1);
    expect(() => s.setParam('no.such', 1)).not.toThrow();
    expect(() => s.setParam('mix.gain', 1)).not.toThrow();
  });
});
