// What each swarm is made of (plan T33): which body it surrounds, its length unit, how many
// particles each quality tier gets, and its populations as published distribution parameters,
// with the source of every number beside it. Plain data, so a spec could travel in a scene's
// JSON once the scene contract carries one (contract change request, plan T33).
//
// The one thing to know before changing anything: a spec is found by its marker, a body id that
// only its own scenario's scene contains (`swarmSpecFor`). The marker and the host are body ids
// the scenarios in scenarios.ts must use; tests/swarm/scenarios.test.ts holds them together.
import { type QualityTier } from '../contracts/render';
import { AU_M, PARSEC_M, SIM_LENGTH_M } from '../contracts/units';

/** One astronomical unit, one Saturn radius and one milliparsec in sim lengths. */
export const AU_SIM = AU_M / SIM_LENGTH_M;
/** Saturn's equatorial radius, 60,268 km (JPL planetary physical parameters, after Archinal et al. 2018). */
export const SATURN_RADIUS_SIM = 6.0268e7 / SIM_LENGTH_M;
export const MPC_SIM = (1e-3 * PARSEC_M) / SIM_LENGTH_M;
/** One kilometre in sim lengths. */
export const KM_SIM = 1e3 / SIM_LENGTH_M;

/** How a population is drawn. Linear radiance multipliers and a point size in device pixels. */
export interface SwarmLook {
  /** Linear RGB, about 0.1 to 3: what one point adds to the scene's HDR picture at its centre. */
  readonly colour: readonly [number, number, number];
  /** Radius of a point in CSS pixels. */
  readonly sizePx: number;
}

/** Inclination drawn from P(i) proportional to sin i exp(-i^2 / 2 sigma^2) (the CFEPS form). */
export interface Inclination {
  readonly sigmaDeg: number;
}

/** A belt of orbits round the host, from distributions of the elements. Distances in au. */
export interface BeltPopulation {
  readonly kind: 'belt';
  readonly name: string;
  /** Share of the swarm's particles. The shares of a spec add up to 1. */
  readonly share: number;
  readonly look: SwarmLook;
  /** Semi-major axis from aMin to aMax with P(a) proportional to a^aPower (0: uniform). */
  readonly aMin: number;
  readonly aMax: number;
  readonly aPower: number;
  /** Ranges of a left empty: [centre, half width] in au (the Kirkwood gaps). */
  readonly gaps: readonly (readonly [number, number])[];
  readonly e:
    /** Malhotra and Wang (2017) Model 1: a Rayleigh-distributed vector of width sigma plus a vector of fixed length kick, random phases. */
    | { readonly kind: 'rayleigh-kick'; readonly sigma: number; readonly kick: number }
    /** Uniform from min to max + slope (a - aRef). */
    | { readonly kind: 'uniform'; readonly min: number; readonly max: number; readonly slope: number; readonly aRef: number }
    /** Gaussian, clipped to [min, max]. */
    | { readonly kind: 'gaussian'; readonly mean: number; readonly sd: number; readonly min: number; readonly max: number }
    /** From a pericentre distance uniform in [qMin, qMax] au. */
    | { readonly kind: 'pericentre'; readonly qMin: number; readonly qMax: number };
  readonly inclination: Inclination;
  /** Keep only orbits with pericentre above and apocentre below these, au (absent: no cut). */
  readonly qAbove?: number;
  readonly apoBelow?: number;
  /** CFEPS hot-component cuts: drop a < aBelow with i < iBelowDeg; drop q < base - perDeg * i(deg). */
  readonly hotCuts?: { readonly aBelow: number; readonly iBelowDeg: number; readonly qBase: number; readonly qPerDeg: number };
  /**
   * A mean-motion resonance with a planet (p:q, the particle making q orbits while the planet
   * makes p): the resonant angle p lambda - q lambda_planet - (p - q) varpi is placed at 180
   * degrees plus a libration of amplitude drawn from a triangle between ampMin and ampMax,
   * peaking at ampPeak (degrees). a is then the resonance's.
   */
  readonly resonance?: { readonly planet: string; readonly p: number; readonly q: number; readonly ampMinDeg: number; readonly ampPeakDeg: number; readonly ampMaxDeg: number };
}

/** Rings of circular orbits in the host's equator. Radii in km. */
export interface RingPopulation {
  readonly kind: 'ring';
  readonly name: string;
  readonly share: number;
  readonly look: SwarmLook;
  readonly innerKm: number;
  readonly outerKm: number;
  /** The host's north pole, right ascension and declination in the J2000 equatorial frame, degrees. */
  readonly poleRaDeg: number;
  readonly poleDecDeg: number;
}

/**
 * Stars round a hole in a power-law cusp, density proportional to r^-gamma between rMin and
 * rMax (milliparsecs), with the isotropic velocities of that cusp in the hole's potential.
 */
