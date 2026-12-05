// Laying out a swarm (plan T33): each population's particles drawn from its published
// distributions (specs.ts) with a seeded generator, as positions and velocities relative to the
// host body, in sim units and Float64. Pure: the same spec, count, seed and bodies give the same
// particles everywhere.
//
// The one thing to know before changing anything: orbits are turned into positions by T07's
// Kepler functions (src/physics/orbits/kepler.ts), round the host's mass alone. The particles are
// massless, so the mass that sets their speed is the host's; the other bodies only perturb.
import { basisFromAxis, createRng, type Rng, type Vec3 } from '../contracts/math';
import { elementsFromClassical, elementsFromState, meanFromTrue, stateFromElements } from '../physics/orbits/kepler';
import { AU_SIM, KM_SIM, MPC_SIM, type BeltPopulation, type CuspPopulation, type RingPopulation, type SwarmSpec } from './specs';

/** A body as the sampler needs it: sim units, scene coordinates. */
export interface SampleBody {
  readonly mass: number;
  readonly pos: Vec3;
  readonly vel: Vec3;
}

/** Particles relative to the host: 3 numbers each in `pos` and `vel` (sim units), and the index of each one's population. */
export interface SwarmSample {
  readonly count: number;
  readonly pos: Float64Array;
  readonly vel: Float64Array;
  readonly population: Uint8Array;
}

const TWO_PI = 2 * Math.PI;
const DEG = Math.PI / 180;
/** Obliquity of the ecliptic at J2000, 23.43928 degrees (JPL, "Approximate positions of the planets"). */
const OBLIQUITY = 23.43928 * DEG;

/** A standard normal deviate (Box and Muller 1958). */
export function normal(rng: Rng): number {
  const u = Math.max(rng.next(), 1e-300);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(TWO_PI * rng.next());
}

