// Tests of the kit's numbers with units (plan T12): reading, writing, choosing a unit, stepping,
// and the Quantity control's reducer. The expected values here are arithmetic, not physics: each
// is what the rule in src/ui/kit/quantity-core.ts says, worked by hand.
import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/contracts/math';
import { AU_M, SIM_LENGTH_M, unit } from '../../../src/contracts/units';
import {
  type QuantityConfig,
  type QuantityState,
  NOT_A_NUMBER,
  NOT_A_NUMBER_ERROR,
  autoUnit,
  checkQuantityText,
  typingError,
  findUnit,
  formatNumber,
  formatQuantity,
  initQuantity,
  nudgeValue,
  parseQuantity,
  reduceQuantity,
  shownValue,
  singularLabel,
  unitsFor,
} from '../../../src/ui/kit/quantity-core';

describe('parseQuantity', () => {
  it('reads plain and scientific notation', () => {
    expect(parseQuantity('4.3e6')?.value).toBe(4.3e6);
    expect(parseQuantity('4.3E+6')?.value).toBe(4.3e6);
    expect(parseQuantity('-2.5e-3')?.value).toBe(-2.5e-3);
    expect(parseQuantity(' 0.25 ')?.value).toBe(0.25);
    expect(parseQuantity('.5')?.value).toBe(0.5);
    expect(parseQuantity('5.')?.value).toBe(5);
    expect(parseQuantity('+7')?.value).toBe(7);
    expect(parseQuantity('0')?.value).toBe(0);
    expect(Object.is(parseQuantity('-0')?.value, 0)).toBe(true);
  });

  it('reads what formatNumber writes for a read-out', () => {
    expect(parseQuantity('4.3 × 10⁶')?.value).toBe(4.3e6);
    expect(parseQuantity('−4.3 × 10⁻⁶')?.value).toBe(-4.3e-6);
    expect(parseQuantity('4.3 x 10^6')?.value).toBe(4.3e6);
    expect(parseQuantity('4.3*10^-6')?.value).toBe(4.3e-6);
    expect(parseQuantity('1 × 10¹²')?.value).toBe(1e12);
  });

  it('keeps the words after the number as a unit', () => {
    expect(parseQuantity('12 km')).toEqual({ value: 12, unit: 'km' });
    expect(parseQuantity('3 solar masses')).toEqual({ value: 3, unit: 'solar masses' });
    expect(parseQuantity('4.3e6km')).toEqual({ value: 4.3e6, unit: 'km' });
    expect(parseQuantity('5earth masses')).toEqual({ value: 5, unit: 'earth masses' });
    expect(parseQuantity('90°')).toEqual({ value: 90, unit: '°' });
    expect(parseQuantity('2')).toEqual({ value: 2, unit: null });
  });

  it('refuses thousands separators and decimal commas instead of guessing', () => {
    for (const text of ['1,000', '1,000,000', '1 000', '1.000.000', '1,5', "1'000", '1_000']) expect(parseQuantity(text), text).toBeNull();
  });

  it('refuses what is not a finite number', () => {
    for (const text of ['', '   ', 'abc', 'e6', '--5', '5-', '1e5.5', 'Infinity', 'NaN', '1e999', '.', '-', '4.3 × 10']) expect(parseQuantity(text), text).toBeNull();
  });
});

