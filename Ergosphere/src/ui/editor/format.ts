// How the editor's read-outs are written (plan T15): a sim-unit value in the unit the visitor
// chose, with the kit's number format, so a read-out and the field beside it agree. No page.
//
// The one thing to know before changing anything: a read-out of a hole's own radii is shown
// twice on purpose, once as a physical length (kilometres, astronomical units) and once in the
// hole's gravitational radii, so `physicalLength` never answers in gravitational radii even
// when that is the visitor's unit; the caller adds those itself.
import { type UnitPrefs } from '../../contracts/ui';
import { type Dimension } from '../../contracts/units';
import { type UnitReference, NOT_A_NUMBER, autoUnit, formatNumber, formatQuantity, unitsFor } from '../kit/quantity-core';
import { angleParts } from './derived';

/** The id that means "choose a unit that suits the value", in the preferences and in the kit alike. */
const AUTO = 'auto';

/** `value` (sim units) in the visitor's unit for its dimension. */
export function showQuantity(value: number, dimension: Dimension, prefs: UnitPrefs, reference: UnitReference | null = null, digits = 4): string {
  const ref = dimension === 'length' ? reference : null;
  const wanted = prefs[dimension];
  const unit = (wanted === AUTO ? null : unitsFor(dimension, ref).find((u) => u.id === wanted)) ?? autoUnit(value, dimension, ref);
  return formatQuantity(value, unit, digits);
}

/** A length in a physical unit: the visitor's, unless that is gravitational radii or automatic, in which case one that suits the value. */
export function physicalLength(value: number, prefs: UnitPrefs, digits = 4): string {
  return showQuantity(value, 'length', prefs.length === 'rg' ? { ...prefs, length: AUTO } : prefs, null, digits);
}

/** A length as a count of gravitational radii of a hole of mass `mass`: "2 rg". */
export function inGravitationalRadii(value: number, mass: number, digits = 4): string {
  return mass > 0 ? `${formatNumber(value / mass, digits, { notation: 'times' })} rg` : NOT_A_NUMBER;
}

/** A plain number as a read-out writes it, powers of ten with a multiplication sign. */
export function showNumber(value: number, digits = 3): string {
  return formatNumber(value, digits, { notation: 'times' });
}

/** A temperature in kelvin. */
export function showKelvin(kelvin: number, digits = 3): string {
  const n = showNumber(kelvin, digits);
  return n === NOT_A_NUMBER ? n : `${n} K`;
}

/** A fraction as a percentage. */
export function showPercent(fraction: number, digits = 3): string {
  const n = showNumber(fraction * 100, digits);
  return n === NOT_A_NUMBER ? n : `${n}%`;
}

/** An angle on the sky, in the unit that suits it. */
export function showAngle(radians: number, digits = 3): string {
  const { value, unit } = angleParts(radians);
  const n = showNumber(value, digits);
  return n === NOT_A_NUMBER ? n : `${n} ${unit}`;
}
