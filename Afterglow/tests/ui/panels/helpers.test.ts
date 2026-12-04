// Tests for the panels' pure helpers (plan T16): table splitting, the drawings' geometry, preset
// "changed" detection, the keyboard strip's notes in and out of key lock, and the FM diagram.

import { describe, expect, it } from 'vitest';
import { DRUM_LANES, ENGINE_FX_PARAMS, MIX_PARAMS, inScale, type ParamSpec } from '../../../src/contracts';
import { REGISTRY } from '../../../src/dsp/registry';
import { FM_ALGORITHMS } from '../../../src/dsp/fm';
import { groupParams } from '../../../src/ui/kit/paramLayout';
import {
  auditionPhrase,
  balancedColumns,
  changedIds,
  computerKeyNote,
  differsFromPreset,
  displayFor,
  envelopePoints,
  filterResponseDb,
  fmLayout,
  hitPoints,
  fullValues,
  kindChangeLosses,
  laneOf,
  laneSpecs,
  logFrequencies,
  mixPatch,
  mixValue,
  operatorNumbers,
  operatorSpecs,
  reductionNorm,
  scaleRun,
  stripKeys,
  waveSample,
} from '../../../src/ui/panels/helpers';
import { FX_PRESETS, findPreset, presetsFor } from '../../../src/ui/panels/presetSource';

const SUB = REGISTRY.instruments.sub.params;
const FM = REGISTRY.instruments.fm.params;
const DRUMS = REGISTRY.instruments.drums.params;

describe('balancedColumns', () => {
  it('never leaves one control alone on a row when rows can be balanced', () => {
    expect(balancedColumns(5, 4)).toBe(3);
    expect(balancedColumns(5, 5)).toBe(5);
    expect(balancedColumns(7, 5)).toBe(4);
    expect(balancedColumns(6, 5)).toBe(3);
    expect(balancedColumns(9, 5)).toBe(5);
    expect(balancedColumns(0, 5)).toBe(1);
    expect(balancedColumns(3, 0)).toBe(1);
  });
  it('fills rows so the last row is at most one short of the others', () => {
    for (let n = 1; n <= 24; n++) {
      for (let max = 1; max <= 8; max++) {
        const c = balancedColumns(n, max);
        expect(c).toBeLessThanOrEqual(Math.max(1, max));
        const rows = Math.ceil(n / c);
        const last = n - (rows - 1) * c;
        expect(c - last).toBeLessThan(rows);
      }
    }
  });
});

describe('splitting the real tables', () => {
  it('groups the subtractive synth in table order', () => {
    const groups = groupParams(SUB).map((g) => g.group);
    expect(groups).toEqual(['Oscillator 1', 'Oscillator 2', 'Mixer', 'Filter', 'Filter envelope', 'Amp envelope', 'LFO', 'Voice']);
    expect(groupParams(SUB).reduce((n, g) => n + g.specs.length, 0)).toBe(SUB.length);
  });
  it('splits the drum machine by lane and leaves room and kit over', () => {
    let total = 0;
    DRUM_LANES.forEach((lane, i) => {
      const specs = laneSpecs(DRUMS, i);
      expect(specs.length).toBeGreaterThan(0);
      expect(specs.every((s) => s.id.startsWith(`${lane}.`))).toBe(true);
      total += specs.length;
    });
    const rest = DRUMS.filter((s) => laneOf(s.id) < 0);
    expect(groupParams(rest).map((g) => g.group)).toEqual(['Room', 'Kit']);
    expect(total + rest.length).toBe(DRUMS.length);
  });
  it('splits the FM synth by operator', () => {
    expect(operatorNumbers(FM)).toEqual([1, 2, 3, 4]);
    const ops = [1, 2, 3, 4].map((op) => operatorSpecs(FM, op));
    for (const specs of ops) expect(specs.length).toBe(10);
    const rest = FM.filter((s) => !/^op\d\./.test(s.id));
    expect(rest.length + 40).toBe(FM.length);
  });
});