describe('formatNumber', () => {
  it('writes sensible digits from 1e-6 to 1e12', () => {
    const cases: readonly (readonly [number, string])[] = [
      [1e-6, '1e-6'],
      [0.000123456, '1.235e-4'],
      [0.001, '0.001'],
      [0.0123456, '0.01235'],
      [0.5, '0.5'],
      [1, '1'],
      [1.5, '1.5'],
      [123.456, '123.5'],
      [1000, '1000'],
      [12345.678, '12346'],
      [123456.7, '123457'],
      [999999.6, '1e6'],
      [1e6, '1e6'],
      [4.3e6, '4.3e6'],
      [149597870.7, '1.496e8'],
      [1e12, '1e12'],
      [1.23456e12, '1.235e12'],
    ];
    for (const [x, text] of cases) expect(formatNumber(x), String(x)).toBe(text);
  });

  it('writes negative numbers and zero', () => {
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(-0)).toBe('0');
    expect(formatNumber(-0.5)).toBe('-0.5');
    expect(formatNumber(-4.3e6)).toBe('-4.3e6');
    expect(formatNumber(-1.5e-9)).toBe('-1.5e-9');
  });

  it('never rounds whole-number digits away', () => {
    expect(formatNumber(123456.7, 2)).toBe('123457');
    expect(formatNumber(98765, 1)).toBe('98765');
  });

  it('honours the digits asked for', () => {
    expect(formatNumber(Math.PI, 1)).toBe('3');
    expect(formatNumber(Math.PI, 6)).toBe('3.14159');
    expect(formatNumber(1 / 3, 12)).toBe('0.333333333333');
    expect(formatNumber(2.5, 12)).toBe('2.5');
  });

  it('writes powers of ten for reading when asked', () => {
    expect(formatNumber(4.3e6, 4, { notation: 'times' })).toBe('4.3 × 10⁶');
    expect(formatNumber(-1e-6, 4, { notation: 'times' })).toBe('−1 × 10⁻⁶');
    expect(formatNumber(-2.5, 4, { notation: 'times' })).toBe('−2.5');
  });

  it('shows a dash for what is not a number, never "NaN"', () => {
    expect(formatNumber(Number.NaN)).toBe(NOT_A_NUMBER);
    expect(formatNumber(Number.POSITIVE_INFINITY)).toBe(NOT_A_NUMBER);
  });

  it('round-trips through parseQuantity to 12 digits, in both notations', () => {
    const rng = createRng(12);
    let worst = 0;
    for (let k = -6; k <= 12; k++) {
      for (let i = 0; i < 40; i++) {
        const x = (rng.next() < 0.5 ? -1 : 1) * (1 + 9 * rng.next()) * 10 ** k;
        for (const notation of ['e', 'times'] as const) {
          const back = parseQuantity(formatNumber(x, 12, { notation }));
          expect(back, String(x)).not.toBeNull();
          worst = Math.max(worst, Math.abs(back!.value - x) / Math.abs(x));
        }
      }
    }
    // Twelve significant figures leave at most half a unit in the twelfth: 5e-12 of the value.
    expect(worst).toBeLessThan(5.0001e-12);
  });

  it('round-trips exactly at 17 digits', () => {
    const rng = createRng(7);
    for (let i = 0; i < 200; i++) {
      const x = (rng.next() - 0.5) * 10 ** (rng.next() * 18 - 6);
      expect(parseQuantity(formatNumber(x, 17))!.value).toBe(x);
    }
  });
});