export interface CuspPopulation {
  readonly kind: 'cusp';
  readonly name: string;
  readonly share: number;
  readonly look: SwarmLook;
  readonly gamma: number;
  readonly rMinMpc: number;
  readonly rMaxMpc: number;
}

export type SwarmPopulation = BeltPopulation | RingPopulation | CuspPopulation;

export interface SwarmSpec {
  readonly id: string;
  /** The scenario whose scene carries the marker. */
  readonly scenarioId: string;
  /** A body id only that scene has: the swarm appears when a snapshot contains it. */
  readonly marker: string;
  /** The body the swarm's orbits are about, and the anchor of its coordinates. */
  readonly host: string;
  /** The swarm's length unit, sim lengths. */
  readonly unit: number;
  readonly seed: number;
  /** Particles at each tier: powers of two times 256. */
  readonly counts: Readonly<Record<QualityTier, number>>;
  readonly populations: readonly SwarmPopulation[];
}

/** Particle counts: thousands on a phone, tens of thousands on a desktop GPU. */
export const SWARM_COUNTS: Readonly<Record<QualityTier, number>> = { phone: 4096, laptop: 8192, desktop: 16384, ultra: 32768 };

const ASTEROID: SwarmLook = { colour: [0.42, 0.36, 0.3], sizePx: 1.1 };
const KBO: SwarmLook = { colour: [0.3, 0.31, 0.36], sizePx: 1.1 };

/**
 * The main asteroid belt. Edges and gaps: Malhotra and Wang (2017, MNRAS 465, 4381,
 * arXiv:1611.05826, section 2) bound the belt by the 4:1 (2.06 au) and 2:1 (3.27 au) resonances
 * with Jupiter and split it at the 3:1 (2.5 au) and 5:2 (2.82 au); the 7:3 at 2.96 au is from
 * Kepler's third law with Jupiter at 5.2026 au (this build's arithmetic). The gaps' half widths
 * (0.03, 0.02, 0.015 au) are illustrative, not measured. Eccentricity: their Table 1, Model 1
 * for H <= 15, sigma 0.0786 and kick 0.101. Pericentre above 1.66 au and apocentre below 4.61 au:
 * the main-belt selection of Terai and Itoh (2011, PASJ 63, 335, section 5.1.2). Inclination:
 * no fitted width was found; 7 degrees is UNVERIFIED, chosen so the distribution falls off by
 * about 15 degrees, where Terai and Itoh (section 2.1) say the known distribution drops
 * steeply. a is drawn uniformly: the real belt is not uniform in a.
 */
export const ASTEROID_BELT: BeltPopulation = {
  kind: 'belt',
  name: 'Main asteroid belt',
  share: 1,
  look: ASTEROID,
  aMin: 2.06,
  aMax: 3.27,
  aPower: 0,
  gaps: [[2.5, 0.03], [2.82, 0.02], [2.96, 0.015]],
  e: { kind: 'rayleigh-kick', sigma: 0.0786, kick: 0.101 },
  inclination: { sigmaDeg: 7 },
  qAbove: 1.66,
  apoBelow: 4.61,
};

/**
 * The Kuiper belt as the CFEPS model of Petit et al. (2011, AJ 142, 131, arXiv:1108.4836,
 * appendix A and section 5.1.2), with inclinations measured from the ecliptic rather than the
 * invariable plane (about 1.6 degrees apart). Shares among the classical components are their
 * fractions at H_g <= 8 (hot 0.51, stirred 0.38, kernel 0.11), scaled to 0.8 of the swarm;
 * plutinos take the rest, about the tenth of the classical belt Gladman et al. (2012, AJ 144, 23,
 * arXiv:1205.7065, section 5) find, rounded up so they show.
 */
export const KUIPER_HOT: BeltPopulation = {
  kind: 'belt', name: 'Kuiper belt, hot classical', share: 0.8 * 0.51, look: KBO,
  aMin: 40, aMax: 47, aPower: -2.5, gaps: [],
  e: { kind: 'pericentre', qMin: 35, qMax: 40 },
  inclination: { sigmaDeg: 16 },
  hotCuts: { aBelow: 42.4, iBelowDeg: 12, qBase: 38, qPerDeg: 0.2 },
};
export const KUIPER_STIRRED: BeltPopulation = {
  kind: 'belt', name: 'Kuiper belt, cold classical', share: 0.8 * 0.38, look: KBO,
  aMin: 42.4, aMax: 47, aPower: -2.5, gaps: [],
  e: { kind: 'uniform', min: 0.01, max: 0.04, slope: 0.032, aRef: 42 },
  inclination: { sigmaDeg: 2.6 },
};
export const KUIPER_KERNEL: BeltPopulation = {
  kind: 'belt', name: 'Kuiper belt, kernel', share: 0.8 * 0.11, look: KBO,
  aMin: 43.8, aMax: 44.4, aPower: 0, gaps: [],
  e: { kind: 'uniform', min: 0.03, max: 0.08, slope: 0, aRef: 44 },
  inclination: { sigmaDeg: 2.6 },
};
/**
 * Plutinos in the 3:2 resonance with Neptune at 39.4 au: Gladman et al. (2012), Table 3 (e
 * Gaussian, centre 0.18, width 0.06), section 4.1 (sigma_i 16 degrees) and the libration
 * amplitudes, a triangle from 20 to 130 degrees peaking at 95.
 */
