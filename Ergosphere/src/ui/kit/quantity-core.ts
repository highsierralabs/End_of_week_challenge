// Numbers with units, as pure functions (plan T12): reading what a visitor typed, writing a value
// with sensible digits, choosing a unit, stepping a value by its own magnitude, and the reducer
// behind the Quantity control. No DOM, no Preact: the store (T13) and Node tests import this
// file directly.
//
// The one thing to know before changing anything: a value is stored in sim units and is never
// rebuilt from the text on screen. Changing the unit, or rounding the text, must leave `sim`
// bit-for-bit the same; only a commit of typed text, a nudge or a direct set may change it.
import { type Dimension, UNITS } from '../../contracts/units';

/** A unit a Quantity can show. Every `UnitDef` of the contracts fits. */
export interface QuantityUnit {
  /** Stable id: a `UNITS` id, 'rg', or one of the kit's own ('deg', 'rad', 'none'). */
  readonly id: string;
  /** What a visitor reads after the number. */
  readonly label: string;
  /** How many sim units make one of this unit. */
  readonly sim: number;
  /** A longer name for the unit menu, when the label alone is too terse there. */
  readonly menuLabel?: string;
  /** True when the label sits against the number with no space (the degree sign). */
  readonly tight?: boolean;
  /** The label after exactly one ("solar mass"). The contract's units get theirs from a table here. */
  readonly singular?: string;
}

// The contract's labels are plural where they are words; one of them reads "1 solar mass".
// Keyed by unit id. Symbols (km, au, pc, s) are the same for one and for many.
const SINGULAR: Readonly<Record<string, string>> = {
  rsun: 'solar radius',
  ly: 'light year',
  d: 'day',
  yr: 'year',
  msun: 'solar mass',
  mjup: 'Jupiter mass',
  mearth: 'Earth mass',
  rg: 'gravitational radius',
};

/** A unit's label for exactly one of it; its usual label when it has no other form. */
export function singularLabel(unit: QuantityUnit): string {
  return unit.singular ?? SINGULAR[unit.id] ?? unit.label;
}

/** The hole a length may be measured against: its mass in sim units is its gravitational radius. */
export interface UnitReference {
  readonly mass: number;
  readonly name: string;
}

/** What the kit can show besides the contract's four dimensions. Angles are stored in radians. */
export type QuantityDimension = Dimension | 'angle' | 'none';

export const ANGLE_UNITS: readonly QuantityUnit[] = [
  { id: 'deg', label: '°', sim: Math.PI / 180, menuLabel: 'degrees', tight: true },
  { id: 'rad', label: 'rad', sim: 1, menuLabel: 'radians' },
];

/** The unit of a plain number. */
export const NO_UNIT: QuantityUnit = { id: 'none', label: '', sim: 1 };

/** Lengths in gravitational radii G M / c^2 of a chosen hole: in sim units that is its mass. */
export function rgUnit(reference: UnitReference): QuantityUnit {
  return { id: 'rg', label: 'gravitational radii', sim: reference.mass, menuLabel: `gravitational radii of ${reference.name}` };
}

/** Every unit offered for a dimension, smallest first within the contract's order. */
export function unitsFor(dimension: QuantityDimension, reference?: UnitReference | null): readonly QuantityUnit[] {
  if (dimension === 'none') return [NO_UNIT];
  if (dimension === 'angle') return ANGLE_UNITS;
  const list: QuantityUnit[] = UNITS.filter((u) => u.dimension === dimension);
  if (dimension === 'length' && reference && reference.mass > 0 && Number.isFinite(reference.mass)) list.unshift(rgUnit(reference));
  return list;
}

// For each dimension, largest unit first, with the least value (in that unit) at which it is
// chosen. Solar radii are never chosen automatically: they are offered in the menu.
const AUTO: Readonly<Record<Dimension, readonly (readonly [string, number])[]>> = {
  length: [['pc', 0.1], ['ly', 0.1], ['au', 0.1], ['km', 1], ['m', 0]],
  time: [['yr', 1], ['d', 1], ['h', 1], ['min', 1], ['s', 1], ['ms', 0]],
  mass: [['msun', 0.1], ['mjup', 0.1], ['mearth', 0.01], ['kg', 0]],
  speed: [['c', 0.01], ['km/s', 1], ['m/s', 0]],
};

