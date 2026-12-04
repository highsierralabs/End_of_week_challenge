// One scene for each known black hole of plan T09's table: the hole at its published mass, a
// spin, a disk where gas is seen falling in, its companion star where the data place one, and a
// camera at the angle we see it from where that is known.
//
// The one thing to know before changing anything: a scene needs numbers the sky has not given.
// Every such number is a named constant in this file, and the text of the scenario says in a
// visitor's words that it was chosen, not measured: the spin where none is measured, the disk
// where no accretion rate is in the data, the direction of the spin axis, the size of every
// disk. A choice that is not owned up to in `spinText`, `diskText`, `companionText` or
// `viewText` is a defect. The mass is never chosen: it is `inSimUnits(hole.mass)` and nothing
// else, which tests/scenarios checks.
import { SPIN_MAX, type DiskSpec } from '../contracts/physics';
import { type ScenarioDef } from '../contracts/scenario';
import { type BlackHoleBody, type Body, type Scene, type StarBody } from '../contracts/scene';
import { KNOWN_HOLES } from '../data/blackholes';
import { inSimUnits, type Companion, type KnownHole } from '../data/types';
import { orbitalPeriod, semiMajorAxisForPeriod } from '../physics/orbits';
import { DAY, DEG, YEAR, atRest, defaultView, orbiting, sceneOf, viewFrom, warpFor } from './helpers';

/** The spin given to a hole whose spin nobody has measured. A placeholder: half way, so the picture shows what spin does without claiming an extreme. */
export const ILLUSTRATIVE_SPIN = 0.5;
/** The accretion rate, in Eddington units, of a disk drawn where the data give no rate. Chosen for the picture. */
export const ILLUSTRATIVE_MDOT = 0.1;
/** Outer edge of every disk drawn here, in units of the hole's mass. Chosen for the picture: no size is in the data. */
export const DISK_OUTER_M = 40;
/** The temperature the hottest ring of a disk is drawn at, kelvin. A display choice: a big hole's disk is cooler than a small hole's, so it is drawn warmer in colour. */
export const DISPLAY_KELVIN = { supermassive: 5500, stellar: 9000 } as const;
/** Where the view starts when no viewing angle is published, degrees from the spin axis. Chosen to show both the shadow and the disk's brighter side. */
export const DEFAULT_VIEW_DEG = 70;

/**
 * Holes drawn with a disk although the data give no accretion rate: the ones known by the light
 * of infalling gas. The disk is then an illustration, and the text says so.
 */
const ILLUSTRATIVE_DISK: ReadonlySet<string> = new Set(['sgr-a-star', 'm87-star', 'cygnus-x-1', 'v404-cygni', 'grs-1915-105']);

/**
 * Viewing angles chosen here because none is published. Sagittarius A*: plan T09's note on its
 * spin records that the Event Horizon Telescope image disfavours a view from more than 50
 * degrees off the axis, so the view starts inside that.
 */
const CHOSEN_VIEW_DEG: Readonly<Record<string, number>> = { 'sgr-a-star': 30 };

export type DiskChoice = 'published' | 'illustrative' | 'none';
export type SpinChoice = 'published' | 'capped' | 'illustrative';

/** Everything that was decided to turn a table row into a scene, for the texts and the tests. */
export interface Staging {
  readonly spin: number;
  readonly spinChoice: SpinChoice;
  readonly disk: DiskSpec | null;
  readonly diskChoice: DiskChoice;
  /** The companion star on its orbit, or null when there is none or the data do not fix it. */
  readonly companion: StarBody | null;
  /** Period of the companion's orbit in the scene, sim times; 0 without one. */
  readonly companionPeriod: number;
  /** Degrees from the spin axis the view starts at. */
  readonly viewDeg: number;
  readonly viewPublished: boolean;
}

function hole(id: string): KnownHole {
  const h = KNOWN_HOLES.find((x) => x.id === id);
  if (!h) throw new Error(`unknown black hole "${id}"`);
  return h;
}

/** A star's worth of data: enough to draw it and to place its orbit. */
function placeable(c: Companion | undefined): c is Companion & Required<Pick<Companion, 'mass' | 'radius' | 'teff'>> {
  return !!c && !!c.mass && !!c.radius && !!c.teff && (!!c.semiMajorAxis || !!c.period);
}