/** A Gamma(k, 1) deviate, k > 0 (Marsaglia and Tsang 2000, ACM TOMS 26, 363, with the k < 1 boost of their section 6). */
export function gammaDeviate(rng: Rng, k: number): number {
  if (k < 1) return gammaDeviate(rng, k + 1) * Math.pow(Math.max(rng.next(), 1e-300), 1 / k);
  const d = k - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x: number;
    let v: number;
    do {
      x = normal(rng);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = rng.next();
    if (u < 1 - 0.0331 * x * x * x * x) return d * v;
    if (Math.log(Math.max(u, 1e-300)) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

/** A Beta(a, b) deviate as X / (X + Y) of two Gamma deviates. */
export function betaDeviate(rng: Rng, a: number, b: number): number {
  const x = gammaDeviate(rng, a);
  const y = gammaDeviate(rng, b);
  return x + y > 0 ? x / (x + y) : 0.5;
}

/** An inclination from P(i) proportional to sin i exp(-i^2 / 2 sigma^2): a Rayleigh deviate kept with probability sin i / i. */
export function inclinationDeviate(rng: Rng, sigma: number): number {
  for (let tries = 0; tries < 1000; tries++) {
    const i = sigma * Math.sqrt(-2 * Math.log(Math.max(rng.next(), 1e-300)));
    if (i >= Math.PI) continue;
    if (i === 0 || rng.next() < Math.sin(i) / i) return i;
  }
  return 0;
}

/** A deviate of the triangle distribution between lo and hi with its peak at mode. */
export function triangleDeviate(rng: Rng, lo: number, mode: number, hi: number): number {
  const u = rng.next();
  const f = (mode - lo) / (hi - lo);
  return u < f ? lo + Math.sqrt(u * (hi - lo) * (mode - lo)) : hi - Math.sqrt((1 - u) * (hi - lo) * (hi - mode));
}

/** a from aMin to aMax with P(a) proportional to a^power. */
function powerDeviate(rng: Rng, lo: number, hi: number, power: number): number {
  if (!(hi > lo)) return lo;
  const u = rng.next();
  const k = power + 1;
  if (Math.abs(k) < 1e-12) return lo * Math.pow(hi / lo, u);
  return Math.pow(Math.pow(lo, k) + u * (Math.pow(hi, k) - Math.pow(lo, k)), 1 / k);
}

/** A unit vector from a J2000 equatorial right ascension and declination, in the ecliptic frame the scenes use. */
export function eclipticFromEquatorial(raDeg: number, decDeg: number): Vec3 {
  const ra = raDeg * DEG;
  const dec = decDeg * DEG;
  const x = Math.cos(dec) * Math.cos(ra);
  const y = Math.cos(dec) * Math.sin(ra);
  const z = Math.sin(dec);
  const c = Math.cos(OBLIQUITY);
  const s = Math.sin(OBLIQUITY);
  return [x, y * c + z * s, -y * s + z * c];
}

interface Out {
  pos: Float64Array;
  vel: Float64Array;
}

function put(out: Out, k: number, pos: Vec3, vel: Vec3): void {
  out.pos.set(pos, 3 * k);
  out.vel.set(vel, 3 * k);
}

/** The mean longitude of `planet` about `host`, radians. */
function meanLongitude(planet: SampleBody, host: SampleBody): { lambda: number; a: number } {
  const rel: Vec3 = [planet.pos[0] - host.pos[0], planet.pos[1] - host.pos[1], planet.pos[2] - host.pos[2]];
  const rv: Vec3 = [planet.vel[0] - host.vel[0], planet.vel[1] - host.vel[1], planet.vel[2] - host.vel[2]];
  const el = elementsFromState(rel, rv, host.mass + planet.mass);
  return { lambda: el.node + el.argp + meanFromTrue(el.nu, el.e), a: el.p / (1 - el.e * el.e) };
}

/** One belt particle's orbit, or null when the draw falls in a gap or a cut (the caller draws again). */
function beltOrbit(rng: Rng, pop: BeltPopulation, resonant: { lambda: number; a: number } | null): { a: number; e: number; inc: number; node: number; argp: number; mean: number } | null {
  let a = resonant ? resonant.a * Math.pow(pop.resonance!.p / pop.resonance!.q, 2 / 3) / AU_SIM : powerDeviate(rng, pop.aMin, pop.aMax, pop.aPower);
  if (pop.gaps.some(([c, w]) => Math.abs(a - c) < w)) return null;
  let e: number;
  const spec = pop.e;
  if (spec.kind === 'rayleigh-kick') {
    const phase = TWO_PI * rng.next();
    e = Math.hypot(spec.sigma * normal(rng) + spec.kick * Math.cos(phase), spec.sigma * normal(rng) + spec.kick * Math.sin(phase));
  } else if (spec.kind === 'uniform') {
    e = spec.min + rng.next() * Math.max(0, spec.max + spec.slope * (a - spec.aRef) - spec.min);
  } else if (spec.kind === 'gaussian') {
    e = spec.mean + spec.sd * normal(rng);
    if (e < spec.min || e > spec.max) return null;
  } else {
    const q = spec.qMin + rng.next() * (spec.qMax - spec.qMin);
    e = 1 - q / a;
  }
  if (!(e >= 0 && e < 0.95)) return null;
  const inc = inclinationDeviate(rng, pop.inclination.sigmaDeg * DEG);
  const q = a * (1 - e);
  if (pop.qAbove !== undefined && !(q > pop.qAbove)) return null;
  if (pop.apoBelow !== undefined && !(a * (1 + e) < pop.apoBelow)) return null;
  const cut = pop.hotCuts;
  if (cut && ((a < cut.aBelow && inc < cut.iBelowDeg * DEG) || q < cut.qBase - cut.qPerDeg * (inc / DEG))) return null;
  const node = TWO_PI * rng.next();
  const argp = TWO_PI * rng.next();
  let mean = TWO_PI * rng.next();
  if (resonant && pop.resonance) {
    const { p, q: qq, ampMinDeg, ampPeakDeg, ampMaxDeg } = pop.resonance;
    const amp = triangleDeviate(rng, ampMinDeg, ampPeakDeg, ampMaxDeg) * DEG;
    const phi = Math.PI + amp * Math.sin(TWO_PI * rng.next());
    const varpi = node + argp;
    // p lambda - q lambda_planet - (p - q) varpi = phi; each of the p solutions for lambda alike.
    const lambda = (phi + qq * resonant.lambda + (p - qq) * varpi + TWO_PI * Math.floor(rng.next() * p)) / p;
    mean = lambda - varpi;
    a = resonant.a * Math.pow(p / qq, 2 / 3) / AU_SIM;
  }
  return { a, e, inc, node, argp, mean };
}

function sampleBelt(rng: Rng, pop: BeltPopulation, n: number, host: SampleBody, bodies: ReadonlyMap<string, SampleBody>, out: Out, first: number): void {
  const planet = pop.resonance ? bodies.get(pop.resonance.planet) : undefined;
  const resonant = planet ? meanLongitude(planet, host) : null;
  for (let k = 0; k < n; k++) {
    let orbit = null;
    for (let tries = 0; tries < 10000 && !orbit; tries++) orbit = beltOrbit(rng, pop, resonant);
    if (!orbit) throw new Error(`sampleBelt: no orbit of "${pop.name}" passes its cuts`);
    const s = stateFromElements(elementsFromClassical(orbit.a * AU_SIM, orbit.e, orbit.inc, orbit.node, orbit.argp, orbit.mean), host.mass);
    put(out, first + k, s.pos, s.vel);
  }
}

function sampleRing(rng: Rng, pop: RingPopulation, n: number, host: SampleBody, out: Out, first: number): void {
  const [e1, e2] = basisFromAxis(eclipticFromEquatorial(pop.poleRaDeg, pop.poleDecDeg));
  const r0 = pop.innerKm * KM_SIM;
  const r1 = pop.outerKm * KM_SIM;
  for (let k = 0; k < n; k++) {
    // Uniform over the ring's area.
    const r = Math.sqrt(r0 * r0 + rng.next() * (r1 * r1 - r0 * r0));
    const phi = TWO_PI * rng.next();
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    const v = Math.sqrt(host.mass / r);
    put(out, first + k, [r * (c * e1[0] + s * e2[0]), r * (c * e1[1] + s * e2[1]), r * (c * e1[2] + s * e2[2])], [v * (-s * e1[0] + c * e2[0]), v * (-s * e1[1] + c * e2[1]), v * (-s * e1[2] + c * e2[2])]);
  }
}

/**
 * Stars of a cusp round the host hole. Radii from P(r) proportional to r^(2 - gamma) between the
 * limits (density r^-gamma). Speeds from the isotropic distribution function of an unbounded
 * r^-gamma cusp in a point mass's potential Psi = M / r, which Eddington's formula gives as
 * f(E) proportional to E^(gamma - 3/2) (this build's algebra; it is the Bahcall and Wolf 1976
 * solution for gamma = 7/4). At radius r the speed then has P(v) proportional to v^2 (Psi -
 * v^2 / 2)^(gamma - 3/2), so u = v^2 / 2 Psi is Beta(3/2, gamma - 1/2), and the mean of v^2 is
 * 3 Psi / (1 + gamma), as the Jeans equation requires. Directions are isotropic.
 */
function sampleCusp(rng: Rng, pop: CuspPopulation, n: number, host: SampleBody, out: Out, first: number): void {
  const g = pop.gamma;
  if (!(g > 0.5 && g < 3)) throw new Error(`sampleCusp: gamma ${g} has no isotropic distribution here (needs 0.5 < gamma < 3)`);
  const lo = pop.rMinMpc * MPC_SIM;
  const hi = pop.rMaxMpc * MPC_SIM;
  for (let k = 0; k < n; k++) {
    const r = powerDeviate(rng, lo, hi, 2 - g);
    const u = betaDeviate(rng, 1.5, g - 0.5);
    const v = Math.sqrt((2 * host.mass * u) / r);
    const pos = isotropic(rng, r);
    const vel = isotropic(rng, v);
    put(out, first + k, pos, vel);
  }
}

function isotropic(rng: Rng, length: number): Vec3 {
  const z = 2 * rng.next() - 1;
  const phi = TWO_PI * rng.next();
  const s = Math.sqrt(Math.max(0, 1 - z * z));
  return [length * s * Math.cos(phi), length * s * Math.sin(phi), length * z];
}

/** How many particles each population of a spec gets out of `count`: shares rounded, the remainder to the last. */
export function populationCounts(spec: SwarmSpec, count: number): number[] {
  const counts = spec.populations.map((p) => Math.floor(p.share * count));
  const used = counts.reduce((s, x) => s + x, 0);
  if (counts.length > 0) counts[counts.length - 1]! += count - used;
  return counts;
}

/**
 * The particles of a spec, `count` of them, relative to the host (`bodies` by id must hold the
 * host, and the planet of any resonance). Throws when the host is missing.
 */
export function sampleSwarm(spec: SwarmSpec, count: number, bodies: ReadonlyMap<string, SampleBody>, seed = spec.seed): SwarmSample {
  const host = bodies.get(spec.host);
  if (!host) throw new Error(`sampleSwarm: the host "${spec.host}" is not in the scene`);
  const rng = createRng(seed);
  const out: Out = { pos: new Float64Array(3 * count), vel: new Float64Array(3 * count) };
  const population = new Uint8Array(count);
  const counts = populationCounts(spec, count);
  let first = 0;
  spec.populations.forEach((pop, index) => {
    const n = counts[index]!;
    if (pop.kind === 'belt') sampleBelt(rng, pop, n, host, bodies, out, first);
    else if (pop.kind === 'ring') sampleRing(rng, pop, n, host, out, first);
    else sampleCusp(rng, pop, n, host, out, first);
    population.fill(index, first, first + n);
    first += n;
  });
  return { count, pos: out.pos, vel: out.vel, population };
}