/** Lengths up to this many gravitational radii are shown in them when a reference hole is given. */
const RG_AUTO_MAX = 1000;

/**
 * The unit that shows `sim` as a comfortable number: the largest unit in which it is not a small
 * fraction. Near a reference hole (within 1000 of its gravitational radii) a length is shown in
 * those radii.
 */
export function autoUnit(sim: number, dimension: QuantityDimension, reference?: UnitReference | null): QuantityUnit {
  const list = unitsFor(dimension, reference);
  if (dimension === 'none' || dimension === 'angle') return list[0]!;
  const mag = Number.isFinite(sim) ? Math.abs(sim) : 0;
  if (dimension === 'length' && list[0]!.id === 'rg' && mag <= RG_AUTO_MAX * list[0]!.sim) return list[0]!;
  for (const [id, least] of AUTO[dimension]) {
    const u = list.find((x) => x.id === id);
    if (u && mag >= least * u.sim) return u;
  }
  return list[list.length - 1]!;
}

/** The unit in `units` a visitor means by `text`: its id, its label (for one or many) or its menu name, any case. */
export function findUnit(units: readonly QuantityUnit[], text: string): QuantityUnit | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  return units.find((u) => u.id.toLowerCase() === t)
    ?? units.find((u) => u.label.toLowerCase() === t || u.menuLabel?.toLowerCase() === t || singularLabel(u).toLowerCase() === t)
    ?? null;
}

// ---------------------------------------------------------------------------------------------
// Reading and writing numbers.

const SUPER = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const SUPER_MINUS = '⁻';
const MINUS = '−';
const TIMES = '×';

/** "12" from superscript digits, or null when `s` holds anything else. */
function fromSuperscript(s: string): string | null {
  let out = '';
  for (const ch of s) {
    if (ch === SUPER_MINUS) out += '-';
    else if (ch === '⁺') out += '+';
    else {
      const i = SUPER.indexOf(ch);
      if (i < 0) return null;
      out += String(i);
    }
  }
  return out;
}

export interface ParsedQuantity {
  readonly value: number;
  /** The words after the number ("km", "solar masses"), or null when there were none. */
  readonly unit: string | null;
}

const NUMBER = /^([+-]?(?:\d+\.?\d*|\.\d+))(?:[eE]([+-]?\d+)|\s*[x*×]\s*10\s*(?:\^\s*([+-]?\d+)|([⁰¹²³⁴-⁹⁺⁻]+)))?(.*)$/;

/**
 * A number as a visitor types it: plain ("0.25", "-3"), scientific ("4.3e6", "4.3E-6") or as
 * this kit writes it ("4.3 x 10^6", with a real multiplication sign and superscripts too),
 * optionally followed by a unit's name. Returns null for anything else. Thousands separators
 * and decimal commas are refused, not guessed at: "1,000" may be a thousand or one.
 */
export function parseQuantity(text: string): ParsedQuantity | null {
  const t = text.trim().replace(/−/g, '-');
  const m = NUMBER.exec(t);
  if (!m) return null;
  const mantissa = m[1]!;
  let exponent = m[2] ?? m[3] ?? null;
  if (exponent === null && m[4] !== undefined) {
    exponent = fromSuperscript(m[4]);
    if (exponent === null || !/^[+-]?\d+$/.test(exponent)) return null;
  }
  const rest = m[5]!.trim();
  // What follows the number must read as a unit: it starts with a letter or the degree sign.
  if (rest && !/^[A-Za-z°]/.test(rest)) return null;
  const value = Number(exponent === null ? mantissa : `${mantissa}e${exponent}`);
  if (!Number.isFinite(value)) return null;
  return { value: value === 0 ? 0 : value, unit: rest || null };
}

export interface NumberFormat {
  /**
   * How powers of ten are written. 'e' is what a visitor types into a field ("4.3e6"); 'times'
   * is what a read-out shows ("4.3 x 10^6" with a multiplication sign and superscripts, and a
   * real minus sign). `parseQuantity` reads both.
   */
  readonly notation?: 'e' | 'times';
}

