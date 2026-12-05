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
import { add, normalize, scale, type Vec3 } from '../contracts/math';
import { SPIN_MAX, type DiskSpec } from '../contracts/physics';
import { type ScenarioDef } from '../contracts/scenario';
import { type BlackHoleBody, type Body, type Scene, type StarBody } from '../contracts/scene';
import { KNOWN_HOLES } from '../data/blackholes';
import { inSimUnits, type Companion, type KnownHole } from '../data/types';
import { orbitalPeriod, semiMajorAxisForPeriod } from '../physics/orbits';
import { mostBoundReturnTime, tidalRadius } from '../physics/tidal/index';
import { parabolicApproach } from '../sph/orbits';
import { DAY, DEG, YEAR, atRest, defaultView, orbiting, sceneOf, viewFrom, warpFor } from './helpers';
import { SGR_A_SKY, aimThroughField, lookingAlong } from './sky';

/** The spin given to a hole whose spin nobody has measured. A placeholder: half way, so the picture shows what spin does without claiming an extreme. */
export const ILLUSTRATIVE_SPIN = 0.5;
/** The accretion rate, in Eddington units, of a disk drawn where the data give no rate. Chosen for the picture. */
export const ILLUSTRATIVE_MDOT = 0.1;
/** Outer edge of every disk drawn here, in units of the hole's mass. Chosen for the picture: no size is in the data. */
export const DISK_OUTER_M = 40;
/**
 * The temperature the hottest ring of a disk is drawn at, kelvin. A display choice: a big hole's
 * disk is cooler than a small hole's, so it is drawn a little warmer in colour than a stellar
 * hole's, but not so warm that it reads as brown. In a thin disk out to 40 M (spin 0.5) the
 * drawn temperature falls to about 0.62 of the peak at 20 M and 0.39 at the edge (measured with
 * T03's `displayTemperature`), so 8,000 K puts the outer half between about 3,100 and 5,000 K,
 * orange to pale yellow; 5,500 K put it at 2,200 to 3,400 K, which at the lens pass's exposure
 * reads as brown (T04 Rev 2). True colour is unaffected: it is the physical temperature.
 */
export const DISPLAY_KELVIN = { supermassive: 8000, stellar: 9000 } as const;
/** Where the view starts when no viewing angle is published, degrees from the spin axis. Chosen to show both the shadow and the disk's brighter side. */
export const DEFAULT_VIEW_DEG = 70;

/**
 * Holes drawn with a disk although the data give no accretion rate: the ones known by the light
 * of infalling gas. The disk is then an illustration, and the text says so.
 */
const ILLUSTRATIVE_DISK: ReadonlySet<string> = new Set(['m87-star', 'cygnus-x-1', 'v404-cygni', 'grs-1915-105', 'a0620-00', 'lmc-x-3', 'm33-x-7', 'ngc-4258', 'm31-star', 'oj-287']);

/** Holes the data call dormant: no infalling gas is seen. Others without a disk simply have none on record. */
const DORMANT: ReadonlySet<string> = new Set(['gaia-bh1', 'gaia-bh2', 'gaia-bh3']);

/**
 * Holes fed so slowly that a thin disk, the only kind this build draws, would be far too faint to
 * see (QA rev, 2026-12-05). Sagittarius A* gives out about a billionth of its Eddington luminosity
 * and takes in between about 2e-9 and 2e-7 solar masses a year near the hole (Marrone et al. 2007,
 * ApJ 654, L57; Event Horizon Telescope Collaboration 2022, paper V; both quoted from memory, not
 * re-read for this build). Its Eddington rate is about 0.1 solar masses a year (L_Edd / 0.1 c^2 for
 * 4.3 million solar masses), so it is fed at about a millionth of the 0.1 Eddington the drawn disks
 * get. Its gas is a hot, thick, faint flow, and the ring in its picture is that flow's radio light;
 * a thin disk's light is in proportion to its feeding, so one fed that slowly would be a millionth
 * as bright, below black at any exposure that shows the stars. So no disk is drawn.
 */
const FAINT_FLOW: ReadonlySet<string> = new Set(['sgr-a-star']);

/**
 * Holes seen from the Earth's direction: the camera stands between us and the hole, so the stars
 * behind it are those around it on our sky. Sagittarius A* is the one whose place on the sky is in
 * this file (`SGR_A_SKY`), and the one whose background, the star clouds of Sagittarius, is the
 * richest there is.
 */
const FROM_EARTH: Readonly<Record<string, Vec3>> = { 'sgr-a-star': SGR_A_SKY.sim };

