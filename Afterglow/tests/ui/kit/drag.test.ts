// Tests for the knob and fader maths in src/ui/kit/drag.ts: range ends, fine mode, stepped
// specs, keys, the wheel, default reset and the slider attributes from formatParam.
//
// Before changing it: these pin the feel of every knob in the studio (200 px for a full turn,
// a tenth of that in fine mode); change the constants in drag.ts and these together.

import { describe, expect, it } from 'vitest';
import { type ParamSpec, MIX_PARAMS, formatParam, toNorm } from '../../../src/contracts';
import {
  FINE_FACTOR,
  KNOB_DRAG_PIXELS,
  WHEEL_STEP_PIXELS,
  dragNorm,
  dragPixels,
  dragValue,
  isBipolar,
  isStepped,
  keyValue,
  originNorm,
  shownValue,
  sliderAria,
  stepValue,
  wheelPixels,
  wheelValue,
} from '../../../src/ui/kit/drag';

const lin: ParamSpec = { id: 'x.lin', label: 'Amount', group: 'X', min: 0, max: 1, def: 0.25, curve: 'lin' };
const cutoff: ParamSpec = { id: 'f.cutoff', label: 'Cutoff', group: 'Filter', min: 20, max: 20000, def: 2000, curve: 'exp', unit: 'Hz' };
const semis: ParamSpec = { id: 'o.semi', label: 'Semi', group: 'Osc', min: -24, max: 24, def: 0, curve: 'int', unit: 'st' };
const wave: ParamSpec = { id: 'o.wave', label: 'Wave', group: 'Osc', min: 0, max: 3, def: 0, curve: 'enum', options: ['Saw', 'Square', 'Triangle', 'Sine'] };
const sync: ParamSpec = { id: 'o.sync', label: 'Sync', group: 'Osc', min: 0, max: 1, def: 0, curve: 'bool' };
const pan = MIX_PARAMS.find((p) => p.id === 'mix.pan')!;
const gain = MIX_PARAMS.find((p) => p.id === 'mix.gain')!;

describe('dragNorm', () => {
  it('moves the full range over the drag distance', () => {
    expect(dragNorm(0, KNOB_DRAG_PIXELS, KNOB_DRAG_PIXELS, false)).toBe(1);
    expect(dragNorm(0.5, KNOB_DRAG_PIXELS / 4, KNOB_DRAG_PIXELS, false)).toBeCloseTo(0.75, 12);
  });
  it('clamps at both ends', () => {
    expect(dragNorm(0.9, 1000, 200, false)).toBe(1);
    expect(dragNorm(0.1, -1000, 200, false)).toBe(0);
  });
  it('fine mode moves a tenth as far', () => {
    const coarse = dragNorm(0.5, 40, 200, false) - 0.5;
    const fine = dragNorm(0.5, 40, 200, true) - 0.5;
    expect(fine).toBeCloseTo(coarse * FINE_FACTOR, 12);
  });
  it('survives a zero-length track', () => {
    expect(Number.isFinite(dragNorm(0.5, 10, 0, false))).toBe(true);
  });
});

describe('dragValue', () => {
  it('turns an exp parameter evenly in octaves', () => {
    const start = toNorm(cutoff, 200);
    const up = dragValue(cutoff, start, KNOB_DRAG_PIXELS * (Math.log(2) / Math.log(1000)), KNOB_DRAG_PIXELS, false);
    expect(up).toBeCloseTo(400, 6);
  });
  it('rounds stepped curves', () => {
    const v = dragValue(semis, toNorm(semis, 0), 37, dragPixels(semis), false);
    expect(Number.isInteger(v)).toBe(true);
    const w = dragValue(wave, 0, 1000, dragPixels(wave), false);
    expect(w).toBe(3);
  });
  it('reaches both ends of the range', () => {
    expect(dragValue(gain, 0.5, 10_000, KNOB_DRAG_PIXELS, false)).toBe(gain.max);
    expect(dragValue(gain, 0.5, -10_000, KNOB_DRAG_PIXELS, false)).toBe(gain.min);
  });
});

