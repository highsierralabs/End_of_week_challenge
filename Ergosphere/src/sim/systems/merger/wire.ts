// What the merger system puts in every snapshot under `extras.merger`, and the command it
// answers (plan T25). The lens pass reads `active` to draw two holes becoming one, the wave
// panel reads `last` for the numbers of its remnant card, and anything that checks conservation
// adds `books` to the worker's own totals.
//
// The one thing to know before changing anything: everything here crosses the worker's message
// port every frame, so it is plain data: numbers, strings, flat arrays, no functions. Positions
// are absolute scene coordinates in Float64, like the snapshot's; subtract the frame origin on
// the CPU before anything goes to a shader.
import { type Vec3 } from '../../../contracts/math';
import { type RemnantInfo } from '../../../contracts/physics';
import { MERGER_SYSTEM_ID } from '../../core/ids';

/** The id of the merger system and its key in `SimSnapshot.extras`: the one the core looks for. */
export const MERGER_ID = MERGER_SYSTEM_ID;

/** The key of `setOption` that moves a pair to a number of orbits before the merger model takes it over. */
export const SKIP_OPTION = 'skipToOrbits';

/**
 * The value of that option: the number of orbits, or the number with the two holes named.
 * With no pair named, the closest pair of holes in orbit round each other is moved.
 */
export type SkipValue = number | { readonly orbits: number; readonly pair?: readonly [string, string] };

/** One merger the model is playing now. */
export interface MergerActive {
  /** The two holes, the heavier first. The heavier keeps its id as the remnant. */
  readonly ids: readonly [string, string];
  /** 'pair' while two holes are shown, 'ringdown' once the remnant has taken their place. */
  readonly stage: 'pair' | 'ringdown';
  /** World times: when the model took over, when the two become one, when the ringing has died away. */
  readonly tHandOver: number;
  readonly tPeak: number;
  readonly tEnd: number;
  /** Where the two are drawn (the same point from the peak on). An illustration, not a prediction. */
  readonly pos1: Vec3;
  readonly pos2: Vec3;
  /** 0 while the picture is two holes, rising to 1, one hole, at the peak. */
  readonly blend: number;
  /** What the pair becomes (or has become). */
  readonly remnant: RemnantInfo;
  /** False when the model's wave could not be made to carry the energy the remnant fit asks for (mass ratios near 10 to 1 and beyond). */
  readonly energyMatched: boolean;
  /**
   * Rev 5: every mode of the model's wave at this snapshot, (2,2) first, then (3,3), (2,1) and
   * (4,4) (none but (2,2) for a plunge). For the sound and the panel, which read only the (2,2)
   * wave of the history until the contract carries the others (plan T24 Rev 4). Optional on the
   * wire so that older payloads still type; the merger system always fills it.
   */
  readonly modes?: readonly MergerModeNow[];
  /**
   * Rev 5: the third time derivative of the pair's mass octupole (ten numbers: xxx, xxy, xxz, xyy,
   * xyz, xzz, yyy, yyz, yzz, zzz) and the second derivative of its current quadrupole (six: xx,
   * xy, xz, yy, yz, zz), about the pair's centre of mass, scene axes, at this snapshot's time:
   * what makes the (3,3) and (2,1) modes. Plan T24's `higherStrain(i3, j2, inclination, azimuth,
   * distance)` turns them into the two polarisations, to add to `strainAt`'s.
   */
  readonly i3?: readonly number[];
  readonly j2?: readonly number[];
}

/** Rev 5: one mode of a merger's wave at one moment. */
export interface MergerModeNow {
  readonly l: number;
  readonly m: number;
  /** Angular frequency of the wave in this mode, radians per sim time (divide by 2 pi and `SIM_TIME_S` for hertz). */
  readonly omega: number;
  /** The mode's strain amplitude times the distance, r |h_lm|, sim units: divide by the observer's distance. */
  readonly amplitude: number;
}

/** Rev 5: one tone of a remnant's ringing. */
export interface MergerRingMode {
  readonly l: number;
  readonly m: number;
  /** Angular frequency (radians per sim time) and decay time (sim time) of the quasinormal mode. */
  readonly omega: number;
  readonly tau: number;
  /** Its strain amplitude against the (2,2) mode's in the ringdown (1 for (2,2) itself). */
  readonly ratio: number;
}

/** The numbers of a finished merger, for the remnant card. Sim units unless said. */
export interface MergerSummary {
  readonly ids: readonly [string, string];
  /** Id of the remnant. */
  readonly remnantId: string;
  /** Masses of the two holes when the model took over, the heavier first. */
  readonly masses: readonly [number, number];
  readonly remnant: RemnantInfo;
  /** Size of the remnant's spin and of its kick (units of c). */
  readonly spin: number;
  readonly kickSpeed: number;
  /** The largest power the model's wave reaches, in units of c^5 / G (about 3.63e52 W). */
  readonly peakLuminosity: number;
  /** The ringing of the remnant: angular frequency of the wave (radians per sim time) and its decay time. */
  readonly ringdownOmega: number;
  readonly ringdownTau: number;
  readonly tHandOver: number;
  readonly tPeak: number;
  /** Why the model took the pair over: its orbit had ended ('speed', 'isco-frequency'), or the two met without one ('contact', 'plunge'). */
  readonly cause: string;
  readonly energyMatched: boolean;
  /** False when the frequency's rate of change could not be joined smoothly to the simulated orbit. */
  readonly rateMatched: boolean;
  /** Rev 5: the remnant's tones, (2,2) first, then (3,3), (2,1) and (4,4) when the model carried them. */
  readonly rings?: readonly MergerRingMode[];
  /** Rev 5: the share of the model's radiated energy that the modes other than (2,2) carried. */
  readonly higherShare?: number;
}

/** What the waves have carried off in every merger of this scene so far. */
export interface MergerBooks {
  /** Mass-energy, sim mass units: the masses that went in less the remnants that came out. */
  readonly radiatedMass: number;
  /**
   * Momentum, sim units (mass times c). The worker's own momentum total plus this is conserved
   * across a merger: it holds the recoil, and the momentum the lost mass had.
   */
  readonly radiatedMomentum: Vec3;
}

/** A pair moved by the skip-ahead command since the last snapshot. */
export interface MergerJump {
  readonly t: number;
  readonly ids: readonly [string, string];
  /** Orbits from the new state to the moment the model takes over, and the simulation time that takes. */
  readonly orbits: number;
  readonly timeToHandOver: number;
  readonly separation: number;
  /** False when the answer is Peters' estimate, not read off the simulation's own forces. */
  readonly exact: boolean;
}

export interface MergerExtra {
  readonly active: readonly MergerActive[];
  /** The most recent finished merger of this scene, or null. */
  readonly last: MergerSummary | null;
  readonly books: MergerBooks;
  /** Present in the one snapshot after a skip-ahead. */
  readonly jump: MergerJump | null;
}

/** True when `x` is the merger system's payload. */
export function isMergerExtra(x: unknown): x is MergerExtra {
  if (typeof x !== 'object' || x === null) return false;
  const m = x as Record<string, unknown>;
  return Array.isArray(m.active) && typeof m.books === 'object' && m.books !== null && 'last' in m && 'jump' in m;
}