describe('displayFor', () => {
  const byGroup = (specs: readonly ParamSpec[], g: string) => specs.filter((s) => s.group === g);
  it('finds the envelopes, the filter and the oscillators of the subtractive synth', () => {
    expect(displayFor(byGroup(SUB, 'Amp envelope'))).toEqual({ kind: 'env', a: 'aenv.a', d: 'aenv.d', s: 'aenv.s', r: 'aenv.r' });
    expect(displayFor(byGroup(SUB, 'Filter envelope'))?.kind).toBe('env');
    expect(displayFor(byGroup(SUB, 'Filter'))).toEqual({ kind: 'filter', cutoff: 'filter.cutoff', res: 'filter.res', slope: 'filter.slope' });
    expect(displayFor(byGroup(SUB, 'Oscillator 1'))).toEqual({ kind: 'wave', shape: 'osc1.shape', pw: 'osc1.pw' });
    expect(displayFor(byGroup(SUB, 'LFO'))).toEqual({ kind: 'wave', shape: 'lfo.shape', pw: undefined });
    expect(displayFor(byGroup(SUB, 'Voice'))).toBeNull();
  });
  it('finds an FM operator envelope, the ring of a drum lane and the tail of the reverb', () => {
    expect(displayFor(operatorSpecs(FM, 2))).toEqual({ kind: 'env', a: 'op2.a', d: 'op2.d', s: 'op2.s', r: 'op2.r' });
    expect(displayFor(laneSpecs(DRUMS, 0))).toEqual({ kind: 'hit', decay: 'kick.decay' });
    expect(displayFor(REGISTRY.fx.params.filter((s) => s.group === 'Reverb'))).toEqual({ kind: 'hit', decay: 'reverb.decay' });
    expect(displayFor(REGISTRY.fx.params.filter((s) => s.group === 'Delay'))).toBeNull();
    expect(displayFor(DRUMS.filter((s) => s.group === 'Room'))).toBeNull();
  });
});

describe('envelopePoints', () => {
  it('rises from silence to the peak, holds the sustain and ends silent', () => {
    const pts = envelopePoints(0.01, 0.5, 0.6, 1);
    expect(pts[0]).toEqual([0, 0]);
    expect(pts[1]![1]).toBe(1);
    expect(pts[pts.length - 1]![0]).toBeCloseTo(1, 9);
    expect(pts[pts.length - 1]![1]).toBeCloseTo(0, 9);
    expect(pts.some(([, y]) => Math.abs(y - 0.6) < 1e-9)).toBe(true);
    for (let i = 1; i < pts.length; i++) expect(pts[i]![0]).toBeGreaterThanOrEqual(pts[i - 1]![0]);
    for (const [x, y] of pts) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(1);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(1);
    }
  });
  it('draws a longer attack wider', () => {
    expect(envelopePoints(2, 0.5, 0.5, 0.5)[1]![0]).toBeGreaterThan(envelopePoints(0.005, 0.5, 0.5, 0.5)[1]![0]);
  });
  it('clamps a sustain out of range', () => {
    const pts = envelopePoints(0.01, 0.1, 3, 0.1);
    expect(Math.max(...pts.map(([, y]) => y))).toBeLessThanOrEqual(1);
  });
});

describe('hitPoints', () => {
  it('falls from the peak to silence, further right for a longer decay', () => {
    const short = hitPoints(0.1, 2);
    const long = hitPoints(1.5, 2);
    expect(short[1]![1]).toBe(1);
    expect(short[short.length - 2]![1]).toBeCloseTo(0, 9);
    expect(short[short.length - 1]).toEqual([1, 0]);
    expect(long[long.length - 2]![0]).toBeGreaterThan(short[short.length - 2]![0]);
    for (const [x, y] of [...short, ...long]) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(1);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(1);
    }
  });
});

describe('filterResponseDb', () => {
  const freqs = logFrequencies(64);
  it('spans the audible range', () => {
    expect(freqs[0]).toBeCloseTo(20, 6);
    expect(freqs[63]).toBeCloseTo(20000, 6);
  });
  it('passes lows, cuts highs at 24 dB per octave', () => {
    expect(filterResponseDb(1000, 0, true, 20)).toBeCloseTo(0, 1);
    const oct = filterResponseDb(1000, 0, true, 8000) - filterResponseDb(1000, 0, true, 16000);
    expect(oct).toBeGreaterThan(22);
    expect(oct).toBeLessThan(26);
  });
  it('cuts at 12 dB per octave on the gentle slope', () => {
    const oct = filterResponseDb(1000, 0, false, 8000) - filterResponseDb(1000, 0, false, 16000);
    expect(oct).toBeGreaterThan(10);
    expect(oct).toBeLessThan(14);
  });
  it('peaks near the cutoff as resonance rises', () => {
    const peak = (res: number) => Math.max(...freqs.map((f) => filterResponseDb(1000, res, true, f) - filterResponseDb(1000, res, true, 20)));
    expect(peak(0.9)).toBeGreaterThan(peak(0.1) + 6);
  });
  it('is always finite', () => {
    for (const f of [0, 1, 1000, 1e6]) for (const r of [0, 0.5, 1]) {
      expect(Number.isFinite(filterResponseDb(1000, r, true, f))).toBe(true);
      expect(Number.isFinite(filterResponseDb(1000, r, false, f))).toBe(true);
    }
  });
});