describe('formatQuantity', () => {
  it('writes a sim value in a unit with its label', () => {
    expect(formatQuantity(4.3e6, unit('msun'))).toBe('4.3 × 10⁶ solar masses');
    expect(formatQuantity(AU_M / SIM_LENGTH_M, unit('au'))).toBe('1 au');
    expect(formatQuantity(AU_M / SIM_LENGTH_M, unit('km'), 4, { notation: 'e' })).toBe('1.496e8 km');
    expect(formatQuantity(2.5, null)).toBe('2.5');
  });

  it('writes the unit in the singular after exactly one, as shown', () => {
    expect(formatQuantity(1, unit('msun'))).toBe('1 solar mass');
    expect(formatQuantity(-1, unit('msun'))).toBe('−1 solar mass');
    expect(formatQuantity(-1, unit('msun'), 4, { notation: 'e' })).toBe('-1 solar mass');
    expect(formatQuantity(unit('yr').sim, unit('yr'))).toBe('1 year');
    expect(formatQuantity(unit('d').sim, unit('d'))).toBe('1 day');
    expect(formatQuantity(unit('ly').sim, unit('ly'))).toBe('1 light year');
    expect(formatQuantity(unit('rsun').sim, unit('rsun'))).toBe('1 solar radius');
    expect(formatQuantity(unit('mjup').sim, unit('mjup'))).toBe('1 Jupiter mass');
    expect(formatQuantity(unit('mearth').sim, unit('mearth'))).toBe('1 Earth mass');
    const rg = unitsFor('length', { mass: 10, name: 'the hole' })[0]!;
    expect(formatQuantity(10, rg)).toBe('1 gravitational radius');
    expect(formatQuantity(20, rg)).toBe('2 gravitational radii');
    // It follows the number that is read: 1.00004 at four digits reads "1"; 1.5, 0 and 10 do not.
    expect(formatQuantity(1.00004, unit('msun'))).toBe('1 solar mass');
    expect(formatQuantity(1.00004, unit('msun'), 6)).toBe('1.00004 solar masses');
    expect(formatQuantity(1.5, unit('msun'))).toBe('1.5 solar masses');
    expect(formatQuantity(0, unit('msun'))).toBe('0 solar masses');
    expect(formatQuantity(10, unit('msun'))).toBe('10 solar masses');
    expect(formatQuantity(1e6, unit('msun'))).toBe('1 × 10⁶ solar masses');
    // Symbols have one form, and a unit may bring its own singular.
    expect(formatQuantity(unit('km').sim, unit('km'))).toBe('1 km');
    expect(singularLabel(unit('au'))).toBe('au');
    expect(formatQuantity(1, { id: 'orbits', label: 'orbits', sim: 1, singular: 'orbit' })).toBe('1 orbit');
    // Every word label of the contract that ends in a plural has a singular here.
    for (const u of [...unitsFor('length'), ...unitsFor('time'), ...unitsFor('mass'), ...unitsFor('speed')]) {
      if (/(masses|radii|years|days)$/.test(u.label)) expect(singularLabel(u), u.id).not.toBe(u.label);
    }
  });

  it('reads a singular unit name back', () => {
    expect(findUnit(unitsFor('mass'), 'solar mass')?.id).toBe('msun');
    expect(findUnit(unitsFor('time'), 'Year')?.id).toBe('yr');
    expect(findUnit(unitsFor('length', { mass: 10, name: 'x' }), 'gravitational radius')?.id).toBe('rg');
    const parsed = parseQuantity(formatQuantity(1, unit('msun')))!;
    expect(findUnit(unitsFor('mass'), parsed.unit!)?.id).toBe('msun');
  });

  it('sets the degree sign against the number', () => {
    const deg = unitsFor('angle').find((u) => u.id === 'deg')!;
    expect(formatQuantity(Math.PI / 2, deg)).toBe('90°');
  });

  it('what it writes can be read back with its unit', () => {
    const text = formatQuantity(4.3e6, unit('msun'));
    const parsed = parseQuantity(text)!;
    expect(parsed.value).toBe(4.3e6);
    expect(findUnit(unitsFor('mass'), parsed.unit!)?.id).toBe('msun');
  });
});

describe('units', () => {
  it('offers gravitational radii for lengths only with a reference hole', () => {
    expect(unitsFor('length').some((u) => u.id === 'rg')).toBe(false);
    const withHole = unitsFor('length', { mass: 4.3e6, name: 'Sagittarius A*' });
    const rg = withHole.find((u) => u.id === 'rg')!;
    // In sim units (G = c = 1, solar masses) a hole's gravitational radius is its mass.
    expect(rg.sim).toBe(4.3e6);
    expect(rg.menuLabel).toBe('gravitational radii of Sagittarius A*');
    expect(unitsFor('mass', { mass: 4.3e6, name: 'x' }).some((u) => u.id === 'rg')).toBe(false);
  });

  it('finds a unit by id, label or menu name, in any case', () => {
    const lengths = unitsFor('length', { mass: 10, name: 'the hole' });
    expect(findUnit(lengths, 'AU')?.id).toBe('au');
    expect(findUnit(lengths, 'light years')?.id).toBe('ly');
    expect(findUnit(lengths, 'Gravitational radii')?.id).toBe('rg');
    expect(findUnit(lengths, 'rg')?.id).toBe('rg');
    expect(findUnit(lengths, 'furlongs')).toBeNull();
    expect(findUnit(unitsFor('angle'), 'degrees')?.id).toBe('deg');
  });

  it('chooses a unit that shows a comfortable number', () => {
    const m = (metres: number) => metres / SIM_LENGTH_M;
    expect(autoUnit(m(AU_M), 'length').id).toBe('au');
    expect(autoUnit(m(5e6), 'length').id).toBe('km');
    expect(autoUnit(m(12), 'length').id).toBe('m');
    expect(autoUnit(m(3.0857e16), 'length').id).toBe('pc');
    expect(autoUnit(0, 'length').id).toBe('m');
    expect(autoUnit(4.3e6, 'mass').id).toBe('msun');
    expect(autoUnit(unit('mjup').sim, 'mass').id).toBe('mjup');
    expect(autoUnit(unit('mearth').sim, 'mass').id).toBe('mearth');
    expect(autoUnit(unit('kg').sim * 1000, 'mass').id).toBe('kg');
    expect(autoUnit(unit('d').sim * 3, 'time').id).toBe('d');
    expect(autoUnit(unit('s').sim * 0.02, 'time').id).toBe('ms');
    expect(autoUnit(0.5, 'speed').id).toBe('c');
    expect(autoUnit(unit('km/s').sim * 30, 'speed').id).toBe('km/s');
    expect(autoUnit(Number.NaN, 'speed').id).toBe('m/s');
  });

  it('shows lengths near a reference hole in its gravitational radii', () => {
    const hole = { mass: 4.3e6, name: 'Sagittarius A*' };
    expect(autoUnit(6 * hole.mass, 'length', hole).id).toBe('rg');
    expect(autoUnit(1e6 * hole.mass, 'length', hole).id).not.toBe('rg');
  });
});