describe('dragPixels', () => {
  it('gives continuous specs the standard throw', () => {
    expect(dragPixels(lin)).toBe(KNOB_DRAG_PIXELS);
    expect(dragPixels(cutoff)).toBe(KNOB_DRAG_PIXELS);
  });
  it('gives stepped specs a bounded throw per step', () => {
    expect(dragPixels(sync)).toBe(96);
    expect(dragPixels(wave)).toBe(96);
    expect(dragPixels(semis)).toBe(240);
  });
});

describe('keys', () => {
  it('arrows step one percent, Shift a tenth of that', () => {
    expect(keyValue(lin, 0.5, 'ArrowUp', false)).toBeCloseTo(0.51, 12);
    expect(keyValue(lin, 0.5, 'ArrowLeft', false)).toBeCloseTo(0.49, 12);
    expect(keyValue(lin, 0.5, 'ArrowRight', true)).toBeCloseTo(0.501, 12);
  });
  it('Page keys take ten percent', () => {
    expect(keyValue(lin, 0.5, 'PageUp', false)).toBeCloseTo(0.6, 12);
    expect(keyValue(lin, 0.5, 'PageDown', false)).toBeCloseTo(0.4, 12);
  });
  it('Home and End go to the ends, Delete and Backspace to the default', () => {
    expect(keyValue(gain, -6, 'Home', false)).toBe(-60);
    expect(keyValue(gain, -6, 'End', false)).toBe(6);
    expect(keyValue(lin, 0.9, 'Delete', false)).toBe(0.25);
    expect(keyValue(lin, 0.9, 'Backspace', false)).toBe(0.25);
  });
  it('ignores other keys', () => {
    expect(keyValue(lin, 0.5, 'a', false)).toBeNull();
    expect(keyValue(lin, 0.5, 'Tab', false)).toBeNull();
  });
  it('steps stepped specs by whole steps and clamps', () => {
    expect(keyValue(wave, 1, 'ArrowUp', false)).toBe(2);
    expect(keyValue(wave, 3, 'ArrowUp', false)).toBe(3);
    expect(keyValue(sync, 0, 'ArrowUp', false)).toBe(1);
    expect(keyValue(semis, 0, 'PageUp', false)).toBe(5);
    expect(keyValue(semis, 22, 'PageUp', false)).toBe(24);
  });
  it('keeps exp steps even in the normalised domain', () => {
    const a = toNorm(cutoff, stepValue(cutoff, 100, 1, false, false)) - toNorm(cutoff, 100);
    const b = toNorm(cutoff, stepValue(cutoff, 5000, 1, false, false)) - toNorm(cutoff, 5000);
    expect(a).toBeCloseTo(0.01, 9);
    expect(b).toBeCloseTo(0.01, 9);
  });
});

describe('wheel', () => {
  it('normalises delta modes to pixels', () => {
    expect(wheelPixels(100, 0)).toBe(100);
    expect(wheelPixels(3, 1)).toBe(48);
    expect(wheelPixels(1, 2)).toBe(400);
  });
  it('turns down for a positive delta and up for a negative one', () => {
    expect(wheelValue(lin, 0.5, 100, false).value).toBeLessThan(0.5);
    expect(wheelValue(lin, 0.5, -100, false).value).toBeGreaterThan(0.5);
    expect(wheelValue(lin, 0.5, -100, true).value - 0.5).toBeCloseTo((wheelValue(lin, 0.5, -100, false).value - 0.5) * FINE_FACTOR, 12);
  });
  it('adds small deltas up to whole steps on stepped specs', () => {
    let v = 1;
    let rest = 0;
    for (let i = 0; i < 4; i++) {
      const r = wheelValue(wave, v, -WHEEL_STEP_PIXELS / 4, false, rest);
      v = r.value;
      rest = r.rest;
    }
    expect(v).toBe(2);
    expect(rest).toBeCloseTo(0, 12);
  });
  it('drops the remainder on a change of direction', () => {
    const r = wheelValue(wave, 1, -30, false, 0);
    expect(r.value).toBe(1);
    const back = wheelValue(wave, 1, 30, false, r.rest);
    expect(back.rest).toBe(30);
    expect(back.value).toBe(1);
  });
});