/**
 * Where the star of a tidal disruption event starts, in its tidal radii from the hole: the value
 * of T23's `START_TIDAL_RADII`, just outside the 3 tidal radii at which the disruption system
 * (`WATCH_RADII` in src/sim/systems/tde/system.ts) starts to watch a star, so the encounter is seen from its start.
 */
export const TDE_START_TIDAL_RADII = 3.3;
/** Camera distance of a disruption scene, in the star's tidal radii: T23's choice for its beta = 1 scene, far enough that the stream stays in view. */
export const TDE_VIEW_TIDAL_RADII = 80;
/** The camera's angle from the orbit's axis in a disruption scene, degrees: looking down on the orbit, as T23's beta = 1 scene does (0.3 radians). */
export const TDE_VIEW_DEG = 0.3 / DEG;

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
  /** The companion (a star, or a second hole for OJ 287) on its orbit, or null when there is none or the data do not fix it. */
  readonly companion: StarBody | BlackHoleBody | null;
  /** Period of the companion's orbit in the scene, sim times; 0 without one. */
  readonly companionPeriod: number;
  /** For a tidal disruption event, the star on its way in on the fitted orbit; else null. */
  readonly disrupted: StarBody | null;
  /** The tidal radius of that star, sim lengths; 0 without one. */
  readonly tidalRadius: number;
  /** The closest approach of that star's orbit as found on the hole's geodesics (a Kerr-Schild radius), sim lengths; 0 without one. */
  readonly periapsis: number;
  /** Degrees from the spin axis the view starts at. */
  readonly viewDeg: number;
  readonly viewPublished: boolean;
  /** Distance of the camera from the hole, sim lengths. */
  readonly cameraDistance: number;
  /** The camera's direction from the hole, as `viewFrom` takes it: polar angle from the scene's +z and azimuth, radians. */
  readonly cameraPolar: number;
  readonly cameraAzimuth: number;
  /** Unit vector of the spin axis in the scene: +z, except for a hole seen from the Earth's direction. */
  readonly axis: Vec3;
  /** The star field the camera looks through, when it was aimed at one; else null. */
  readonly field: string | null;
}

/** The azimuth every view had before the QA rev: from the -y side, +x to the right. Companion orbits are placed relative to it. */
const HOME_AZIMUTH = -Math.PI / 2;

/**
 * A spin axis `angle` radians from the direction back towards the camera (`-sight`), leaning
 * towards the scene's +z: the hole is then seen `angle` off its axis, from the side its north is on.
 */
function axisSeenAt(sight: Vec3, angle: number): Vec3 {
  const back = scale(sight, -1);
  // The part of +z at right angles to the line of sight; +x if the sight is along z.
  let lean = sub3([0, 0, 1], scale(back, back[2]));
  if (Math.hypot(lean[0], lean[1], lean[2]) < 1e-9) lean = [1, 0, 0];
  return normalize(add(scale(back, Math.cos(angle)), scale(normalize(lean), Math.sin(angle))));
}

const sub3 = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

function hole(id: string): KnownHole {
  const h = KNOWN_HOLES.find((x) => x.id === id);
  if (!h) throw new Error(`unknown black hole "${id}"`);
  return h;
}

/** A companion's worth of data: enough to draw it and to place its orbit. A star needs a size and a temperature; a second hole only its mass. */
function placeable(c: Companion | undefined): c is Companion & Required<Pick<Companion, 'mass'>> {
  if (!c || !c.mass || !(c.semiMajorAxis || c.period)) return false;
  return c.kind === 'blackhole' || (!!c.radius && !!c.teff);
}

/** The period of a companion's orbit at the source, sim times: a period seen from the Earth is shortened by one plus the redshift. */
function sourcePeriod(h: KnownHole, c: Companion): number {
  const p = inSimUnits(c.period!);
  return c.periodIsObserved && h.redshift ? p / (1 + h.redshift.value) : p;
}