/** The decisions for one hole. Pure; `buildKnownHole` and the texts both read it, so they cannot disagree. */
export function stagingOf(h: KnownHole): Staging {
  const mass = inSimUnits(h.mass);
  const published = h.spin ? h.spin.value : null;
  const spinChoice: SpinChoice = published === null ? 'illustrative' : published > SPIN_MAX ? 'capped' : 'published';
  const spin = published === null ? ILLUSTRATIVE_SPIN : Math.min(Math.max(published, 0), SPIN_MAX);

  const diskChoice: DiskChoice = h.accretion ? 'published' : ILLUSTRATIVE_DISK.has(h.id) ? 'illustrative' : 'none';
  const displayKelvin = h.kind === 'supermassive' ? DISPLAY_KELVIN.supermassive : DISPLAY_KELVIN.stellar;
  const disk: DiskSpec | null = diskChoice === 'none' ? null : { mdot: h.accretion ? h.accretion.value : ILLUSTRATIVE_MDOT, outer: DISK_OUTER_M, displayKelvin };

  let companion: StarBody | null = null;
  let companionPeriod = 0;
  const c = h.companion;
  if (placeable(c)) {
    const starMass = inSimUnits(c.mass);
    const mu = mass + starMass;
    // The semi-major axis where the source measures it; else from the period by Kepler's third law.
    const a = c.semiMajorAxis ? inSimUnits(c.semiMajorAxis) : semiMajorAxisForPeriod(inSimUnits(c.period!), mu);
    companionPeriod = orbitalPeriod(a, mu);
    const star: StarBody = {
      id: `${h.id}-companion`,
      kind: 'star',
      name: c.name.charAt(0).toUpperCase() + c.name.slice(1),
      mass: starMass,
      pos: [0, 0, 0],
      vel: [0, 0, 0],
      radius: inSimUnits(c.radius),
      teff: c.teff.value,
      // The gas model used if the star is ever torn apart: a choice of this build, as for the star types of plan T09.
      polytrope: 3,
    };
    // In the plane of the hole's equator (an assumption the text states), starting at its
    // farthest point, on the far side of the hole from where the view starts.
    companion = orbiting(star, { mass, pos: [0, 0, 0], vel: [0, 0, 0] }, { a, e: c.eccentricity?.value ?? 0, argPeri: -80 * DEG, meanAnomaly: Math.PI });
  }

  const chosen = CHOSEN_VIEW_DEG[h.id];
  const viewDeg = h.inclination ? h.inclination.value : chosen ?? DEFAULT_VIEW_DEG;
  return { spin, spinChoice, disk, diskChoice, companion, companionPeriod, viewDeg, viewPublished: !!h.inclination };
}

/** The scene of a known black hole. Throws for an id that is not in plan T09's table. */
export function buildKnownHole(id: string): Scene {
  const h = hole(id);
  const s = stagingOf(h);
  const mass = inSimUnits(h.mass);
  // The spin axis is the scene's +z for every hole: its true direction in space is not in the data.
  const body: BlackHoleBody = { id: h.id, kind: 'blackhole', name: h.name, mass, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, s.spin], disk: s.disk };
  const bodies: Body[] = s.companion ? atRest<Body>([body, s.companion]) : [body];
  const distance = (s.disk ? 3 * DISK_OUTER_M : 40) * mass;
  const camera = viewFrom({ target: h.id, distance, polar: s.viewDeg * DEG });
  return sceneOf(h.name, bodies, h.id, camera, defaultView(bodies));
}

/** A number to the given count of significant digits, without trailing zeros. */
function sig(x: number, digits: number): string {
  return String(Number(x.toPrecision(digits)));
}

/** A mass in solar masses as a visitor reads it: "4.3 million", "66 billion", "21.2". */
export function massText(solarMasses: number): string {
  if (solarMasses >= 1e9) return `${sig(solarMasses / 1e9, 2)} billion`;
  if (solarMasses >= 1e6) return `${sig(solarMasses / 1e6, 2)} million`;
  return sig(solarMasses, 3);
}