describe('nudgeValue', () => {
  it('steps one unit in the second significant figure', () => {
    expect(nudgeValue(4.3e6, 1)).toBe(4.4e6);
    expect(nudgeValue(4.3e6, -1)).toBe(4.2e6);
    expect(nudgeValue(0.043, 1)).toBe(0.044);
    expect(nudgeValue(-4.3, 1)).toBe(-4.2);
    expect(nudgeValue(-4.3, -1)).toBe(-4.4);
  });

  it('scales the step with the magnitude', () => {
    for (const k of [-9, -3, 0, 3, 6, 11]) {
      const x = 4.3 * 10 ** k;
      expect((nudgeValue(x, 1) - x) / x, `1e${k}`).toBeCloseTo(0.1 / 4.3, 9);
    }
  });

  it('lands on round values', () => {
    expect(nudgeValue(4.35e6, 1)).toBe(4.4e6);
    expect(nudgeValue(4.35e6, -1)).toBe(4.3e6);
    expect(nudgeValue(0.1 + 0.2, 1)).toBe(0.31);
  });

  it('crosses a power of ten so that up and down undo each other', () => {
    expect(nudgeValue(9.9, 1)).toBe(10);
    expect(nudgeValue(10, 1)).toBe(11);
    expect(nudgeValue(10, -1)).toBe(9.9);
    expect(nudgeValue(1, -1)).toBe(0.99);
    let x = 1;
    const up: number[] = [];
    for (let i = 0; i < 200; i++) { x = nudgeValue(x, 1); up.push(x); }
    // 90 steps to a decade: 200 steps from 1 is two decades and twenty steps of 10, so 300.
    expect(x).toBe(300);
    for (let i = 199; i > 0; i--) { x = nudgeValue(x, -1); expect(x).toBe(up[i - 1]); }
    expect(nudgeValue(x, -1)).toBe(1);
    expect(nudgeValue(1, 200)).toBe(300);
  });

  it('takes coarse and fine steps', () => {
    expect(nudgeValue(4.3e6, 1, 10)).toBe(5e6);
    expect(nudgeValue(4.3e6, 1, 0.1)).toBe(4.31e6);
  });

  it('only approaches zero without a floor, and crosses it with one', () => {
    let x = 0.03;
    for (let i = 0; i < 50; i++) x = nudgeValue(x, -1);
    expect(x).toBeGreaterThan(0);
    const seen: number[] = [];
    x = 0.03;
    for (let i = 0; i < 5; i++) { x = nudgeValue(x, -1, 1, 0.01); seen.push(x); }
    expect(seen).toEqual([0.02, 0.01, 0, -0.01, -0.02]);
  });

  it('steps from zero and never returns NaN', () => {
    expect(nudgeValue(0, 1)).toBe(1);
    expect(nudgeValue(0, -1, 1, 0.5)).toBe(-0.1);
    expect(nudgeValue(Number.NaN, 1)).toBe(0);
    expect(nudgeValue(5, Number.NaN)).toBe(5);
    expect(nudgeValue(5, 0)).toBe(5);
  });
});