describe('waveSample', () => {
  it('draws each waveform by its option name', () => {
    expect(waveSample('Saw', 0)).toBe(1);
    expect(waveSample('Saw', 0.5)).toBe(0);
    expect(waveSample('Pulse', 0.2, 0.25)).toBe(1);
    expect(waveSample('Pulse', 0.3, 0.25)).toBe(-1);
    expect(waveSample('Triangle', 0.25)).toBe(1);
    expect(waveSample('Triangle', 0.75)).toBe(-1);
    expect(waveSample('Sine', 0.25)).toBeCloseTo(1, 9);
    expect(waveSample('Square', 0.75)).toBe(-1);
    for (let i = 0; i < 20; i++) expect(Math.abs(waveSample('Random', i / 20))).toBeLessThanOrEqual(1);
  });
});

describe('fmLayout', () => {
  it('draws every algorithm with carriers on the bottom row and modulators above their targets', () => {
    for (const algo of FM_ALGORITHMS) {
      const layout = fmLayout(algo);
      expect(layout.nodes.map((n) => n.op)).toEqual([1, 2, 3, 4]);
      const at = new Map(layout.nodes.map((n) => [n.op, n]));
      for (const c of algo.carriers) expect(at.get(c)!.row).toBe(0);
      for (const [from, to] of algo.mods) expect(at.get(from)!.row).toBeGreaterThan(at.get(to)!.row);
      for (const n of layout.nodes) {
        expect(n.x).toBeGreaterThan(0);
        expect(n.x).toBeLessThan(1);
      }
      // No two operators on the same spot.
      const spots = new Set(layout.nodes.map((n) => `${n.row}:${n.x.toFixed(3)}`));
      expect(spots.size).toBe(4);
    }
  });
  it('stacks the four-stack algorithm in one column of four rows', () => {
    const layout = fmLayout(FM_ALGORITHMS[0]!);
    expect(layout.rows).toBe(4);
    expect(new Set(layout.nodes.map((n) => n.x.toFixed(3))).size).toBe(1);
  });
});

describe('preset changed detection', () => {
  it('treats a missing id as its default', () => {
    expect(differsFromPreset(SUB, {}, {})).toBe(false);
    expect(differsFromPreset(SUB, { 'filter.cutoff': 2400 }, {})).toBe(false);
    expect(differsFromPreset(SUB, { 'filter.cutoff': 2000 }, {})).toBe(true);
    expect(changedIds(SUB, { 'filter.cutoff': 2000, 'aenv.a': 0.004 }, { 'filter.cutoff': 2400 })).toEqual(['filter.cutoff']);
  });
  it('ignores a float difference far below the range', () => {
    expect(differsFromPreset(SUB, { 'filter.res': 0.2 + 1e-12 }, {})).toBe(false);
  });
  it('finds no change for every preset applied as it is', () => {
    for (const kind of ['drums', 'sub', 'fm'] as const) {
      for (const p of presetsFor(kind)) expect(differsFromPreset(REGISTRY.instruments[kind].params, { ...p.params }, p.params)).toBe(false);
    }
  });
  it('fills a rack preset out to the whole table', () => {
    const specs = [...REGISTRY.fx.params, ...ENGINE_FX_PARAMS];
    for (const p of FX_PRESETS) {
      const all = fullValues(specs, p.fx);
      expect(Object.keys(all).length).toBe(specs.length);
      expect(differsFromPreset(specs, all, p.fx)).toBe(false);
    }
  });
  it('asks before an instrument change only when values or notes would be lost', () => {
    const clip = (n: number) => ({ id: 'c', name: 'P', bars: 1, notes: Array.from({ length: n }, (_, i) => ({ t: i * 6, d: 6, p: 60, v: 100 })) });
    expect(kindChangeLosses({ kind: 'sub', params: {}, clips: [clip(0)] }, 'fm')).toEqual([]);
    expect(kindChangeLosses({ kind: 'sub', params: { 'filter.cutoff': 300 }, clips: [clip(0)] }, 'fm')).toEqual(['sound']);
    expect(kindChangeLosses({ kind: 'sub', params: {}, clips: [clip(3)] }, 'fm')).toEqual([]);
    expect(kindChangeLosses({ kind: 'sub', params: {}, clips: [clip(3)] }, 'drums')).toEqual(['notes']);
    expect(kindChangeLosses({ kind: 'drums', params: { 'kick.tune': 60 }, clips: [clip(1)] }, 'fm')).toEqual(['sound', 'notes']);
    expect(kindChangeLosses({ kind: 'fm', params: { algo: 2 }, clips: [] }, 'fm')).toEqual([]);
  });
});