export const PLUTINOS: BeltPopulation = {
  kind: 'belt', name: 'Plutinos', share: 0.2, look: { colour: [0.34, 0.3, 0.33], sizePx: 1.1 },
  aMin: 39.4, aMax: 39.4, aPower: 0, gaps: [],
  e: { kind: 'gaussian', mean: 0.18, sd: 0.06, min: 0.02, max: 0.34 },
  inclination: { sigmaDeg: 16 },
  resonance: { planet: 'neptune', p: 3, q: 2, ampMinDeg: 20, ampPeakDeg: 95, ampMaxDeg: 130 },
};

/**
 * Saturn's main rings, radii from the PDS Ring-Moon Systems Node's "Vital statistics for
 * Saturn's rings" (C 74,491 to 91,975 km; B 91,975 to 117,570; A 122,050 to 136,770). The
 * shares stand for how much there is to see, not for measured masses or optical depths. The
 * pole: NASA's Saturn fact sheet (NSSDC), right ascension 40.589 and declination 83.537 degrees
 * at J2000.
 */
const SATURN_POLE = { poleRaDeg: 40.589, poleDecDeg: 83.537 } as const;
export const RING_C: RingPopulation = { kind: 'ring', name: 'C ring', share: 0.15, look: { colour: [0.2, 0.19, 0.17], sizePx: 1 }, innerKm: 74491, outerKm: 91975, ...SATURN_POLE };
export const RING_B: RingPopulation = { kind: 'ring', name: 'B ring', share: 0.55, look: { colour: [0.55, 0.5, 0.42], sizePx: 1.1 }, innerKm: 91975, outerKm: 117570, ...SATURN_POLE };
export const RING_A: RingPopulation = { kind: 'ring', name: 'A ring', share: 0.3, look: { colour: [0.42, 0.39, 0.34], sizePx: 1.1 }, innerKm: 122050, outerKm: 136770, ...SATURN_POLE };

/**
 * Stars round Omega Centauri's hole: a Bahcall and Wolf (1976) cusp, density r^-7/4, from 2 to
 * 50 milliparsecs, inside the hole's sphere of influence, where the fast stars of Haberle et
 * al. (2024) are seen. Three colours stand for the cluster's old stars: cool giants, Sun-like
 * stars and a few hot ones; their shares are illustrative.
 */
const cusp = (name: string, share: number, colour: readonly [number, number, number]): CuspPopulation => ({
  kind: 'cusp', name, share, look: { colour, sizePx: 1.3 }, gamma: 1.75, rMinMpc: 2, rMaxMpc: 50,
});
export const CLUSTER_POPULATIONS: readonly CuspPopulation[] = [
  cusp('Cool stars', 0.55, [1.6, 0.95, 0.55]),
  cusp('Sun-like stars', 0.4, [1.3, 1.2, 1.05]),
  cusp('Hot stars', 0.05, [0.9, 1.1, 1.8]),
];

/** Omega Centauri's hole: Haberle et al. (2024, Nature, arXiv:2405.06015): best-matching models 39,000 to 47,000 solar masses, at least 8,200. */
export const OMEGA_CEN_HOLE_MASS = 4e4;

export const SWARM_SPECS: readonly SwarmSpec[] = [
  { id: 'asteroid-belt', scenarioId: 'swarm-asteroid-belt', marker: 'belt-hole', host: 'sun', unit: AU_SIM, seed: 3301, counts: SWARM_COUNTS, populations: [ASTEROID_BELT] },
  { id: 'kuiper-belt', scenarioId: 'swarm-kuiper-belt', marker: 'kuiper-rake-hole', host: 'sun', unit: AU_SIM, seed: 3302, counts: SWARM_COUNTS, populations: [KUIPER_HOT, KUIPER_STIRRED, KUIPER_KERNEL, PLUTINOS] },
  { id: 'saturn-rings', scenarioId: 'swarm-saturn-rings', marker: 'ring-hole', host: 'saturn', unit: SATURN_RADIUS_SIM, seed: 3303, counts: SWARM_COUNTS, populations: [RING_C, RING_B, RING_A] },
  { id: 'omega-cen', scenarioId: 'swarm-omega-cen', marker: 'omega-cen-hole', host: 'omega-cen-hole', unit: MPC_SIM, seed: 3304, counts: SWARM_COUNTS, populations: CLUSTER_POPULATIONS },
];

/** The spec whose marker is among these body ids, or null. */
export function swarmSpecFor(meta: readonly { readonly id: string }[]): SwarmSpec | null {
  for (const spec of SWARM_SPECS) if (meta.some((m) => m.id === spec.marker)) return spec;
  return null;
}
