// Display units: which unit a value is shown in under the visitor's preferences, the automatic
// choice when the preference is "auto", and number text that reads back to the same number.
//
// The one thing to know before changing anything: everything that comes in or goes out of these
// functions as a number is in sim units (contracts/units.ts); a display unit exists only inside
// the text. "Gravitational radii" is not in the contract's unit table because it depends on a
// hole: it is the unit whose size in sim lengths is that hole's mass, passed in as `rgMass`.
import { GEODESIC_RANGE_M } from '../contracts/physics';
import { type UnitPrefs } from '../contracts/ui';
import { UNITS, type Dimension, type UnitDef } from '../contracts/units';

/** The preference that lets the value choose its unit. */
export const AUTO_UNIT = 'auto';
/** The length unit that is the gravitational radius of the reference hole. */
export const RG_UNIT = 'rg';
const RG_LABEL = 'rg';

export const DEFAULT_UNITS: UnitPrefs = { length: AUTO_UNIT, time: AUTO_UNIT, mass: AUTO_UNIT, speed: AUTO_UNIT, rgHole: null };

/** A unit to show a value in: its id, what a visitor reads after the number, and its size in sim units. */
export type ResolvedUnit = Pick<UnitDef, 'id' | 'label' | 'sim'>;

const BY_ID = new Map(UNITS.map((u) => [u.id, u]));

/** The table unit with this id in this dimension, or null. Never throws: ids here come from storage and links. */
export function knownUnit(id: unknown, dimension: Dimension): UnitDef | null {
  const u = typeof id === 'string' ? BY_ID.get(id) : undefined;
  return u && u.dimension === dimension ? u : null;
}

/** True when `id` is something a visitor may choose for this dimension. */
export function isUnitChoice(id: unknown, dimension: Dimension): boolean {
  return id === AUTO_UNIT || (id === RG_UNIT && dimension === 'length') || knownUnit(id, dimension) !== null;
}

/**
 * The automatic choice: largest unit first, each with the least value, in that unit, at which
 * it takes over. Earth's orbit reads in au, the Moon's in km, a planet in Earth masses.
 */
const AUTO_LADDER: Readonly<Record<Dimension, readonly (readonly [atLeast: number, unitId: string])[]>> = {
  length: [[0.1, 'ly'], [0.01, 'au'], [1, 'km'], [0, 'm']],
  time: [[1, 'yr'], [1, 'd'], [1, 'h'], [1, 'min'], [1, 's'], [0, 'ms']],
  mass: [[0.01, 'msun'], [0.5, 'mjup'], [0.01, 'mearth'], [0, 'kg']],
  speed: [[0.01, 'c'], [1, 'km/s'], [0, 'm/s']],
};
/** What an exact zero is shown in. */
const ZERO_UNIT: Readonly<Record<Dimension, string>> = { length: 'm', time: 's', mass: 'kg', speed: 'm/s' };

/** Lengths from this many gravitational radii up to `GEODESIC_RANGE_M` count as "near the hole". */
const RG_NEAR_MIN = 0.01;

const usableMass = (rgMass: number | null): rgMass is number => rgMass !== null && Number.isFinite(rgMass) && rgMass > 0;

/**
 * The id of the unit "auto" picks for this sim-unit value: a table unit, or 'rg' for a length
 * within the hole's strong field (the same range in which the dynamics use the hole's geodesics).
 */
export function autoUnitId(value: number, dimension: Dimension, rgMass: number | null = null): string {
  const size = Math.abs(value);
  if (!(size > 0) || !Number.isFinite(size)) return ZERO_UNIT[dimension];
  if (dimension === 'length' && usableMass(rgMass)) {
    const radii = size / rgMass;
    if (radii >= RG_NEAR_MIN && radii <= GEODESIC_RANGE_M) return RG_UNIT;
  }
  for (const [atLeast, id] of AUTO_LADDER[dimension]) {
    const u = BY_ID.get(id);
    if (u && size / u.sim >= atLeast) return id;
  }
  return ZERO_UNIT[dimension];
}

/** The unit this value is shown in under these preferences. A preference that is unknown, or 'rg' with no hole, falls back to the automatic choice. */
export function resolveUnit(value: number, dimension: Dimension, prefs: UnitPrefs, rgMass: number | null = null): ResolvedUnit {
  const pref = prefs[dimension];
  const rg = dimension === 'length' && usableMass(rgMass) ? { id: RG_UNIT, label: RG_LABEL, sim: rgMass } : null;
  if (pref === RG_UNIT && rg) return rg;
  const chosen = knownUnit(pref, dimension);
  if (chosen) return chosen;
  const id = autoUnitId(value, dimension, pref === AUTO_UNIT ? rgMass : null);
  if (id === RG_UNIT && rg) return rg;
  return BY_ID.get(id) ?? BY_ID.get(ZERO_UNIT[dimension])!;
}