describe('preset source', () => {
  it('lists presets of a kind with the role first, using only ids of the real tables', () => {
    for (const kind of ['drums', 'sub', 'fm'] as const) {
      const ids = new Set(REGISTRY.instruments[kind].params.map((s) => s.id));
      const list = presetsFor(kind);
      expect(list.length).toBeGreaterThan(0);
      for (const p of list) {
        expect(p.kind).toBe(kind);
        for (const id of Object.keys(p.params)) expect(ids.has(id)).toBe(true);
        expect(findPreset(p.id)).toBe(p);
      }
    }
    const pads = presetsFor('sub', 'pad');
    expect(pads[0]!.roles).toContain('pad');
  });
});

describe('mixer strip values', () => {
  const mix = { gain: -6, pan: 0.25, mute: true, solo: false, lowCut: 80, chorus: 0, delay: 0.2, reverb: 0.1, duck: 0.3 };
  it('reads every mix parameter, mute and solo as 0 or 1', () => {
    for (const spec of MIX_PARAMS) expect(Number.isFinite(mixValue(mix, spec.id))).toBe(true);
    expect(mixValue(mix, 'mix.mute')).toBe(1);
    expect(mixValue(mix, 'mix.solo')).toBe(0);
    expect(mixValue(mix, 'mix.pan')).toBe(0.25);
  });
  it('writes the matching field', () => {
    expect(mixPatch('mix.mute', 1)).toEqual({ mute: true });
    expect(mixPatch('mix.gain', -3)).toEqual({ gain: -3 });
  });
  it('turns gain reduction into a bar', () => {
    expect(reductionNorm(0)).toBe(0);
    expect(reductionNorm(-6)).toBeCloseTo(0.5, 9);
    expect(reductionNorm(-40)).toBe(1);
    expect(reductionNorm(Number.NaN)).toBe(0);
  });
});

describe('keyboard strip', () => {
  const aMinor = { root: 9, scale: 'minor' as const };
  it('maps the computer keys to semitones without key lock', () => {
    expect(computerKeyNote('a', 60, false, aMinor)).toBe(60);
    expect(computerKeyNote('W', 60, false, aMinor)).toBe(61);
    expect(computerKeyNote('k', 60, false, aMinor)).toBe(72);
    expect(computerKeyNote('z', 60, false, aMinor)).toBeNull();
  });
  it('plays only notes of the key with key lock, from its root', () => {
    expect(computerKeyNote('a', 60, true, aMinor)).toBe(57);
    expect(computerKeyNote('s', 60, true, aMinor)).toBe(59);
    expect(computerKeyNote('k', 60, true, aMinor)).toBe(69);
    expect(computerKeyNote('w', 60, true, aMinor)).toBeNull();
    for (const k of 'asdfghjk') expect(inScale(computerKeyNote(k, 48, true, { root: 2, scale: 'dorian' })!, 2, 'dorian')).toBe(true);
  });
  it('draws a piano span or a run of the key', () => {
    const piano = stripKeys(60, false, aMinor, 17, 0);
    expect(piano.length).toBe(18);
    expect(piano.filter((k) => !k.black).length).toBe(11);
    expect(piano.find((k) => k.pitch === 69)!.root).toBe(true);
    const locked = stripKeys(60, true, aMinor, 0, 11);
    expect(locked.length).toBe(11);
    expect(locked.every((k) => inScale(k.pitch, 9, 'minor') && !k.black)).toBe(true);
    expect(locked[0]!.root).toBe(true);
    expect(scaleRun(60, { root: 0, scale: 'majorPentatonic' }, 6)).toEqual([60, 62, 64, 67, 69, 72]);
  });
});

describe('auditionPhrase', () => {
  it('plays a groove on drum lanes and notes of the key on synths', () => {
    const drums = auditionPhrase('drums', 'drums', { root: 0, scale: 'minor' });
    expect(drums.every((n) => n.pitch >= 0 && n.pitch < DRUM_LANES.length)).toBe(true);
    const pad = auditionPhrase('sub', 'pad', { root: 2, scale: 'minor' });
    expect(pad.length).toBe(4);
    expect(pad.every((n) => inScale(n.pitch, 2, 'minor'))).toBe(true);
    const bass = auditionPhrase('sub', 'bass', { root: 4, scale: 'major' });
    expect(bass[0]!.pitch).toBeLessThan(48);
    expect(bass.every((n) => inScale(n.pitch, 4, 'major'))).toBe(true);
  });
});
