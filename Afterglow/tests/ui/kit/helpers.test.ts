// Tests for the kit's other pure helpers: knob geometry, the meter scale and peak hold, how a
// ParamSpec table becomes panels, role styles and labels, the stepper's snapping, and that the
// theme defines every token the helpers refer to.
//
// Before changing it: the theme test reads theme.css as text, so a token renamed there must be
// renamed in roles.ts too, or this fails (which is the point).

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type ParamSpec, TRACK_ROLES } from '../../../src/contracts';
import { arcPath, knobAngle, polar } from '../../../src/ui/kit/arc';
import { METER_MAX_DB, METER_MIN_DB, PEAK_HOLD_MS, dbNorm, meterNorm, newPeak, peakStep } from '../../../src/ui/kit/meterMath';
import { controlFor, controlName, groupParams } from '../../../src/ui/kit/paramLayout';
import { ROLE_LABELS, STATUS_TONES, isRole, roleStyle, toneStyle, toneToken } from '../../../src/ui/kit/roles';
import { snapStep } from '../../../src/ui/kit/Stepper';
import { ICONS, ICON_NAMES } from '../../../src/ui/kit/icons';

const spec = (id: string, group: string, extra: Partial<ParamSpec> = {}): ParamSpec => ({ id, label: id, group, min: 0, max: 1, def: 0, curve: 'lin', ...extra });

describe('knob geometry', () => {
  it('spans 270 degrees centred on top', () => {
    expect(knobAngle(0)).toBe(-135);
    expect(knobAngle(0.5)).toBe(0);
    expect(knobAngle(1)).toBe(135);
    expect(knobAngle(2)).toBe(135);
  });
  it('puts angle 0 straight up and 90 to the right', () => {
    const up = polar(24, 24, 10, 0);
    expect(up.x).toBeCloseTo(24, 9);
    expect(up.y).toBeCloseTo(14, 9);
    const right = polar(24, 24, 10, 90);
    expect(right.x).toBeCloseTo(34, 9);
    expect(right.y).toBeCloseTo(24, 9);
  });
  it('draws nothing for an empty arc and a large arc past 180 degrees', () => {
    expect(arcPath(24, 24, 19, 0, 0)).toBe('');
    expect(arcPath(24, 24, 19, -135, 135)).toMatch(/A19 19 0 1 1 /);
    expect(arcPath(24, 24, 19, 0, 90)).toMatch(/A19 19 0 0 1 /);
    expect(arcPath(24, 24, 19, 90, 0)).toBe(arcPath(24, 24, 19, 0, 90));
  });
});

describe('meter', () => {
  it('maps the dB scale to 0..1', () => {
    expect(meterNorm(0)).toBe(0);
    expect(meterNorm(-1)).toBe(0);
    expect(meterNorm(Number.NaN)).toBe(0);
    expect(meterNorm(1)).toBeCloseTo(dbNorm(0), 12);
    expect(meterNorm(10 ** (METER_MIN_DB / 20))).toBeCloseTo(0, 12);
    expect(meterNorm(10 ** (METER_MAX_DB / 20))).toBeCloseTo(1, 12);
    expect(meterNorm(100)).toBe(1);
  });
  it('holds a peak, then lets it fall', () => {
    const s = newPeak();
    peakStep(s, 0.8, 1000);
    peakStep(s, 0.2, 1000 + PEAK_HOLD_MS / 2);
    expect(s.peak).toBe(0.8);
    peakStep(s, 0.2, 1000 + PEAK_HOLD_MS + 100);
    expect(s.peak).toBeLessThan(0.8);
    expect(s.peak).toBeGreaterThanOrEqual(0.2);
    for (let t = 2000; t < 6000; t += 20) peakStep(s, 0.2, t);
    expect(s.peak).toBeCloseTo(0.2, 12);
  });
  it('jumps to a new higher peak at once', () => {
    const s = newPeak();
    peakStep(s, 0.3, 10);
    peakStep(s, 0.9, 20);
    expect(s.peak).toBe(0.9);
  });
});

