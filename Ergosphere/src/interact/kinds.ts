// What the throw tool can throw (plan T20): star types and planet types from the data tables, a
// black hole of a chosen mass and spin, a gas cloud, a probe; and the scene body each becomes.
//
// The one thing to know before changing anything: the numbers of a star or a planet are the
// data tables' (plan T09), through the editor's specs, so a thrown Sun-like star is the same
// body as one added from the editor. A thrown planet has the mass of the planet alone
// (`PLANET_TYPES` already takes the table's value without moons where it has one). The numbers
// that are *not* from a source are the gas cloud's and the middle black-hole pick: round values
// chosen for this build, and said to be so where the visitor reads them.
import { type Vec3 } from '../contracts/math';
import { SPIN_MAX } from '../contracts/physics';
import { type Body, type BodyKind } from '../contracts/scene';
import { AU_M, SIM_LENGTH_M } from '../contracts/units';
import { KNOWN_HOLES } from '../data/blackholes';
import { PLANET_TYPES } from '../data/solarsystem';
import { STAR_TYPES } from '../data/stars';
import { type PlanetType, type StarType, inSimUnits } from '../data/types';
import { type BodyView, MASS_MAX, MASS_MIN, mintId, planetSpec, starSpec, uniqueName } from '../ui/editor/model';

/** The id of the worker system that turns stars and clouds into gas (plan T22). A gas cloud is offered only when it is present. */
export const FLUID_FEATURE = 'tde';

export type ThrowChoice =
  | { readonly kind: 'star'; readonly type: string }
  | { readonly kind: 'planet'; readonly type: string }
  /** `spin` is the dimensionless size; the axis is the working plane's normal. */
  | { readonly kind: 'blackhole'; readonly mass: number; readonly spin: number; readonly chi?: Vec3 }
  | { readonly kind: 'cloud'; readonly mass: number; readonly radius: number; readonly temperature: number }
  | { readonly kind: 'probe' };

export type ThrowGroup = ThrowChoice['kind'];

/** The groups in the order the palette shows them. */
export const THROW_GROUPS: readonly { readonly id: ThrowGroup; readonly label: string; readonly icon: 'star' | 'planet' | 'hole' | 'probe' | 'wave' }[] = [
  { id: 'star', label: 'Star', icon: 'star' },
  { id: 'planet', label: 'Planet', icon: 'planet' },
  { id: 'blackhole', label: 'Black hole', icon: 'hole' },
  { id: 'cloud', label: 'Gas cloud', icon: 'wave' },
  { id: 'probe', label: 'Probe', icon: 'probe' },
];

export interface HolePick {
  readonly id: string;
  readonly label: string;
  /** Solar masses. */
  readonly mass: number;
  /** Where the number is from, in a visitor's words. */
  readonly basis: string;
}

const knownMass = (id: string, fallback: number): number => {
  const h = KNOWN_HOLES.find((k) => k.id === id);
  return h ? inSimUnits(h.mass) : fallback;
};

/**
 * Quick picks for a thrown hole's mass. The stellar and supermassive ones are the catalog's
 * measured masses of Cygnus X-1 and Sagittarius A* (plan T09 holds the sources). No hole between
 * the two classes is in the catalog, so the middle pick is a round number chosen for this build.
 */
export const HOLE_PICKS: readonly HolePick[] = [
  { id: 'stellar', label: 'Stellar', mass: knownMass('cygnus-x-1', 21.2), basis: 'The mass of Cygnus X-1.' },
  { id: 'intermediate', label: 'Intermediate', mass: 1e4, basis: 'A round number chosen for this build.' },
  { id: 'supermassive', label: 'Supermassive', mass: knownMass('sgr-a-star', 4.297e6), basis: 'The mass of Sagittarius A*.' },
];

const AU_SIM = AU_M / SIM_LENGTH_M;

/**
 * The gas cloud a visitor starts from: a hundred-thousandth of a solar mass (about three Earth
 * masses) of gas at 10,000 kelvin, 100 au across. Round numbers chosen for this build, not a
 * measurement of any cloud; every one of them can be changed in the palette.
 */
export const DEFAULT_CLOUD = { mass: 1e-5, radius: 50 * AU_SIM, temperature: 1e4 } as const;

export const DEFAULT_CHOICE: ThrowChoice = { kind: 'star', type: 'g-dwarf' };

/** The first choice of a group: what picking the group in the palette selects. */
export function defaultChoice(group: ThrowGroup): ThrowChoice {
  switch (group) {
    case 'star': return DEFAULT_CHOICE;
    case 'planet': return { kind: 'planet', type: PLANET_TYPES[0]?.id ?? 'earth-like' };
    case 'blackhole': return { kind: 'blackhole', mass: HOLE_PICKS[0]!.mass, spin: 0 };
    case 'cloud': return { kind: 'cloud', ...DEFAULT_CLOUD };
    case 'probe': return { kind: 'probe' };
  }
}

export function starTypeOf(id: string): StarType {
  return STAR_TYPES.find((t) => t.id === id) ?? STAR_TYPES.find((t) => t.id === 'g-dwarf') ?? STAR_TYPES[0]!;
}

export function planetTypeOf(id: string): PlanetType {
  return PLANET_TYPES.find((t) => t.id === id) ?? PLANET_TYPES[0]!;
}

/** A choice copying the selected body where that makes sense: a hole's mass and spin. Null for anything else. */
export function choiceFromSelected(selected: BodyView | null): ThrowChoice | null {
  if (!selected || selected.kind !== 'blackhole') return null;
  const spin = Math.min(Math.hypot(selected.chi[0], selected.chi[1], selected.chi[2]), SPIN_MAX);
  return { kind: 'blackhole', mass: selected.mass, spin, chi: selected.chi };
}