/**
 * A number as text with `digits` significant figures: plain between a thousandth and a million,
 * scientific ("4.30e6") outside. No thousands separators, so `parseNumber` reads it back.
 * A value that is not a finite number gives "n/a".
 */
export function formatNumber(value: number, digits = 3): string {
  if (!Number.isFinite(value)) return 'n/a';
  if (value === 0) return '0';
  const d = Math.min(Math.max(Number.isFinite(digits) ? Math.round(digits) : 3, 1), 15);
  const rounded = Number(value.toPrecision(d));
  const size = Math.abs(rounded);
  if (size >= 1e-3 && size < 1e6) {
    // An integer with more figures than asked for is shown whole rather than in powers of ten.
    return size >= Math.pow(10, d) ? String(Math.round(value)) : rounded.toPrecision(d);
  }
  return rounded.toExponential(d - 1).replace('e+', 'e');
}

const NUMBER = '[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+-]?\\d+)?';
const NUMBER_ONLY = new RegExp(`^${NUMBER}$`);
const NUMBER_THEN_UNIT = new RegExp(`^(${NUMBER})\\s*(.*)$`);

/** A typed number, plain or scientific. Null for anything else: empty text, separators, words, an overflow. */
export function parseNumber(text: string): number | null {
  const trimmed = text.trim();
  if (!NUMBER_ONLY.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

/** A sim-unit value as text in the visitor's unit, with the unit's label. */
export function formatValue(
  value: number, dimension: Dimension, prefs: UnitPrefs, rgMass: number | null = null, digits = 3,
  number: (value: number, digits: number) => string = formatNumber,
): string {
  if (!Number.isFinite(value)) return 'n/a';
  const u = resolveUnit(value, dimension, prefs, rgMass);
  return `${number(value / u.sim, digits)} ${u.label}`;
}

function unitByText(text: string, dimension: Dimension, rgMass: number | null): ResolvedUnit | null {
  const units: ResolvedUnit[] = UNITS.filter((u) => u.dimension === dimension);
  if (dimension === 'length' && usableMass(rgMass)) units.push({ id: RG_UNIT, label: RG_LABEL, sim: rgMass });
  // Exact spelling first: "ms" and "Ms" must never be confused by a careless match.
  const exact = units.find((u) => u.id === text || u.label === text);
  if (exact) return exact;
  const lower = text.toLowerCase();
  return units.find((u) => u.id.toLowerCase() === lower || u.label.toLowerCase() === lower) ?? null;
}

/**
 * What a visitor typed, as a sim-unit value. The text is a number, optionally followed by a
 * unit ("4.3e6 km", "2 au"). Without a unit it is read in the unit `near` is shown in (pass the
 * value being edited), or in the preferred unit; null when the preference is "auto" and there
 * is no `near` to decide by, and null for text that is not a number or names an unknown unit.
 */
export function parseValue(text: string, dimension: Dimension, prefs: UnitPrefs, rgMass: number | null = null, near?: number): number | null {
  const m = NUMBER_THEN_UNIT.exec(text.trim());
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return null;
  const unitText = (m[2] ?? '').trim();
  let u: ResolvedUnit | null;
  if (unitText !== '') u = unitByText(unitText, dimension, rgMass);
  else if (near !== undefined && Number.isFinite(near)) u = resolveUnit(near, dimension, prefs, rgMass);
  else if (prefs[dimension] === AUTO_UNIT || (prefs[dimension] === RG_UNIT && !usableMass(rgMass)) || !isUnitChoice(prefs[dimension], dimension)) u = null;
  else u = resolveUnit(0, dimension, prefs, rgMass);
  if (!u) return null;
  const value = n * u.sim;
  return Number.isFinite(value) ? value : null;
}

/** Preferences made safe: each field kept from `patch` only if it is a real choice, else taken from `base`. */
export function mergeUnitPrefs(base: UnitPrefs, patch: unknown): UnitPrefs {
  if (typeof patch !== 'object' || patch === null) return base;
  const p = patch as Record<string, unknown>;
  const pick = (dimension: Dimension): string => (isUnitChoice(p[dimension], dimension) ? (p[dimension] as string) : base[dimension]);
  const rgHole = p.rgHole === null || (typeof p.rgHole === 'string' && p.rgHole.length > 0 && p.rgHole.length <= 80) ? p.rgHole : base.rgHole;
  return { length: pick('length'), time: pick('time'), mass: pick('mass'), speed: pick('speed'), rgHole };
}
