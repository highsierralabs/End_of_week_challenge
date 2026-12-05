// The totals the debug display and the tests watch: energy, linear momentum and angular
// momentum of everything in the world (architecture.md section 5.5; `SimDiagnostics` in the
// contracts).
//
// The one thing to know before changing anything: the energy here is the quantity the forces of
// this folder conserve, not the energy of general relativity. It is Newtonian (with the same
// softening as newton.ts), and then for each pair the part of its energy that its law adds:
// for a post-Newtonian pair the first post-Newtonian energy in the pair's centre-of-mass frame,
// for a light body and a hole the exact energy of the geodesic that their separation follows in
// place of the Newtonian one, each times the weight the law has. It is constant to rounding for
// Newtonian and geodesic pairs, to the next order for post-Newtonian pairs, and not constant
// where gravitational-wave losses (2.5PN) act or where two laws are being blended. Probes are
// left out (Rev 5 of plan T07): they pull on nothing, so nothing pulls back, and their momentum
// is not part of anything the forces conserve. Since Rev 6 the angular momentum is the total one
// of Kidder 1995 (equation 2.8): the bodies' orbital angular momentum, each post-Newtonian pair's
// corrections to it, and the holes' spins, chi m^2. The energy adds the pairs' spin energies.
import { type Vec3 } from '../../contracts/math';
import { type World } from '../../contracts/sim';
import { createSpinFrames, geodesicBindingEnergy, type SpinFrames } from './kerr';
import { pairPotential, softeningRadii } from './newton';
import { pairEnergy1pn } from './pn';
import { addPairAngularMomentumPn, spinPairEnergy } from './spin';
import { activeMass, geodesicShare, pnShare } from './weights';

// The rotations into the holes' spin frames, kept from call to call (they allocate when built).
let frames: SpinFrames | null = null;
let framesFor = 0;
const REL = new Float64Array(6);
// The pairs' post-Newtonian corrections to the angular momentum and the spins, summed (Rev 6).
const ANG = new Float64Array(3);

/** Where each total sits in the array `diagnosticsInto` fills. */
export const DIAG_ENERGY = 0;
export const DIAG_MOMENTUM = 1;
export const DIAG_ANG_MOM = 4;
export const DIAG_SIZE = 7;

export interface Diagnostics {
  readonly energy: number;
  readonly momentum: Vec3;
  /** About the origin of the scene. */
  readonly angMom: Vec3;
}

