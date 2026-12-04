// A star or a gas cloud as a set of equal-mass particles for the fluid to start from
// (architecture.md section 5.7): positions that follow the density profile, internal energies
// from the profile's pressure, and smoothing lengths from the local density.
//
// The one thing to know before changing anything: outside a small lattice core the particles
// are laid on concentric shells, each shell a Fibonacci lattice of points, with the shell's
// thickness chosen equal to the spacing of the points on it. Every neighbourhood is then about
// as wide across as it is deep, at every radius and for any density profile. Stretching a
// uniform lattice radially (the usual shortcut) does not have that property: where the density
// falls steeply it squeezes particles together sideways and pulls them apart in radius, and at
// a few thousand particles an n = 3 star's outer layers become sheets that the kernel sum sees
// one at a time. The price of shells is that the mass inside a radius is a staircase in the raw
// particle count, exact at each shell boundary (`shellEdges`) and off by up to half a shell's
// mass between two. Everything returned is in fluid units: G = 1, the body's mass 1 and its
// radius 1 (architecture.md section 6); `fluidUnits` converts.
import { createRng, quatRotate, type Quat, type Rng, type Vec3 } from '../../contracts/math';
import { C_M_S, K_BOLTZMANN_J_K, M_PROTON_KG } from '../../contracts/units';
import { GAMMA, polytrope, polytropeDensity, polytropeInternalEnergy, polytropeRadiusOfMass } from './laneemden';
import { SPH_ETA } from './sph';

/** Particles in fluid units. Vectors are x, y, z per particle. */
export interface ParticleSet {
  readonly count: number;
  /** Positions about the centre of mass, in units of the body's radius. */
  readonly pos: Float64Array;
  /** Velocities in units of sqrt(G M / R). Zero net momentum. */
  readonly vel: Float64Array;
  /** Masses in units of the body's mass: all equal, summing to 1. */
  readonly mass: Float64Array;
  /** Specific internal energy in units of G M / R. */
  readonly u: Float64Array;
  /** Smoothing length, eta (m / rho)^(1/3) with the profile's density. */
  readonly h: Float64Array;
  /** The profile's density at each particle, in units of M / R^3: a starting guess for the density sum. */
  readonly rho: Float64Array;
  /** The outer radius of the core and then of each shell, innermost first: the radii at which the mass inside is exact. */
  readonly shellEdges: Float64Array;
  /** How many particles the core and each shell hold. */
  readonly shellCounts: Int32Array;
}

/** A spherical profile for the shell builder, in fluid units. */
interface Profile {
  /** The radius that holds mass m. */
  radiusOfMass(m: number): number;
  /** Density at radius r. */
  density(r: number): number;
  /** Specific internal energy at radius r. */
  internalEnergy(r: number): number;
}

const GOLDEN = (1 + Math.sqrt(5)) / 2;
/** Fewer particles than this are not given a shell to themselves. */
const TAIL_MIN = 12;
/** A set smaller than this has no lattice core: it would be most of the body. */
const CORE_MIN_PARTICLES = 512;
/** The lattice shells of the core reach this far, in squared units of half the cube edge: 141 points. */
const CORE_REACH = 16;
/**
 * Where in its own span of mass the first shell outside the core sits; 0.5, the middle, for all
 * later shells. Measured, not derived: at 0.5 the kernel density of the core's outermost points
 * comes out about 10 percent low, because a lattice would have had more points just outside
 * them than a shell at its middle radius provides; at 0.4 the largest error near the join is
 * under 7 percent (2,000 and 4,096 particles, n = 1.5 and 3), and at 0.3 it overshoots.
 */
const JOIN_FRACTION = 0.4;

/**
 * The points of a face-centred cubic lattice nearest one of its own points, grouped into
 * shells of equal distance: 1 (the centre), then 12, 6, 24, 12, 24, 8, 48 and 6, each with its
 * distance and its unit directions. The lattice is the integer triples whose sum is even.
 */
const CORE_SHELLS: ReadonlyArray<{ readonly distance: number; readonly directions: readonly Vec3[] }> = (() => {
  const shells = new Map<number, Vec3[]>();
  for (let i = -4; i <= 4; i++) {
    for (let j = -4; j <= 4; j++) {
      for (let k = -4; k <= 4; k++) {
        const d2 = i * i + j * j + k * k;
        if ((i + j + k) % 2 !== 0 || d2 > CORE_REACH) continue;
        const d = Math.sqrt(d2);
        const list = shells.get(d2) ?? [];
        list.push(d > 0 ? [i / d, j / d, k / d] : [0, 0, 0]);
        shells.set(d2, list);
      }
    }
  }
  return [...shells.entries()].sort((a, b) => a[0] - b[0]).map((e) => ({ distance: Math.sqrt(e[0]), directions: e[1] }));
})();