describe('param layout', () => {
  it('chooses a control per curve', () => {
    expect(controlFor(spec('a', 'G'))).toBe('knob');
    expect(controlFor(spec('a', 'G', { curve: 'int', max: 8 }))).toBe('knob');
    expect(controlFor(spec('a', 'G', { curve: 'bool' }))).toBe('toggle');
    expect(controlFor(spec('a', 'G', { curve: 'enum', max: 3, options: ['Saw', 'Pulse', 'Tri', 'Sine'] }))).toBe('segmented');
    expect(controlFor(spec('a', 'G', { curve: 'enum', max: 4, options: ['A', 'B', 'C', 'D', 'E'] }))).toBe('select');
    expect(controlFor(spec('a', 'G', { curve: 'enum', max: 2, options: ['Low pass 24', 'Band pass', 'High pass'] }))).toBe('select');
  });
  it('groups in order of first appearance and keeps spec order', () => {
    const g = groupParams([spec('a', 'Osc'), spec('b', 'Filter'), spec('c', 'Osc'), spec('d', 'Amp'), spec('e', 'Filter')]);
    expect(g.map((x) => x.group)).toEqual(['Osc', 'Filter', 'Amp']);
    expect(g[0]!.specs.map((s) => s.id)).toEqual(['a', 'c']);
    expect(g[1]!.specs.map((s) => s.id)).toEqual(['b', 'e']);
  });
  it('names controls in sentence case and keeps abbreviations', () => {
    expect(controlName('Filter', 'Cutoff')).toBe('Filter cutoff');
    expect(controlName('Mod', 'LFO rate')).toBe('Mod LFO rate');
    expect(controlName('', 'Cutoff')).toBe('Cutoff');
  });
});

describe('roles', () => {
  it('labels every role in sentence case', () => {
    for (const r of TRACK_ROLES) {
      const l = ROLE_LABELS[r];
      expect(l.length).toBeGreaterThan(0);
      expect(l[0]).toBe(l[0]!.toUpperCase());
    }
  });
  it('builds hue variables for roles and status tones', () => {
    expect(roleStyle('bass')).toEqual({ '--hue': 'var(--role-bass)', '--hue-dim': 'var(--role-bass-dim)', '--hue-glow': 'var(--role-bass-glow)' });
    expect(roleStyle('warn')['--hue']).toBe('var(--warn)');
    expect(toneStyle(undefined)).toEqual({});
    expect(isRole('drums')).toBe(true);
    expect(isRole('warn')).toBe(false);
  });
  it('refers only to tokens the theme defines', () => {
    const css = readFileSync(new URL('../../../src/ui/kit/theme.css', import.meta.url), 'utf8');
    for (const t of [...TRACK_ROLES, ...STATUS_TONES]) {
      const base = toneToken(t);
      for (const suffix of ['', '-dim', '-glow']) {
        expect(css, `--${base}${suffix}`).toMatch(new RegExp(`--${base}${suffix}:\\s*(#|rgba)`));
      }
    }
    for (const r of TRACK_ROLES) expect(css).toContain(`[data-role="${r}"]`);
  });
});

describe('stepper snapping', () => {
  it('clamps and rounds to the step', () => {
    expect(snapStep(121.4, 40, 220, 1)).toBe(121);
    expect(snapStep(500, 40, 220, 1)).toBe(220);
    expect(snapStep(-3, 40, 220, 1)).toBe(40);
    expect(snapStep(0.537, 0, 1, 0.05)).toBe(0.55);
    expect(snapStep(Number.NaN, 40, 220, 1)).toBe(40);
  });
});

describe('icons', () => {
  it('has every icon the plan lists', () => {
    const wanted = ['play', 'stop', 'loop', 'record', 'undo', 'redo', 'plus', 'minus', 'close', 'menu', 'more', 'share', 'download', 'link', 'video', 'song', 'grid', 'piano', 'sliders', 'mixer', 'wave', 'sparkle', 'dice', 'lock', 'unlock', 'mute', 'solo', 'trash', 'copy', 'chevronLeft', 'chevronRight', 'chevronUp', 'chevronDown', 'expand', 'help'];
    for (const w of wanted) expect(ICON_NAMES).toContain(w);
  });
  it('draws every path on the 24 grid', () => {
    for (const name of ICON_NAMES) {
      for (const part of ICONS[name]) {
        const nums = part.d.match(/-?\d*\.?\d+/g)?.map(Number) ?? [];
        expect(nums.length, name).toBeGreaterThan(0);
        for (const n of nums) expect(Math.abs(n), name).toBeLessThanOrEqual(24);
      }
    }
  });
});