/** What is about to be thrown, before it has a place: everything the aim needs to know about it. */
export interface ThrownSpec {
  readonly kind: BodyKind;
  readonly name: string;
  /** Solar masses. */
  readonly mass: number;
  /** Sim lengths; zero for a hole or a probe. */
  readonly radius: number;
  /** Stars only: the gas model of the star (data), for reading its fate near a hole. */
  readonly polytrope?: 1.5 | 3;
  readonly choice: ThrowChoice;
}

const clamp = (x: number, lo: number, hi: number, fallback: number): number => (Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : fallback);

/** The choice with its free numbers brought inside what a scene can hold. */
export function cleanChoice(choice: ThrowChoice): ThrowChoice {
  if (choice.kind === 'blackhole') {
    return { ...choice, mass: clamp(choice.mass, MASS_MIN, MASS_MAX, HOLE_PICKS[0]!.mass), spin: clamp(choice.spin, 0, SPIN_MAX, 0) };
  }
  if (choice.kind === 'cloud') {
    return {
      kind: 'cloud',
      mass: clamp(choice.mass, MASS_MIN, MASS_MAX, DEFAULT_CLOUD.mass),
      radius: clamp(choice.radius, 1e-6, 1e18, DEFAULT_CLOUD.radius),
      temperature: clamp(choice.temperature, 1, 1e9, DEFAULT_CLOUD.temperature),
    };
  }
  return choice;
}

export function specOf(raw: ThrowChoice): ThrownSpec {
  const choice = cleanChoice(raw);
  switch (choice.kind) {
    case 'star': {
      const type = starTypeOf(choice.type);
      const s = starSpec(type);
      return { kind: 'star', name: s.name, mass: s.mass, radius: s.radius, polytrope: type.polytrope, choice };
    }
    case 'planet': {
      const p = planetSpec(planetTypeOf(choice.type));
      return { kind: 'planet', name: p.name, mass: p.mass, radius: p.radius, choice };
    }
    case 'blackhole': return { kind: 'blackhole', name: 'Black hole', mass: choice.mass, radius: 0, choice };
    case 'cloud': return { kind: 'cloud', name: 'Gas cloud', mass: choice.mass, radius: choice.radius, choice };
    case 'probe': return { kind: 'probe', name: 'Probe', mass: 0, radius: 0, choice };
  }
}

/** A body already in the scene as a spec, so the select tool can work its new aim out the way a throw is. */
export function specFromBody(b: BodyView): ThrownSpec {
  const base = { name: b.name, mass: b.mass, radius: b.kind === 'blackhole' || b.kind === 'probe' ? 0 : b.radius };
  switch (b.kind) {
    case 'star': return { ...base, kind: 'star', polytrope: b.polytrope ?? 3, choice: { kind: 'star', type: b.type ?? '' } };
    case 'planet': return { ...base, kind: 'planet', choice: { kind: 'planet', type: '' } };
    case 'blackhole': return { ...base, kind: 'blackhole', choice: { kind: 'blackhole', mass: b.mass, spin: Math.min(Math.hypot(b.chi[0], b.chi[1], b.chi[2]), SPIN_MAX), chi: b.chi } };
    case 'cloud': return { ...base, kind: 'cloud', choice: { kind: 'cloud', mass: b.mass, radius: b.radius, temperature: b.temperature ?? DEFAULT_CLOUD.temperature } };
    case 'probe': return { ...base, kind: 'probe', choice: { kind: 'probe' } };
  }
}

/** One line for the palette: what this is, with its mass where it has one. */
export function describeChoice(choice: ThrowChoice): string {
  switch (choice.kind) {
    case 'star': return starTypeOf(choice.type).blurb;
    case 'planet': return `A planet with the mass and size of ${planetTypeOf(choice.type).modelledOn.replace(/^./, (c) => c.toUpperCase())}, without its moons.`;
    case 'blackhole': return 'A black hole of the mass and spin set here. Its spin axis is the working plane\'s.';
    case 'cloud': return 'A ball of gas. The starting numbers are round values chosen for this build, not a measured cloud.';
    case 'probe': return 'A probe pulls on nothing and carries a clock.';
  }
}

/**
 * The scene body for a spec at a place, with an id and a name no body of the scene has. `axis`
 * is the unit spin axis for a thrown hole (the working plane's normal) unless the choice copies
 * a spin vector outright.
 */
export function makeThrown(spec: ThrownSpec, bodies: readonly Pick<BodyView, 'id' | 'name'>[], pos: Vec3, vel: Vec3, axis: Vec3): Body {
  const id = mintId(spec.kind, new Set(bodies.map((b) => b.id)));
  const name = uniqueName(spec.name, new Set(bodies.map((b) => b.name)));
  const common = { id, name, mass: spec.mass, pos, vel };
  const c = spec.choice;
  switch (c.kind) {
    case 'star': {
      const t = starTypeOf(c.type);
      return { ...common, kind: 'star', radius: spec.radius, teff: t.teff.value, polytrope: t.polytrope, type: t.id };
    }
    case 'planet': return { ...common, kind: 'planet', radius: spec.radius, color: planetTypeOf(c.type).color };
    case 'blackhole': {
      const chi: Vec3 = c.chi ?? [axis[0] * c.spin, axis[1] * c.spin, axis[2] * c.spin];
      return { ...common, kind: 'blackhole', chi, disk: null };
    }
    case 'cloud': return { ...common, kind: 'cloud', radius: c.radius, temperature: c.temperature };
    case 'probe': return { ...common, kind: 'probe', tau: 0, piloted: false };
  }
}