/** A rotation drawn evenly from all rotations, from three numbers of the generator (Shoemake's subgroup method: a uniform point on the unit 3-sphere). */
function randomRotation(rng: Rng): Quat {
  const u1 = rng.next();
  const a = 2 * Math.PI * rng.next();
  const b = 2 * Math.PI * rng.next();
  const s = Math.sqrt(1 - u1);
  const c = Math.sqrt(u1);
  return [s * Math.sin(a), s * Math.cos(a), c * Math.sin(b), c * Math.cos(b)];
}

/**
 * Lay `count` equal-mass particles that follow `profile`, and return the set.
 *
 * The innermost 141 are the centre of a face-centred cubic lattice, each lattice shell moved to
 * the radius that holds the mass a uniform lattice would hold inside it. Shells fail at the
 * very centre, where a shell's radius is no larger than the spacing of its points; a lattice is
 * right there because the density hardly changes. (Sets under 512 particles have no core.)
 *
 * From there outward, in enclosed mass: a shell that starts at radius r_in takes k particles,
 * so it ends where the enclosed mass has grown by k / count, and its particles sit at the
 * radius that halves the shell's mass. k is the whole number for which the shell's thickness is
 * closest to the spacing of k points on its sphere, sqrt(4 pi r^2 / k): thickness grows with k
 * and the spacing shrinks, so there is one crossing. The points of a shell are the Fibonacci
 * lattice (Gonzalez 2010, arXiv:0912.4540, eqs. 3 and 4: sin(latitude) evenly spaced, longitude
 * advancing by the golden angle; here with half-integer offsets so that any number of points,
 * even or odd, has equal-area bands), turned by a random rotation so that the lattices of
 * neighbouring shells do not line up along one axis.
 */
function sampleShells(profile: Profile, count: number, seed: number, eta: number): ParticleSet {
  const n = Math.max(1, Math.floor(Number.isFinite(count) ? count : 1));
  const rng = createRng(seed);
  const pos = new Float64Array(3 * n);
  const edges: number[] = [];
  const counts: number[] = [];
  let placed = 0;
  let rIn = 0;
  const hasCore = n >= CORE_MIN_PARTICLES;
  if (hasCore) {
    const turn = randomRotation(rng);
    for (const shell of CORE_SHELLS) {
      // A lattice of this kind has one point per two unit cubes of the integer grid, so the
      // ball of lattice radius s holds (4 pi / 3) s^3 / 2 points on average.
      const radius = profile.radiusOfMass(((2 * Math.PI) / 3) * shell.distance ** 3 / n);
      for (const direction of shell.directions) {
        const p = quatRotate(turn, direction);
        pos[3 * placed] = radius * p[0];
        pos[3 * placed + 1] = radius * p[1];
        pos[3 * placed + 2] = radius * p[2];
        placed++;
      }
    }
    rIn = profile.radiusOfMass(placed / n);
    edges.push(rIn);
    counts.push(placed);
  }
  while (placed < n) {
    const remaining = n - placed;
    const mismatch = (k: number): number => {
      const rOut = profile.radiusOfMass((placed + k) / n);
      const rMid = profile.radiusOfMass((placed + 0.5 * k) / n);
      return rOut - rIn - Math.sqrt((4 * Math.PI * rMid * rMid) / k);
    };
    let k = remaining;
    if (mismatch(remaining) > 0) {
      // Thickness minus spacing rises with k: find where it changes sign, then take the nearer whole number.
      let lo = 1;
      let hi = remaining;
      if (mismatch(1) < 0) {
        while (hi - lo > 1) {
          const mid = (lo + hi) >> 1;
          if (mismatch(mid) < 0) lo = mid;
          else hi = mid;
        }
        k = -mismatch(lo) < mismatch(hi) ? lo : hi;
      } else k = 1;
      // A handful left over cannot make a shell of their own: they join this one. More than
      // that become a last, sparse shell: the thin outer layer, where the density falls away
      // within less than one particle spacing and no arrangement can be even.
      if (remaining - k < TAIL_MIN) k = remaining;
    }
    const radius = profile.radiusOfMass((placed + (hasCore && counts.length === 1 ? JOIN_FRACTION : 0.5) * k) / n);
    const turn = randomRotation(rng);
    for (let j = 0; j < k; j++) {
      const z = (2 * j + 1 - k) / k;
      const s = Math.sqrt(Math.max(0, 1 - z * z));
      const lon = (2 * Math.PI * j) / GOLDEN;
      const p = quatRotate(turn, [s * Math.cos(lon), s * Math.sin(lon), z]);
      const at = 3 * (placed + j);
      pos[at] = radius * p[0];
      pos[at + 1] = radius * p[1];
      pos[at + 2] = radius * p[2];
    }
    placed += k;
    rIn = profile.radiusOfMass(placed / n);
    edges.push(rIn);
    counts.push(k);
  }

  // The lattices are not exactly balanced; move the centre of mass to the origin.
  const com = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) com[c] = com[c]! + pos[3 * i + c]! / n;
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) pos[3 * i + c] = pos[3 * i + c]! - com[c]!;

  const mass = new Float64Array(n).fill(1 / n);
  const u = new Float64Array(n);
  const h = new Float64Array(n);
  const rho = new Float64Array(n);
  // No particle is given a density below this fraction of the mean, so that the smoothing
  // length of a particle in the thin outermost layer stays finite.
  const floor = 1e-6 * (3 / (4 * Math.PI));
  for (let i = 0; i < n; i++) {
    const r = Math.hypot(pos[3 * i]!, pos[3 * i + 1]!, pos[3 * i + 2]!);
    const d = Math.max(floor, profile.density(r));
    rho[i] = d;
    h[i] = eta * Math.cbrt(1 / (n * d));
    u[i] = Math.max(0, profile.internalEnergy(r));
  }
  return { count: n, pos, vel: new Float64Array(3 * n), mass, u, h, rho, shellEdges: Float64Array.from(edges), shellCounts: Int32Array.from(counts) };
}