/** Energy, momentum (3) and angular momentum (3) into `out`, without allocating. */
export function diagnosticsInto(world: World, out: Float64Array): void {
  const n = world.count;
  const pos = world.pos;
  const vel = world.vel;
  const meta = world.meta;
  let energy = 0;
  let px = 0;
  let py = 0;
  let pz = 0;
  let lx = 0;
  let ly = 0;
  let lz = 0;
  ANG.fill(0);
  for (let i = 0; i < n; i++) {
    const mi = activeMass(world, i);
    const xi = pos[3 * i]!;
    const yi = pos[3 * i + 1]!;
    const zi = pos[3 * i + 2]!;
    const ui = vel[3 * i]!;
    const vi = vel[3 * i + 1]!;
    const wi = vel[3 * i + 2]!;
    energy += 0.5 * mi * (ui * ui + vi * vi + wi * wi);
    px += mi * ui;
    py += mi * vi;
    pz += mi * wi;
    lx += mi * (yi * wi - zi * vi);
    ly += mi * (zi * ui - xi * wi);
    lz += mi * (xi * vi - yi * ui);
    if (!(mi > 0)) continue;
    for (let j = i + 1; j < n; j++) {
      const mj = activeMass(world, j);
      if (!(mj > 0)) continue;
      const dx = xi - pos[3 * j]!;
      const dy = yi - pos[3 * j + 1]!;
      const dz = zi - pos[3 * j + 2]!;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (!(d2 > 0)) continue;
      energy += mi * mj * pairPotential(d2, softeningRadii(world, i, j));
      const r = Math.sqrt(d2);
      const du = ui - vel[3 * j]!;
      const dv = vi - vel[3 * j + 1]!;
      const dw = wi - vel[3 * j + 2]!;
      const m = mi + mj;
      // A light body and a hole: the energy of the geodesic in place of the Newtonian one.
      const iAboutJ = geodesicShare(mi, meta[i]!.kind, mj, meta[j]!.kind, r);
      const g = iAboutJ > 0 ? iAboutJ : geodesicShare(mj, meta[j]!.kind, mi, meta[i]!.kind, r);
      if (g > 0) {
        if (!frames || framesFor !== world.capacity) {
          frames = createSpinFrames(world.capacity);
          framesFor = world.capacity;
        }
        // Position and velocity of the light body as seen from the hole.
        const sign = iAboutJ > 0 ? 1 : -1;
        const a = frames.use(world, iAboutJ > 0 ? j : i);
        REL[0] = sign * dx;
        REL[1] = sign * dy;
        REL[2] = sign * dz;
        REL[3] = sign * du;
        REL[4] = sign * dv;
        REL[5] = sign * dw;
        frames.toHole(REL, 0);
        frames.toHole(REL, 3);
        const exact = geodesicBindingEnergy(REL[0]!, REL[1]!, REL[2]!, REL[3]!, REL[4]!, REL[5]!, m, a);
        energy += g * ((mi * mj) / m) * (exact - (0.5 * (du * du + dv * dv + dw * dw) - m / r));
      }
      const w = pnShare(mi, meta[i]!.kind, mj, meta[j]!.kind, r);
      if (!(w > 0)) continue;
      const rdot = (dx * du + dy * dv + dz * dw) / r;
      energy += w * ((mi * mj) / m) * pairEnergy1pn(m, (mi * mj) / (m * m), r, du * du + dv * dv + dw * dw, rdot);
      // Rev 6: the spin energies (Kidder 1995, equations 2.7c and 2.7e) and the post-Newtonian
      // and spin-orbit parts of the pair's orbital angular momentum (his 2.9b to 2.9d).
      energy += w * spinPairEnergy(world, i, j);
      addPairAngularMomentumPn(world, i, j, w, ANG, 0);
    }
  }
  // Rev 6: the bodies' own spins, S = chi m^2, are angular momentum too (Kidder's 2.8, J = L + S).
  const chi = world.chi;
  for (let i = 0; i < n; i++) {
    const m2 = activeMass(world, i) ** 2;
    ANG[0]! += m2 * chi[3 * i]!;
    ANG[1]! += m2 * chi[3 * i + 1]!;
    ANG[2]! += m2 * chi[3 * i + 2]!;
  }
  out[DIAG_ENERGY] = energy;
  out[DIAG_MOMENTUM] = px;
  out[DIAG_MOMENTUM + 1] = py;
  out[DIAG_MOMENTUM + 2] = pz;
  out[DIAG_ANG_MOM] = lx + ANG[0]!;
  out[DIAG_ANG_MOM + 1] = ly + ANG[1]!;
  out[DIAG_ANG_MOM + 2] = lz + ANG[2]!;
}

const SCRATCH = new Float64Array(DIAG_SIZE);

/** The same totals as a record, for a snapshot. Allocates; use `diagnosticsInto` inside a loop. */
export function diagnostics(world: World): Diagnostics {
  diagnosticsInto(world, SCRATCH);
  return {
    energy: SCRATCH[DIAG_ENERGY]!,
    momentum: [SCRATCH[DIAG_MOMENTUM]!, SCRATCH[DIAG_MOMENTUM + 1]!, SCRATCH[DIAG_MOMENTUM + 2]!],
    angMom: [SCRATCH[DIAG_ANG_MOM]!, SCRATCH[DIAG_ANG_MOM + 1]!, SCRATCH[DIAG_ANG_MOM + 2]!],
  };
}