/** Shown when a value is not a number: an em dash. */
export const NOT_A_NUMBER = '—';

/** Fixed notation is used from a thousandth up to (not including) a million; outside it, powers of ten. */
const FIXED_MIN = 1e-3;
const FIXED_MAX = 1e6;

const stripZeros = (s: string): string => (s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s);

function toSuperscript(exponent: number): string {
  let out = exponent < 0 ? SUPER_MINUS : '';
  for (const ch of String(Math.abs(exponent))) out += SUPER[Number(ch)];
  return out;
}

/**
 * `x` with `digits` significant figures and no trailing zeros. Whole-number digits are never
 * rounded away (123456.7 at four digits is "123457", not "123500"), so what is shown is never
 * a rounder number than the value.
 */
export function formatNumber(x: number, digits = 4, format: NumberFormat = {}): string {
  if (!Number.isFinite(x)) return NOT_A_NUMBER;
  if (x === 0) return '0';
  const d = Math.min(17, Math.max(1, Math.round(digits)));
  const times = format.notation === 'times';
  const rounded = Number(x.toPrecision(d));
  const mag = Math.abs(rounded);
  let body: string;
  if (mag >= FIXED_MIN && mag < FIXED_MAX) {
    const exponent = Math.floor(Math.log10(mag));
    body = stripZeros(Math.abs(x).toFixed(Math.min(100, Math.max(0, d - 1 - exponent))));
  } else {
    const [mant, exp] = mag.toExponential(d - 1).split('e') as [string, string];
    const e = Number(exp);
    body = times ? `${stripZeros(mant)} ${TIMES} 10${toSuperscript(e)}` : `${stripZeros(mant)}e${e}`;
  }
  return x < 0 ? `${times ? MINUS : '-'}${body}` : body;
}

/**
 * A sim-unit value as a visitor reads it: the number in `unit` followed by the unit's label
 * ("4.3 x 10^6 solar masses"). Pass null for a plain number. When the number as shown is
 * exactly one, the label is the unit's singular ("1 solar mass"): it follows what is read, not
 * the value behind it, so 1.00004 at four digits is "1 solar mass" too.
 */
export function formatQuantity(sim: number, unit: QuantityUnit | null, digits = 4, format: NumberFormat = { notation: 'times' }): string {
  const u = unit ?? NO_UNIT;
  const number = formatNumber(sim / u.sim, digits, format);
  if (!u.label || number === NOT_A_NUMBER) return number;
  const label = number === '1' || number === '-1' || number === `${MINUS}1` ? singularLabel(u) : u.label;
  return u.tight ? `${number}${label}` : `${number} ${label}`;
}

// ---------------------------------------------------------------------------------------------
// Stepping.

/**
 * `v` moved by `steps` steps, each one unit in its second significant figure: 4.3e6 goes to
 * 4.4e6, 0.043 to 0.044. So an arrow key or a scrub changes a value by about its own size
 * whatever its magnitude, and the values it lands on are round. Stepping down from a power of
 * ten uses the finer step below it (1.0 to 0.99), so a step up and a step down undo each other.
 *
 * `scale` multiplies the step (10 for a coarse step, 0.1 for a fine one). `floor`, when
 * positive, is the least step: without one a value stepped towards zero only approaches it,
 * which is right for a mass and wrong for a coordinate, which must be able to cross.
 */
export function nudgeValue(v: number, steps: number, scale = 1, floor = 0): number {
  if (!Number.isFinite(v) || !Number.isFinite(steps) || steps === 0) return Number.isFinite(v) ? v : 0;
  const dir = steps > 0 ? 1 : -1;
  const floorStep = floor > 0 && Number.isFinite(floor) ? 10 ** Math.floor(Math.log10(floor) + 1e-9) : 0;
  const s = scale > 0 && Number.isFinite(scale) ? scale : 1;
  let x = v;
  for (let i = Math.min(Math.abs(Math.trunc(steps)), 10_000); i > 0; i--) {
    let step: number;
    if (x === 0) {
      step = floorStep || 1;
    } else {
      const mag = Math.abs(x);
      let e = Math.floor(Math.log10(mag));
      if (mag >= 10 ** (e + 1)) e += 1;
      else if (mag < 10 ** e) e -= 1;
      const towardsZero = (x > 0) !== (dir > 0);
      if (towardsZero && Math.abs(mag / 10 ** e - 1) < 1e-9) e -= 1;
      step = Math.max(10 ** (e - 1) * s, floorStep);
    }
    const k = x / step;
    const next = (dir > 0 ? Math.floor(k + 1e-9) + 1 : Math.ceil(k - 1e-9) - 1) * step;
    x = Number(next.toPrecision(12));
  }
  return x === 0 ? 0 : x;
}