describe('shape', () => {
  it('knows stepped and bipolar ranges', () => {
    expect(isStepped(wave)).toBe(true);
    expect(isStepped(cutoff)).toBe(false);
    expect(isBipolar(pan)).toBe(true);
    expect(isBipolar(gain)).toBe(false);
    expect(isBipolar({ ...lin, min: -1, max: 1 })).toBe(true);
    expect(isBipolar(lin)).toBe(false);
    expect(isBipolar(semis)).toBe(false);
  });
  it('starts the sweep of a bipolar range at zero', () => {
    expect(originNorm(pan)).toBe(0.5);
    expect(originNorm(lin)).toBe(0);
  });
});

describe('sliderAria', () => {
  it('reports the clamped value and the formatParam text', () => {
    const a = sliderAria(cutoff, 440);
    expect(a.role).toBe('slider');
    expect(a['aria-valuemin']).toBe(20);
    expect(a['aria-valuemax']).toBe(20000);
    expect(a['aria-valuenow']).toBe(440);
    expect(a['aria-valuetext']).toBe(formatParam(cutoff, 440));
    expect(a['aria-valuetext']).toBe('440 Hz');
  });
  it('names enum and bool values', () => {
    expect(sliderAria(wave, 2)['aria-valuetext']).toBe('Triangle');
    expect(sliderAria(sync, 1)['aria-valuetext']).toBe('On');
  });
  it('clamps out-of-range and non-finite values', () => {
    expect(sliderAria(gain, 99)['aria-valuenow']).toBe(6);
    expect(sliderAria(gain, Number.NaN)['aria-valuenow']).toBe(gain.def);
    expect(sliderAria(gain, -6)['aria-valuetext']).toBe('-6.00 dB');
  });
});

// Revision 2, item 4: aria-valuenow carried the raw value (52.123288042056075 was seen for a knob
// turned by keyboard). It is rounded to the digits formatParam shows; aria-valuetext is unchanged.
describe('aria-valuenow as shown', () => {
  const pct: ParamSpec = { id: 'x.pct', label: 'Amount', group: 'X', min: 0, max: 100, def: 50, curve: 'lin', unit: '%' };
  it('rounds the value a knob turned by keyboard reported', () => {
    const a = sliderAria(pct, 52.123288042056075);
    expect(a['aria-valuenow']).toBe(52.1);
    expect(a['aria-valuetext']).toBe(formatParam(pct, 52.123288042056075));
    expect(a['aria-valuetext']).toBe('52.1 %');
  });
  it('uses the digits formatParam shows at each size of value', () => {
    expect(shownValue(cutoff, 1743.0252528631593)).toBe(1743);
    expect(shownValue(cutoff, 39.90524184914287)).toBe(39.9);
    expect(shownValue(lin, 0.123456)).toBe(0.12);
    expect(shownValue(gain, -6.004)).toBe(-6);
    expect(shownValue(gain, -12.3456)).toBe(-12.3);
    expect(shownValue(semis, 3.4)).toBe(3);
    expect(shownValue(wave, 2)).toBe(2);
    expect(shownValue(sync, 1)).toBe(1);
  });
  it('agrees with aria-valuetext for every value along a range', () => {
    for (const spec of [lin, cutoff, gain, pan, semis]) {
      for (let i = 0; i <= 200; i++) {
        const v = spec.min + ((spec.max - spec.min) * i) / 200 + 0.0123456789;
        const a = sliderAria(spec, v);
        const shown = Number(a['aria-valuetext'].split(' ')[0]);
        if (a['aria-valuenow'] === spec.max || a['aria-valuenow'] === spec.min) continue;
        expect(a['aria-valuenow']).toBe(shown);
      }
    }
  });
  it('stays inside the range, and never reads minus zero', () => {
    const tiny: ParamSpec = { id: 'x.t', label: 'T', group: 'X', min: 0.001, max: 1, def: 0.5, curve: 'lin' };
    expect(shownValue(tiny, 0.001)).toBe(0.001);
    expect(Object.is(shownValue(pan, -0.001), 0)).toBe(true);
  });
});