/** The decisions for one hole. Pure; `buildKnownHole` and the texts both read it, so they cannot disagree. */
export function stagingOf(h: KnownHole): Staging {
  const mass = inSimUnits(h.mass);
  const published = h.spin ? h.spin.value : null;
  const spinChoice: SpinChoice = published === null ? 'illustrative' : published > SPIN_MAX ? 'capped' : 'published';
  const spin = published === null ? ILLUSTRATIVE_SPIN : Math.min(Math.max(published, 0), SPIN_MAX);

  const diskChoice: DiskChoice = h.accretion && !FAINT_FLOW.has(h.id) ? 'published' : ILLUSTRATIVE_DISK.has(h.id) ? 'illustrative' : 'none';
  const displayKelvin = h.kind === 'supermassive' ? DISPLAY_KELVIN.supermassive : DISPLAY_KELVIN.stellar;
  const disk: DiskSpec | null = diskChoice === 'none' ? null : { mdot: h.accretion ? h.accretion.value : ILLUSTRATIVE_MDOT, outer: DISK_OUTER_M, displayKelvin };

  // Where the view stands. Seen from the Earth's direction for a hole in `FROM_EARTH`, with the
  // spin axis turned to be the chosen angle off the line of sight; through a rich star field for
  // a hole with no disk (the azimuth is free: the data give only the angle from the axis); from
  // the -y side otherwise.
  const chosen = CHOSEN_VIEW_DEG[h.id];
  const disrupting = !!h.disruption;
  const viewDeg = disrupting ? TDE_VIEW_DEG : h.inclination ? h.inclination.value : chosen ?? DEFAULT_VIEW_DEG;
  const sight = FROM_EARTH[h.id];
  let axis: Vec3 = [0, 0, 1];
  let cameraPolar = viewDeg * DEG;
  let cameraAzimuth = HOME_AZIMUTH;
  let field: string | null = null;
  if (sight && !disrupting) {
    axis = axisSeenAt(sight, viewDeg * DEG);
    const look = lookingAlong(sight);
    cameraPolar = look.polar;
    cameraAzimuth = look.azimuth;
    field = SGR_A_SKY.name;
  } else if (diskChoice === 'none' && !disrupting) {
    const aim = aimThroughField(cameraPolar);
    cameraAzimuth = aim.azimuth;
    field = aim.field.name;
  }

  let companion: StarBody | BlackHoleBody | null = null;
  let companionPeriod = 0;
  const c = h.companion;
  if (placeable(c)) {
    const partnerMass = inSimUnits(c.mass);
    const mu = mass + partnerMass;
    // The semi-major axis where the source measures it; else from the period by Kepler's third law.
    const a = c.semiMajorAxis ? inSimUnits(c.semiMajorAxis) : semiMajorAxisForPeriod(sourcePeriod(h, c), mu);
    companionPeriod = orbitalPeriod(a, mu);
    const base = { id: `${h.id}-companion`, name: c.name.charAt(0).toUpperCase() + c.name.slice(1), mass: partnerMass, pos: [0, 0, 0], vel: [0, 0, 0] } as const;
    const partner: StarBody | BlackHoleBody =
      c.kind === 'blackhole'
        ? // A second hole: its spin is not in the data and it is given none; no disk of its own.
          { ...base, kind: 'blackhole', chi: [0, 0, 0], disk: null }
        : {
            ...base,
            kind: 'star',
            radius: inSimUnits(c.radius!),
            teff: c.teff!.value,
            // The gas model used if the star is ever torn apart: a choice of this build, as for the star types of plan T09.
            polytrope: 3,
          };
    // In the plane of the hole's equator (an assumption the text states), starting at its
    // farthest point, on the far side of the hole from where the view starts.
    // Turned with the view, so the companion keeps its place relative to the camera.
    companion = orbiting(partner, { mass, pos: [0, 0, 0], vel: [0, 0, 0] }, { a, e: c.eccentricity?.value ?? 0, argPeri: -80 * DEG + (cameraAzimuth - HOME_AZIMUTH), meanAnomaly: Math.PI });
  }

  // A tidal disruption event: the star on the fitted orbit, falling from far away (energy at
  // infinity zero, as the fits assume) to pass at its tidal radius over beta. Found on the hole's
  // own geodesics by T22's `parabolicApproach`, as plan T23's disruption scenes are, in the plane
  // of the hole's equator and going round with its spin: the orbit's tilt is not in the data.
  let disrupted: StarBody | null = null;
  let rt = 0;
  let periapsis = 0;
  const d = h.disruption;
  if (d) {
    const starMass = inSimUnits(d.starMass);
    const starRadius = inSimUnits(d.starRadius);
    rt = tidalRadius(mass, starMass, starRadius);
    const r0 = Math.max(TDE_START_TIDAL_RADII * rt, 12 * mass);
    const state = parabolicApproach({ mass, chi: [0, 0, spin], pos: [0, 0, 0], vel: [0, 0, 0] }, r0, rt / d.beta.value);
    if (!state) throw new Error(`no orbit for the star of "${h.id}"`);
    periapsis = state.periapsis;
    disrupted = {
      id: `${h.id}-star`,
      kind: 'star',
      name: `The star of ${h.name}`,
      mass: starMass,
      pos: state.pos,
      vel: state.vel,
      radius: starRadius,
      teff: d.starTeff.value,
      polytrope: d.polytrope,
    };
  }

  const cameraDistance = disrupted ? TDE_VIEW_TIDAL_RADII * rt : (disk ? 3 * DISK_OUTER_M : 40) * mass;
  return { spin, spinChoice, disk, diskChoice, companion, companionPeriod, disrupted, tidalRadius: rt, periapsis, viewDeg, viewPublished: !disrupted && !!h.inclination, cameraDistance, cameraPolar, cameraAzimuth, axis, field };
}

