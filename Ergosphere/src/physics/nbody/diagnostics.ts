// The totals the debug display and the tests watch: energy, linear momentum and angular
// momentum of everything in the world (architecture.md section 5.5; `SimDiagnostics` in the
// contracts).
//
// The one thing to know before changing anything: the energy here is the quantity the forces of
// this folder conserve, not the energy of general relativity. It is Newtonian (with the same
// softening as newton.ts) plus, for each pair, the first post-Newtonian energy of that pair in
// its own centre-of-mass frame times the weight the pair's post-Newtonian force has. It is
// constant only to the order of the terms left out, and it is not constant at all where
// gravitational-wave losses (2.5PN) or the geodesic law act: those cases have their own
// conserved quantities, which the tests use directly.
import { type Vec3 } from '../../contracts/math';
import { type World } from '../../contracts/sim';
import { pairPotential, softeningRadii } from './newton';
import { pairEnergy1pn } from './pn';
import { pnShare } from './weights';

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
  const mass = world.mass;
  const meta = world.meta;
  let energy = 0;
  let px = 0;
  let py = 0;
  let pz = 0;
  let lx = 0;
  let ly = 0;
  let lz = 0;
  for (let i = 0; i < n; i++) {
    const mi = mass[i]!;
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
      const mj = mass[j]!;
      if (!(mj > 0)) continue;
      const dx = xi - pos[3 * j]!;
      const dy = yi - pos[3 * j + 1]!;
      const dz = zi - pos[3 * j + 2]!;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (!(d2 > 0)) continue;
      energy += mi * mj * pairPotential(d2, softeningRadii(world, i, j));
      const r = Math.sqrt(d2);
      const w = pnShare(mi, meta[i]!.kind, mj, meta[j]!.kind, r);
      if (!(w > 0)) continue;
      const du = ui - vel[3 * j]!;
      const dv = vi - vel[3 * j + 1]!;
      const dw = wi - vel[3 * j + 2]!;
      const m = mi + mj;
      const rdot = (dx * du + dy * dv + dz * dw) / r;
      energy += w * ((mi * mj) / m) * pairEnergy1pn(m, (mi * mj) / (m * m), r, du * du + dv * dv + dw * dw, rdot);
    }
  }
  out[DIAG_ENERGY] = energy;
  out[DIAG_MOMENTUM] = px;
  out[DIAG_MOMENTUM + 1] = py;
  out[DIAG_MOMENTUM + 2] = pz;
  out[DIAG_ANG_MOM] = lx;
  out[DIAG_ANG_MOM + 1] = ly;
  out[DIAG_ANG_MOM + 2] = lz;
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