describe('the Quantity reducer', () => {
  const mass: QuantityConfig = { units: unitsFor('mass'), min: 1, max: 1e11 };
  const length: QuantityConfig = { units: unitsFor('length') };
  const run = (state: QuantityState, config: QuantityConfig, ...actions: Parameters<typeof reduceQuantity>[1][]): QuantityState =>
    actions.reduce((s, a) => reduceQuantity(s, a, config), state);

  it('shows the value in the unit, with few digits until it has focus', () => {
    const third = 1e6 / 3;
    const s = initQuantity(third, 'msun', mass);
    expect(s.text).toBe('333333');
    expect(run(s, mass, { type: 'focus' }).text).toBe('333333.333333');
    expect(run(s, mass, { type: 'focus' }, { type: 'blur' }).text).toBe('333333');
    expect(run(s, mass, { type: 'focus' }, { type: 'blur' }).sim).toBe(third);
  });

  it('a unit change keeps the sim value, bit for bit', () => {
    const sim = 4.3e6 / 3;
    let s = initQuantity(sim, 'msun', mass);
    for (const id of ['kg', 'mearth', 'mjup', 'msun', 'kg']) {
      s = run(s, mass, { type: 'unit', unitId: id });
      expect(s.unitId).toBe(id);
      expect(Object.is(s.sim, sim), id).toBe(true);
    }
    expect(s.text).toBe(formatNumber(sim / unit('kg').sim));
    // Even through focus and blur with nothing typed.
    s = run(s, mass, { type: 'focus' }, { type: 'unit', unitId: 'mjup' }, { type: 'commit' }, { type: 'blur' });
    expect(Object.is(s.sim, sim)).toBe(true);
  });

  it('applies typed text in the shown unit on commit', () => {
    const s = run(initQuantity(1, 'km', length), length, { type: 'focus' }, { type: 'input', text: '2.5e3' }, { type: 'commit' });
    expect(s.sim).toBe(2.5e3 * unit('km').sim);
    expect(s.dirty).toBe(false);
    expect(s.error).toBeNull();
    expect(s.text).toBe('2500');
  });

  it('takes a unit typed after the number', () => {
    const s = run(initQuantity(1, 'km', length), length, { type: 'focus' }, { type: 'input', text: '3 au' }, { type: 'commit' });
    expect(s.unitId).toBe('au');
    expect(s.sim).toBe(3 * unit('au').sim);
    expect(s.text).toBe('3');
    const bad = run(initQuantity(1, 'km', length), length, { type: 'input', text: '3 furlongs' }, { type: 'commit' });
    expect(bad.error).toMatch(/furlongs/);
    expect(bad.sim).toBe(1);
  });

  it('marks invalid text and never applies it', () => {
    const start = initQuantity(5, 'msun', mass);
    for (const text of ['abc', '1,000', '', '4.3e', '1e999']) {
      const s = run(start, mass, { type: 'focus' }, { type: 'input', text }, { type: 'commit' });
      expect(s.error, text).not.toBeNull();
      expect(s.sim, text).toBe(5);
      expect(s.text, text).toBe(text);
      expect(s.dirty, text).toBe(true);
      // Typing again clears the mark.
      expect(run(s, mass, { type: 'input', text: '6' }).error).toBeNull();
      // Leaving the field puts the value back and says so.
      const left = run(s, mass, { type: 'blur' });
      expect(left.sim, text).toBe(5);
      expect(left.text, text).toBe('5');
      expect(left.error, text).toBeNull();
      expect(left.notice, text).toMatch(/still holds 5 solar masses/);
      // Escape gives the text up without a notice.
      const cancelled = run(s, mass, { type: 'cancel' });
      expect(cancelled).toMatchObject({ sim: 5, text: '5', dirty: false, error: null, notice: null });
    }
  });

  it('refuses a negative mass, and zero where zero is not allowed, as errors (Rev 4, visitor QA 2026-12-05)', () => {
    const start = initQuantity(5, 'msun', mass);
    const neg = run(start, mass, { type: 'focus' }, { type: 'input', text: '-3' });
    // Marked while typing, before Enter.
    expect(neg.error).toMatch(/cannot be negative/);
    const committed = run(neg, mass, { type: 'commit' });
    expect(committed.error).toMatch(/cannot be negative.*smallest allowed is 1 solar mass/);
    expect(committed.sim).toBe(5);
    const zero = run(start, mass, { type: 'input', text: '0' }, { type: 'commit' });
    expect(zero.error).toMatch(/above zero/);
    expect(zero.sim).toBe(5);
    // Leaving the field puts the value back and says why.
    const left = run(neg, mass, { type: 'blur' });
    expect(left).toMatchObject({ sim: 5, text: '5', error: null });
    expect(left.notice).toMatch(/cannot be negative.*It still holds 5 solar masses/);
    // A field with no lower limit, or a negative one, takes negative numbers.
    const free: QuantityConfig = { units: unitsFor('length') };
    expect(run(initQuantity(1, 'km', free), free, { type: 'input', text: '-2 km' }, { type: 'commit' }).sim).toBeLessThan(0);
    // A distance may be zero (its least is 0), not negative.
    const dist: QuantityConfig = { units: unitsFor('length'), min: 0 };
    expect(run(initQuantity(1, 'km', dist), dist, { type: 'input', text: '0' }, { type: 'commit' }).sim).toBe(0);
    expect(run(initQuantity(1, 'km', dist), dist, { type: 'input', text: '-1' }).error).toMatch(/negative/);
  });

  it('marks text that can never be a number while it is typed, and waits on text that is only unfinished', () => {
    for (const text of ['abc', '1,000', 'x5', '5..', '4.3e6!']) expect(typingError(text, 'msun', mass), text).toBe(NOT_A_NUMBER_ERROR);
    for (const text of ['', '4', '4.', '.', '4.3e', '4.3e-', '4.3 x 10^', '4.3 sol', '3 au', '+']) expect(typingError(text, 'msun', mass), text).toBeNull();
    // A lone minus sign in a mass is already wrong.
    expect(typingError('-', 'msun', mass)).toMatch(/negative/);
  });

  it('checkQuantityText is the one check, for panels with an input of their own', () => {
    expect(checkQuantityText('abc', 'msun', mass)).toEqual({ ok: false, error: NOT_A_NUMBER_ERROR });
    const clamped = checkQuantityText('0.5', 'msun', mass);
    expect(clamped.ok && clamped.sim).toBe(1);
    expect(clamped.ok && clamped.notice).toBe('The smallest allowed is 1 solar mass.');
    const fine = checkQuantityText('40', 'msun', mass);
    expect(fine).toMatchObject({ ok: true, sim: 40, notice: null });
  });

  it('clamps a value out of range, with a notice', () => {
    const start = initQuantity(5, 'msun', mass);
    const high = run(start, mass, { type: 'input', text: '1e12' }, { type: 'commit' });
    expect(high.sim).toBe(1e11);
    expect(high.notice).toBe('The largest allowed is 1 × 10¹¹ solar masses.');
    expect(high.text).toBe('1e11');
    const low = run(start, mass, { type: 'input', text: '0.2' }, { type: 'blur' });
    expect(low.sim).toBe(1);
    expect(low.notice).toBe('The smallest allowed is 1 solar mass.');
    const set = run(start, mass, { type: 'set', sim: 5e11 });
    expect(set.sim).toBe(1e11);
    expect(set.notice).not.toBeNull();
    const inRange = run(high, mass, { type: 'set', sim: 40 });
    expect(inRange).toMatchObject({ sim: 40, notice: null, text: '40' });
    // The limits are in sim units whatever unit is shown.
    const inKg = run(initQuantity(5, 'kg', mass), mass, { type: 'input', text: '1e45' }, { type: 'commit' });
    expect(inKg.sim).toBe(1e11);
    expect(inKg.notice).toMatch(/kg\.$/);
  });

  it('nudges by a step that scales with the magnitude, in the shown unit', () => {
    const small = run(initQuantity(4.3, 'msun', mass), mass, { type: 'nudge', steps: 1 });
    const large = run(initQuantity(4.3e9, 'msun', mass), mass, { type: 'nudge', steps: 1 });
    expect(small.sim).toBe(4.4);
    expect(large.sim).toBe(4.4e9);
    expect((large.sim - 4.3e9) / (small.sim - 4.3)).toBeCloseTo(1e9, 0);
    // In kilometres the step is round in kilometres, not in sim lengths.
    const km = unit('km').sim;
    const s = run(initQuantity(4300 * km, 'km', length), length, { type: 'nudge', steps: -2 });
    expect(s.sim / km).toBeCloseTo(4100, 9);
    expect(s.text).toBe('4100');
    const coarse = run(initQuantity(4300 * km, 'km', length), length, { type: 'nudge', steps: 1, scale: 10 });
    expect(coarse.text).toBe('5000');
  });

  it('a nudge is clamped too, and starts from what was typed', () => {
    const top = run(initQuantity(9.9e10, 'msun', mass), mass, { type: 'nudge', steps: 5 });
    expect(top.sim).toBe(1e11);
    expect(top.notice).toMatch(/largest/);
    const typed = run(initQuantity(5, 'msun', mass), mass, { type: 'focus' }, { type: 'input', text: '70' }, { type: 'nudge', steps: 1 });
    expect(typed.sim).toBe(71);
    expect(typed.dirty).toBe(false);
    const junk = run(initQuantity(5, 'msun', mass), mass, { type: 'input', text: 'seven' }, { type: 'nudge', steps: 1 });
    expect(junk.sim).toBe(5);
    expect(junk.error).not.toBeNull();
  });

  it('a live value does not fight a field with focus', () => {
    const start = initQuantity(5, 'msun', mass);
    expect(run(start, mass, { type: 'sync', sim: 6 }).text).toBe('6');
    const focused = run(start, mass, { type: 'focus' }, { type: 'sync', sim: 6 });
    expect(focused.text).toBe('5');
    expect(focused.sim).toBe(6);
    expect(run(focused, mass, { type: 'blur' }).text).toBe('6');
    const typing = run(start, mass, { type: 'focus' }, { type: 'input', text: '7' }, { type: 'sync', sim: 6 });
    expect(typing.text).toBe('7');
    expect(run(typing, mass, { type: 'commit' }).sim).toBe(7);
    // A value that is not a number is not taken.
    expect(run(start, mass, { type: 'sync', sim: Number.NaN })).toBe(start);
    expect(run(start, mass, { type: 'set', sim: Number.POSITIVE_INFINITY })).toBe(start);
  });

  it('returns the same state when nothing changes', () => {
    const start = initQuantity(5, 'msun', mass);
    expect(run(start, mass, { type: 'commit' })).toBe(start);
    expect(run(start, mass, { type: 'unit', unitId: 'msun' })).toBe(start);
    expect(run(start, mass, { type: 'sync', sim: 5 })).toBe(start);
  });

  it('falls back to the first unit for an id that is not offered', () => {
    expect(initQuantity(5, 'rg', length).unitId).toBe(length.units[0]!.id);
    expect(initQuantity(5, 'anything', { units: [] })).toMatchObject({ unitId: 'none', text: '5' });
  });

  it('tells a screen reader exactly the number that is shown', () => {
    const third = 1e6 / 3;
    const s = initQuantity(third, 'msun', mass);
    expect(shownValue(s, mass)).toBe(333333);
    expect(shownValue(initQuantity(4.3219e6, 'msun', mass), mass)).toBe(4.322e6);
    expect(shownValue(run(s, mass, { type: 'focus' }, { type: 'input', text: 'abc' }), mass)).toBe(333333);
  });
});