/** The scene of a known black hole. Throws for an id that is not in plan T09's table. */
export function buildKnownHole(id: string): Scene {
  const h = hole(id);
  const s = stagingOf(h);
  const mass = inSimUnits(h.mass);
  // The spin axis is the scene's +z (its true direction in space is not in the data), except for
  // a hole seen from the Earth's direction, whose axis is turned to the chosen angle off our line of sight.
  const chi: Vec3 = s.axis[0] === 0 && s.axis[1] === 0 ? [0, 0, s.spin] : scale(s.axis, s.spin);
  const body: BlackHoleBody = { id: h.id, kind: 'blackhole', name: h.name, mass, pos: [0, 0, 0], vel: [0, 0, 0], chi, disk: s.disk };
  // The disrupted star is far lighter than the hole and starts on the hole's geodesic: the hole stays at rest.
  const bodies: Body[] = s.companion ? atRest<Body>([body, s.companion]) : s.disrupted ? [body, s.disrupted] : [body];
  const camera = viewFrom({ target: h.id, distance: s.cameraDistance, polar: s.cameraPolar, azimuth: s.cameraAzimuth });
  // As plan T23's disruption scenes: no orbit paths or trails, which the stream would hide behind.
  const view = s.disrupted ? defaultView(bodies, { orbitPaths: false, trails: false }) : defaultView(bodies);
  return sceneOf(h.name, bodies, h.id, camera, view);
}

/** A number to the given count of significant digits, without trailing zeros. */
function sig(x: number, digits: number): string {
  return String(Number(x.toPrecision(digits)));
}