/**
 * A star as `count` equal-mass particles on the polytrope of index `n` (1.5 or 3 in this build;
 * any index the Lane-Emden solver takes), at rest, in fluid units. The same seed gives the same
 * star on every machine. The internal energy is that of the gamma = 5/3 gas at the polytrope's
 * pressure (laneemden.ts). The set is close to equilibrium but not relaxed: settling the last
 * few percent is the fluid's job.
 */
export function sampleStar(n: number, count: number, seed: number): ParticleSet {
  const star = polytrope(n);
  return sampleShells(
    {
      radiusOfMass: (m) => polytropeRadiusOfMass(star, m),
      density: (r) => polytropeDensity(star, r),
      internalEnergy: (r) => polytropeInternalEnergy(star, r),
    },
    count,
    seed,
    SPH_ETA,
  );
}

/** What a physical body's fluid units are worth in sim units (G = c = 1, solar masses). */
export interface FluidUnits {
  /** Sim lengths per fluid length: the body's radius. */
  readonly length: number;
  /** Sim masses per fluid mass: the body's mass. */
  readonly mass: number;
  /** Sim times per fluid time: sqrt(R^3 / M), the dynamical time. */
  readonly time: number;
  /** Fluid speed unit in units of c: sqrt(M / R). The speed of light in fluid units is one over this. */
  readonly speed: number;
  /** Fluid specific-energy unit in units of c^2: M / R. */
  readonly energy: number;
}

/** The fluid units of a body of the given mass and radius, both in sim units. */
export function fluidUnits(mass: number, radius: number): FluidUnits {
  const m = mass > 0 && Number.isFinite(mass) ? mass : 1;
  const r = radius > 0 && Number.isFinite(radius) ? radius : 1;
  return { length: r, mass: m, time: Math.sqrt((r * r * r) / m), speed: Math.sqrt(m / r), energy: m / r };
}

/** Choices for a gas cloud. */
export interface CloudOptions {
  /** 'uniform': the same density throughout. 'condensed': density falling as 1 / r from the centre. Default 'uniform'. */
  readonly profile?: 'uniform' | 'condensed';
  /** Mean mass per gas particle in proton masses. Default 0.6, ionised gas of the Sun's composition; an assumption of this build. */
  readonly meanMolecularWeight?: number;
  /** The root-mean-square speed of the seeded velocity field, in units of the gas's sound speed. Default 0.1. */
  readonly mach?: number;
}

/**
 * The specific internal energy, in units of c^2, of an ideal monatomic gas at a temperature in
 * kelvin: u = k_B T / ((gamma - 1) mu m_p) (Price et al. 2018, arXiv:1702.03930, eq. 28, solved
 * for u, with the proton mass for their hydrogen-atom mass). Takes SI, as its name says.
 */