/** A stretch of sim time as a visitor reads it: "5.6 days", "3.5 years". */
export function durationText(simTime: number): string {
  const days = simTime / DAY;
  if (days < 2 * 365.25) return `${sig(days, days < 10 ? 2 : 3)} days`;
  return `${sig(simTime / YEAR, 3)} years`;
}

function spinText(h: KnownHole, s: Staging): string {
  if (s.spinChoice === 'illustrative') return `Its spin is not measured. The spin of ${ILLUSTRATIVE_SPIN} in this scene is a placeholder chosen for the picture, not a result.`;
  if (s.spinChoice === 'capped') return `The spin in this scene is ${SPIN_MAX}, the most the simulation allows; the published value is a lower limit of ${h.spin!.value}. About that value: ${h.spinNote}`;
  return `The spin in this scene is ${h.spin!.value}, the published value. About that value: ${h.spinNote}`;
}

function diskText(h: KnownHole, s: Staging): string {
  if (s.diskChoice === 'published') return `The disk shines at about ${h.accretion!.value} of the Eddington limit, the published estimate; its size is chosen for the picture.`;
  if (s.diskChoice === 'illustrative') return `The disk is an illustration: a thin disk at ${ILLUSTRATIVE_MDOT} of the Eddington limit, chosen for the picture and not measured.`;
  if (h.kind === 'merger') return 'No disk is drawn: nothing is known of any gas around it.';
  return 'No disk is drawn: no gas is seen falling into this hole.';
}

function companionText(h: KnownHole, s: Staging): string {
  if (s.companion) return `Its companion star goes round on the published orbit, about ${durationText(s.companionPeriod)} a turn, laid in the plane of the hole's equator, which is an assumption.`;
  if (h.companion) return 'Its companion star is not shown: the values read for this build do not fix its orbit and its size.';
  return '';
}

function viewText(s: Staging): string {
  if (s.viewPublished) return `The view starts ${sig(s.viewDeg, 3)} degrees from the spin axis, the published angle at which we see its orbit or its jet, taking the spin to be lined up with that.`;
  return `The view starts ${sig(s.viewDeg, 3)} degrees from the spin axis, a choice: the angle we see it from is not in the data.`;
}

function captionOf(h: KnownHole, s: Staging): string {
  const mass = `About ${massText(inSimUnits(h.mass))} solar masses${s.companion ? ', with its companion star' : ''}.`;
  if (s.spinChoice === 'illustrative') return `${mass} Spin not measured: an illustrative ${ILLUSTRATIVE_SPIN} is used.`;
  if (s.spinChoice === 'capped') return `${mass} Spin at the simulation's limit, ${SPIN_MAX}.`;
  return `${mass} Spin about ${h.spin!.value}.`;
}

function blurbOf(h: KnownHole, s: Staging): string {
  const lead = h.kind === 'merger' ? `${h.blurb} This scene shows the hole that was left, with its estimated mass and spin.` : h.blurb;
  return [lead, spinText(h, s), diskText(h, s), companionText(h, s), viewText(s)].filter((x) => x !== '').join(' ');
}

/**
 * The time warp a scene of this hole starts at. With a companion: one turn of its orbit in
 * about a minute. Without: a body on a circular orbit ten gravitational radii out would go
 * round in about ten seconds, so whatever a visitor throws in can be followed by eye.
 */
function warpOf(h: KnownHole, s: Staging): number {
  if (s.companion) return warpFor(s.companionPeriod, 60);
  const mass = inSimUnits(h.mass);
  return warpFor(orbitalPeriod(10 * mass, mass), 10);
}

/** The scenarios of the 'known' group: one per hole of the table, in the table's order. */
export function knownHoleScenarios(): ScenarioDef[] {
  return KNOWN_HOLES.map((h, index) => {
    const s = stagingOf(h);
    return {
      id: `known-${h.id}`,
      title: h.kind === 'merger' ? `The remnant of ${h.name}` : h.name,
      caption: captionOf(h, s),
      blurb: blurbOf(h, s),
      group: 'known',
      order: 10 + index,
      needs: [],
      warp: warpOf(h, s),
      knownHole: h.id,
      build: () => buildKnownHole(h.id),
    };
  });
}