/** Thousands separated by commas: "8,200". */
function grouped(text: string): string {
  return text.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** A mass in solar masses as a visitor reads it: "4.3 million", "66 billion", "21.2", "8,200". */
export function massText(solarMasses: number): string {
  if (solarMasses >= 1e9) return `${sig(solarMasses / 1e9, 2)} billion`;
  if (solarMasses >= 1e6) return `${sig(solarMasses / 1e6, 2)} million`;
  return grouped(sig(solarMasses, 3));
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
  if (FAINT_FLOW.has(h.id)) {
    return 'No disk is drawn. The gas falling into this hole is a hot, thick, faint flow, fed at about a millionth of the rate the disks drawn here get; this build draws only thin disks, and one fed that slowly would be far too faint to show. The ring in the Event Horizon Telescope\'s picture is that faint flow\'s radio light, bent round the shadow.';
  }
  if (s.diskChoice === 'published') return `The disk shines at about ${h.accretion!.value} of the Eddington limit, the published estimate; its size is chosen for the picture.`;
  if (s.diskChoice === 'illustrative') return `The disk is an illustration: a thin disk at ${ILLUSTRATIVE_MDOT} of the Eddington limit, chosen for the picture and not measured.`;
  if (s.disrupted) return 'No disk is drawn at the start: whatever disk forms is made of the star.';
  if (h.kind === 'merger') return 'No disk is drawn: nothing is known of any gas around it.';
  if (DORMANT.has(h.id)) return 'No disk is drawn: no gas is seen falling into this hole.';
  return 'No disk is drawn: the sources read for this build record no disk of gas around this hole.';
}

function companionText(h: KnownHole, s: Staging): string {
  const c = h.companion;
  if (s.companion && c?.kind === 'blackhole') {
    const frame = c.periodIsObserved ? ' at the source (the period seen from the Earth is longer, stretched by the expansion of the universe)' : '';
    return `The smaller black hole goes round on the model's orbit, about ${durationText(s.companionPeriod)} a turn${frame}, laid in the plane of the larger hole's equator, which is an assumption. Its spin is not in the data and it is given none.`;
  }
  if (s.companion) {
    const circular = c?.eccentricity ? '' : ' The orbit is taken as a circle: no eccentricity was read.';
    return `Its companion star goes round on the published orbit, about ${durationText(s.companionPeriod)} a turn, laid in the plane of the hole's equator, which is an assumption.${circular}`;
  }
  if (c) return 'Its companion star is not shown: the values read for this build do not fix its orbit and its size.';
  return '';
}

function disruptionText(h: KnownHole, s: Staging): string {
  const d = h.disruption;
  if (!d || !s.disrupted) return '';
  return [
    `The star, of ${sig(d.starMass.value, 2)} solar masses as the fit gives, falls in from far away and passes the hole at its tidal radius divided by ${d.beta.value}, the fitted penetration factor, in the plane of the hole's equator (an assumption).`,
    `Its size, ${sig(d.starRadius.value, 3)} solar radii, is that of an ordinary star of about that mass, an assumption: the fit does not print the size it used.`,
    'The disruption needs the fluid; without it the star stays a point.',
  ].join(' ');
}

function viewText(s: Staging): string {
  if (s.field === SGR_A_SKY.name) {
    return `The view looks at it from the Earth's direction, so the stars behind it are the ones round it on our sky, the star clouds of Sagittarius (in truth those stars are far nearer to us than the hole). Its spin axis is set ${sig(s.viewDeg, 3)} degrees from that line of sight, a choice inside the 50 degrees the Event Horizon Telescope's picture allows.`;
  }
  const through = s.field ? ` The camera looks through the stars of ${s.field} on our sky, so that the hole's bending of their light shows: the direction round the axis is not in the data.` : '';
  if (s.disrupted) return `The view starts ${sig(s.viewDeg, 3)} degrees from the spin axis and far out, looking down on the orbit so the stream stays in view: a choice.`;
  if (s.viewPublished) return `The view starts ${sig(s.viewDeg, 3)} degrees from the spin axis, the published angle at which we see its orbit or its jet, taking the spin to be lined up with that.${through}`;
  return `The view starts ${sig(s.viewDeg, 3)} degrees from the spin axis, a choice: the angle we see it from is not in the data.${through}`;
}

function captionOf(h: KnownHole, s: Staging): string {
  const about = h.mass.status === 'lower-limit' ? 'At least about' : 'About';
  const withWhat = s.companion ? (s.companion.kind === 'blackhole' ? ', with the second black hole of the model' : ', with its companion star') : s.disrupted ? ', with the star it tore apart' : '';
  const mass = `${about} ${massText(inSimUnits(h.mass))} solar masses${withWhat}.`;
  if (s.spinChoice === 'illustrative') return `${mass} Spin not measured: an illustrative ${ILLUSTRATIVE_SPIN} is used.`;
  if (s.spinChoice === 'capped') return `${mass} Spin at the simulation's limit, ${SPIN_MAX}.`;
  return `${mass} Spin about ${h.spin!.value}.`;
}

function blurbOf(h: KnownHole, s: Staging): string {
  const inspiral = h.id === 'gw150914' ? ' The last orbits before the merger are a scene of their own, among the merging pairs.' : '';
  const lead = h.kind === 'merger' ? `${h.blurb} This scene shows the hole that was left, with its estimated mass and spin.${inspiral}` : h.blurb;
  const least = h.mass.status === 'lower-limit' ? `The scene uses the least mass the measurement allows, ${massText(inSimUnits(h.mass))} solar masses.` : '';
  return [lead, least, spinText(h, s), diskText(h, s), companionText(h, s), disruptionText(h, s), viewText(s)].filter((x) => x !== '').join(' ');
}

/**
 * The time warp a scene of this hole starts at. With a companion: one turn of its orbit in
 * about a minute. A disruption: three times the return of the most bound gas in about two
 * minutes, as plan T23's scenes. Otherwise: a body on a circular orbit ten gravitational radii
 * out would go round in about ten seconds, so whatever a visitor throws in can be followed by eye.
 */
function warpOf(h: KnownHole, s: Staging): number {
  if (s.companion) return warpFor(s.companionPeriod, 60);
  const mass = inSimUnits(h.mass);
  if (s.disrupted) return warpFor(3 * mostBoundReturnTime(mass, s.disrupted.mass, s.disrupted.radius), 120);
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
      // A disruption scene needs the fluid's system; the catalog opens the plain hole without it.
      needs: s.disrupted ? ['tde'] : [],
      warp: warpOf(h, s),
      knownHole: h.id,
      build: () => buildKnownHole(h.id),
    };
  });
}