export function internalEnergyFromKelvin(temperatureKelvin: number, meanMolecularWeight = 0.6): number {
  const t = temperatureKelvin > 0 && Number.isFinite(temperatureKelvin) ? temperatureKelvin : 0;
  const mu = meanMolecularWeight > 0 ? meanMolecularWeight : 0.6;
  return (K_BOLTZMANN_J_K * t) / ((GAMMA - 1) * mu * M_PROTON_KG * C_M_S * C_M_S);
}

/**
 * A gas cloud as `count` equal-mass particles, in the cloud's own fluid units. `radius` and
 * `mass` are in sim units and are needed only to turn the temperature into the fluid's unit of
 * energy. The whole cloud is at the one temperature.
 *
 * The 'condensed' profile is the 1 / r sphere of the adiabatic collapse test of Evrard (1988),
 * as Springel (2005, arXiv:astro-ph/0505010, section 6.2) describes it: rho = M / (2 pi R^2 r).
 *
 * The velocity field is a handful of seeded sine waves, each across its own direction of travel
 * (so they squeeze nothing), scaled to the chosen fraction of the sound speed, with the net
 * momentum removed. It is there so that a cloud does not fall in as a perfect, unreal sphere;
 * it is not a model of turbulence.
 */
export function sampleCloud(radius: number, mass: number, temperatureKelvin: number, count: number, seed: number, options: CloudOptions = {}): ParticleSet {
  const units = fluidUnits(mass, radius);
  const u0 = internalEnergyFromKelvin(temperatureKelvin, options.meanMolecularWeight) / units.energy;
  const condensed = options.profile === 'condensed';
  const meanDensity = 3 / (4 * Math.PI);
  const profile: Profile = condensed
    ? {
        radiusOfMass: (m) => Math.sqrt(Math.min(1, Math.max(0, m))),
        density: (r) => (r < 1 ? 1 / (2 * Math.PI * Math.max(r, 1e-6)) : 0),
        internalEnergy: () => u0,
      }
    : {
        radiusOfMass: (m) => Math.cbrt(Math.min(1, Math.max(0, m))),
        density: (r) => (r <= 1 ? meanDensity : 0),
        internalEnergy: () => u0,
      };
  const set = sampleShells(profile, count, seed, SPH_ETA);

  const mach = options.mach ?? 0.1;
  const sound = Math.sqrt(GAMMA * (GAMMA - 1) * u0);
  if (mach > 0 && sound > 0 && set.count > 1) {
    const rng = createRng((seed ^ 0x9e3779b9) >>> 0);
    const n = set.count;
    const { pos, vel } = set;
    for (let wave = 0; wave < 8; wave++) {
      // A wave vector of one to three wavelengths across the cloud, in a random direction.
      const cz = 2 * rng.next() - 1;
      const sz = Math.sqrt(1 - cz * cz);
      const az = 2 * Math.PI * rng.next();
      const k = Math.PI * (1 + 2 * rng.next());
      const kx = k * sz * Math.cos(az);
      const ky = k * sz * Math.sin(az);
      const kz = k * cz;
      // A direction across the wave vector: the wave moves gas sideways only.
      const rot = randomRotation(rng);
      const any = quatRotate(rot, [1, 0, 0]);
      const dot = (any[0] * kx + any[1] * ky + any[2] * kz) / (k * k);
      const ex = any[0] - dot * kx;
      const ey = any[1] - dot * ky;
      const ez = any[2] - dot * kz;
      const norm = Math.hypot(ex, ey, ez);
      const phase = 2 * Math.PI * rng.next();
      const amplitude = norm > 1e-6 ? Math.PI / (k * norm) : 0;
      for (let i = 0; i < n; i++) {
        const s = amplitude * Math.sin(kx * pos[3 * i]! + ky * pos[3 * i + 1]! + kz * pos[3 * i + 2]! + phase);
        vel[3 * i] = vel[3 * i]! + s * ex;
        vel[3 * i + 1] = vel[3 * i + 1]! + s * ey;
        vel[3 * i + 2] = vel[3 * i + 2]! + s * ez;
      }
    }
    // Remove the net momentum (equal masses: the mean velocity), then scale to the chosen speed.
    const mean = [0, 0, 0];
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) mean[c] = mean[c]! + vel[3 * i + c]! / n;
    let square = 0;
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < 3; c++) {
        vel[3 * i + c] = vel[3 * i + c]! - mean[c]!;
        square += vel[3 * i + c]! * vel[3 * i + c]!;
      }
    }
    const rms = Math.sqrt(square / n);
    const scale = rms > 0 ? (mach * sound) / rms : 0;
    for (let i = 0; i < 3 * n; i++) vel[i] = vel[i]! * scale;
  }
  return set;
}