// ---------------------------------------------------------------------------------------------
// The Quantity control as a reducer.

export interface QuantityConfig {
  /** The units offered; the first is used when the state names one that is not here. */
  readonly units: readonly QuantityUnit[];
  /** Least and greatest value allowed, in sim units. */
  readonly min?: number;
  readonly max?: number;
  /** Significant figures shown while the field is not being edited. */
  readonly digits?: number;
  /** Least nudge step in sim units; see `nudgeValue`. */
  readonly stepFloor?: number;
}

export interface QuantityState {
  /** The value, in sim units. */
  readonly sim: number;
  readonly unitId: string;
  /** What the field shows. */
  readonly text: string;
  /** True while `text` is something typed that has not been applied. */
  readonly dirty: boolean;
  readonly focused: boolean;
  /** Why `text` cannot be applied; the field is marked while this is set. */
  readonly error: string | null;
  /** Something the visitor should know about the last change (a value was clamped). */
  readonly notice: string | null;
}

export type QuantityAction =
  | { readonly type: 'focus' }
  | { readonly type: 'blur' }
  | { readonly type: 'input'; readonly text: string }
  /** Apply the typed text (Enter). */
  | { readonly type: 'commit' }
  /** Throw the typed text away (Escape). */
  | { readonly type: 'cancel' }
  | { readonly type: 'unit'; readonly unitId: string }
  /** Arrow keys and scrubbing. */
  | { readonly type: 'nudge'; readonly steps: number; readonly scale?: number }
  /** A value from the slider, in sim units. */
  | { readonly type: 'set'; readonly sim: number }
  /** The owner's value changed (a snapshot arrived). Never overwrites text being typed. */
  | { readonly type: 'sync'; readonly sim: number };

/** Digits shown while a field has focus: enough to edit the value without losing any of it. */
export const EDIT_DIGITS = 12;
const SHOWN_DIGITS = 4;

const unitOf = (config: QuantityConfig, id: string): QuantityUnit => config.units.find((u) => u.id === id) ?? config.units[0] ?? NO_UNIT;

function textFor(sim: number, unit: QuantityUnit, focused: boolean, config: QuantityConfig): string {
  const shown = formatNumber(sim / unit.sim, focused ? EDIT_DIGITS : config.digits ?? SHOWN_DIGITS);
  return shown === NOT_A_NUMBER ? '' : shown;
}

/** `sim` held inside the config's range, with the sentence to show when it had to be moved. */
export function clampQuantity(sim: number, unit: QuantityUnit, config: QuantityConfig): { readonly sim: number; readonly notice: string | null } {
  const { min, max } = config;
  if (min !== undefined && sim < min) return { sim: min, notice: `The smallest allowed is ${formatQuantity(min, unit, 6)}.` };
  if (max !== undefined && sim > max) return { sim: max, notice: `The largest allowed is ${formatQuantity(max, unit, 6)}.` };
  return { sim, notice: null };
}

export function initQuantity(sim: number, unitId: string, config: QuantityConfig): QuantityState {
  const unit = unitOf(config, unitId);
  return { sim, unitId: unit.id, text: textFor(sim, unit, false, config), dirty: false, focused: false, error: null, notice: null };
}

/** What typed text means for a field: the value to apply (clamped, with the note to show), or why it cannot be applied. */
export type QuantityCheck = { readonly ok: true; readonly sim: number; readonly unit: QuantityUnit; readonly notice: string | null } | { readonly ok: false; readonly error: string };

/** The sentence for text that is not a number at all. */
export const NOT_A_NUMBER_ERROR = 'This is not a number. Type it like 0.25 or 4.3e6.';
/**
 * The sentence for a number too large to hold once it is in the simulation's units (Rev 5): 1e308
 * astronomical units is written as a finite number but is Infinity in sim lengths.
 */