describe('a number that becomes infinite in sim units (Rev 5)', () => {
  // Codex review of 2026-12-05: 1e308 au is a finite number of astronomical units, but times the
  // unit's size in sim units (about 1.0e8) it is Infinity, and the field took it.
  const length: QuantityConfig = { units: unitsFor('length') };
  it('is refused, not applied', () => {
    expect(1e308 * findUnit(length.units, 'au')!.sim).toBe(Infinity);
    const c = checkQuantityText('1e308 au', 'au', length);
    expect(c.ok).toBe(false);
    expect(typingError('1e308 au', 'au', length)).not.toBeNull();
    expect(checkQuantityText('-1e308 au', 'au', length).ok).toBe(false);
  });
  it('leaves the field on its last valid value, on Enter, on leaving it and on a nudge', () => {
    const s0 = initQuantity(2, 'au', length);
    const typed = reduceQuantity(reduceQuantity(s0, { type: 'focus' }, length), { type: 'input', text: '1e308 au' }, length);
    const committed = reduceQuantity(typed, { type: 'commit' }, length);
    expect(committed.sim).toBe(2);
    expect(committed.error).not.toBeNull();
    const left = reduceQuantity(typed, { type: 'blur' }, length);
    expect(left.sim).toBe(2);
    expect(Number.isFinite(left.sim)).toBe(true);
    const big = initQuantity(1.7e308, 'au', length);
    const nudged = reduceQuantity(big, { type: 'nudge', steps: 100 }, length);
    expect(Number.isFinite(nudged.sim)).toBe(true);
  });
});