export const TOO_LARGE_ERROR = 'This number is too large to use here.';

/**
 * Why a number cannot be taken at all, or null: a field whose least value is zero or more (a
 * mass, a radius, a distance) refuses a negative number, and one whose least value is above zero
 * refuses zero, as errors rather than clamps (Rev 4, visitor QA 2026-12-05): "-5 solar masses"
 * is a mistake to mend, not a value to quietly turn into the smallest mass.
 */
function signError(sim: number, unit: QuantityUnit, config: QuantityConfig): string | null {
  const { min } = config;
  if (min === undefined || !(min >= 0)) return null;
  if (sim < 0) return `This cannot be negative. The smallest allowed is ${formatQuantity(min, unit, 6)}.`;
  if (sim === 0 && min > 0) return `This must be above zero. The smallest allowed is ${formatQuantity(min, unit, 6)}.`;
  return null;
}

/**
 * What `text`, typed into a field showing `unitId`, means: the value to apply in sim units
 * (clamped into range, with the note that says so), or the error to show. The one check the
 * Quantity control makes on Enter and on leaving the field; a panel with an input of its own
 * calls it to get the same messages.
 */
export function checkQuantityText(text: string, unitId: string, config: QuantityConfig): QuantityCheck {
  const parsed = parseQuantity(text);
  if (!parsed) return { ok: false, error: NOT_A_NUMBER_ERROR };
  let unit = unitOf(config, unitId);
  if (parsed.unit !== null) {
    const named = findUnit(config.units, parsed.unit);
    if (!named) return { ok: false, error: `"${parsed.unit}" is not a unit offered here.` };
    unit = named;
  }
  const raw = parsed.value * unit.sim;
  // Rev 5: a finite number in a large unit can overflow; it is refused, and the field keeps its value.
  if (!Number.isFinite(raw)) return { ok: false, error: TOO_LARGE_ERROR };
  const bad = signError(raw, unit, config);
  if (bad) return { ok: false, error: bad };
  const c = clampQuantity(raw, unit, config);
  return { ok: true, sim: c.sim, unit, notice: c.notice };
}

/**
 * Text that may still become a number as the visitor goes on typing: empty, a sign, digits with
 * a point, an exponent being written, or a number followed by the start of a unit's name.
 */
const PARTIAL = /^\s*[+\-−]?(?:\.?|(?:\d+\.?\d*|\.\d+)(?:[eE][+\-]?\d*|\s*[x*×]\s*(?:1(?:0\s*(?:\^\s*[+\-]?\d*|[⁰¹²³⁴-⁹⁺⁻]*))?)?)?\s*[A-Za-z°µ/ ]*)$/;

/**
 * The error to show while text is being typed, or null: only for text that cannot become a
 * number however it goes on ("abc", "1,000"), and for a sign the field refuses (a minus sign in
 * a mass). Text that is merely unfinished ("4.3e", "-") waits for Enter or leaving the field.
 */
export function typingError(text: string, unitId: string, config: QuantityConfig): string | null {
  const parsed = parseQuantity(text);
  if (!parsed) {
    if (PARTIAL.test(text)) {
      // A lone minus sign in a field that refuses negatives is already wrong.
      return /^\s*[\-−]/.test(text) && config.min !== undefined && config.min >= 0 ? signError(-1, unitOf(config, unitId), config) : null;
    }
    return NOT_A_NUMBER_ERROR;
  }
  const unit = parsed.unit !== null ? findUnit(config.units, parsed.unit) : unitOf(config, unitId);
  if (!Number.isFinite(parsed.value * (unit ?? unitOf(config, unitId)).sim)) return TOO_LARGE_ERROR;
  return signError(parsed.value * (unit ?? unitOf(config, unitId)).sim, unit ?? unitOf(config, unitId), config);
}

/** What the typed text means, or why it means nothing. */
function applyText(state: QuantityState, config: QuantityConfig): QuantityCheck {
  return checkQuantityText(state.text, state.unitId, config);
}

/** The whole behaviour of a Quantity field. Pure: the control only renders the state it returns. */
export function reduceQuantity(state: QuantityState, action: QuantityAction, config: QuantityConfig): QuantityState {
  const unit = unitOf(config, state.unitId);
  switch (action.type) {
    case 'focus':
      if (state.focused) return state;
      return { ...state, focused: true, text: state.dirty ? state.text : textFor(state.sim, unit, true, config) };

    case 'input':
      // Rev 4: text that cannot become a number, or a sign the field refuses, is marked at once.
      return { ...state, text: action.text, dirty: true, error: typingError(action.text, state.unitId, config), notice: null };

    case 'commit': {
      if (!state.dirty) return state;
      const a = applyText(state, config);
      // Invalid text is marked and stays for the visitor to mend; it is never applied.
      if (!a.ok) return { ...state, error: a.error, notice: null };
      return { ...state, sim: a.sim, unitId: a.unit.id, text: textFor(a.sim, a.unit, state.focused, config), dirty: false, error: null, notice: a.notice };
    }

    case 'blur': {
      if (!state.dirty) return { ...state, focused: false, error: null, text: textFor(state.sim, unit, false, config) };
      const a = applyText(state, config);
      if (!a.ok) {
        // Leaving a field with text that cannot be applied puts the value back, and says why.
        const kept = formatQuantity(state.sim, unit, config.digits ?? SHOWN_DIGITS);
        return { ...state, focused: false, dirty: false, error: null, text: textFor(state.sim, unit, false, config), notice: `${a.error} It still holds ${kept}.` };
      }
      return { ...state, sim: a.sim, unitId: a.unit.id, focused: false, dirty: false, error: null, text: textFor(a.sim, a.unit, false, config), notice: a.notice };
    }

    case 'cancel':
      return { ...state, dirty: false, error: null, notice: null, text: textFor(state.sim, unit, state.focused, config) };

    case 'unit': {
      const next = unitOf(config, action.unitId);
      if (next.id === state.unitId) return state;
      // The value does not change; text being typed is read as the same number in the new unit.
      return { ...state, unitId: next.id, error: null, text: state.dirty ? state.text : textFor(state.sim, next, state.focused, config) };
    }

    case 'nudge': {
      // A nudge starts from what is typed, when that is a number, so a step follows an edit.
      let from = state;
      if (state.dirty) {
        const a = applyText(state, config);
        if (!a.ok) return { ...state, error: a.error, notice: null };
        from = { ...state, sim: a.sim, unitId: a.unit.id, dirty: false };
      }
      const u = unitOf(config, from.unitId);
      const shown = nudgeValue(from.sim / u.sim, action.steps, action.scale ?? 1, (config.stepFloor ?? 0) / u.sim);
      // A step past the largest number there is keeps the value it stepped from (Rev 5).
      if (!Number.isFinite(shown * u.sim)) return { ...from, text: textFor(from.sim, u, from.focused, config), error: null, notice: TOO_LARGE_ERROR };
      const c = clampQuantity(shown * u.sim, u, config);
      return { ...from, sim: c.sim, text: textFor(c.sim, u, from.focused, config), error: null, notice: c.notice };
    }

    case 'set': {
      if (!Number.isFinite(action.sim)) return state;
      const c = clampQuantity(action.sim, unit, config);
      return { ...state, sim: c.sim, dirty: false, error: null, notice: c.notice, text: textFor(c.sim, unit, state.focused, config) };
    }

    case 'sync': {
      if (Object.is(action.sim, state.sim) || !Number.isFinite(action.sim)) return state;
      // The value moves under the field, but while the field has focus its text is the visitor's:
      // rewriting it every frame would move the caret and drop the selection they type over.
      // The live value shows again when they leave the field.
      return state.dirty || state.focused ? { ...state, sim: action.sim } : { ...state, sim: action.sim, notice: null, text: textFor(action.sim, unit, false, config) };
    }
  }
}

/** The number a screen reader should hear for the state: exactly what the field shows. */
export function shownValue(state: QuantityState, config: QuantityConfig): number {
  const unit = unitOf(config, state.unitId);
  const parsed = parseQuantity(textFor(state.sim, unit, false, config));
  return parsed ? parsed.value : 0;
}
