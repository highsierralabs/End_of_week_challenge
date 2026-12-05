// What drives the ambient bed (plan T28): targets read from each snapshot, for the synthesis in
// bed.ts. Pure: no DOM, no clock; the host and the tests call it. The bed is illustration, and
// these mappings are choices, not physics; what they read is physics from the plans that own it.
//
// The one thing to know before changing anything: the mappings are logarithmic so a stellar hole
// and a quasar both land inside the bed's range. Every target is 0 when its source is absent, so
// an empty scene is silent.
//
// - Drone: the brightest disk. Its luminosity, mdot times the Eddington luminosity (plan T03's
//   flux.ts), sets the drone's loudness and brightness, from 1e30 W (silent) to 1e40 W (full).
//   Its pitch is the orbital frequency of the disk's inner edge (orbit.ts, 1 / (r^(3/2) + a) in
//   units of 1/M) moved by whole octaves into 45 to 90 Hz, keeping its octave while it can.
// - Roar: the rate the holes gain mass smoothly (gas falling in), in Eddington units: from 0.01
//   (silent) to 100 (full). A jump in mass (a star swallowed whole, a merger) is not gas.
// - Creak: the piloted ship's tidal stretch (plan T19's read-out), from 1e-4 per second squared to
//   100 per second squared, roughly where a person would be hurt (twenty times Earth's gravity
//   across two metres): an illustrative scale, stated in the notes.
// - Wind: the ship's speed, as the square root of its fraction of light speed.
import { holesOf, type SimSnapshot } from '../contracts/sim';
import { SIM_TIME_S } from '../contracts/units';
import { diskSpin, eddingtonAccretionRate, eddingtonLuminosityWatts } from '../physics/disk/flux';
import { orbitIscoRadius, orbitOmega } from '../physics/disk/orbit';

export interface AmbientTargets {
  readonly drone: number;
  readonly droneHz: number;
  readonly bright: number;
  readonly roar: number;
  readonly creak: number;
  readonly wind: number;
}

export const SILENT: AmbientTargets = { drone: 0, droneHz: 60, bright: 0, roar: 0, creak: 0, wind: 0 };

const clamp01 = (x: number): number => (Number.isFinite(x) ? Math.min(Math.max(x, 0), 1) : 0);

/** Luminosity of a disk in watts: its Eddington fraction times the hole's Eddington luminosity. */
export function diskLuminosityWatts(mdot: number, mass: number): number {
  return Math.max(0, Number.isFinite(mdot) ? mdot : 0) * eddingtonLuminosityWatts(mass);
}

/** Orbital frequency of a disk's inner edge round a hole of this mass and spin, hertz. */
export function innerEdgeHz(mass: number, spin: number): number {
  if (!(mass > 0)) return 0;
  const omega = orbitOmega(orbitIscoRadius(spin), spin) / mass;
  return omega / (2 * Math.PI) / SIM_TIME_S;
}

/** `hz` moved by whole octaves into [45, 90), keeping `octave` (a power of two) while the result stays in [38, 106). Returns the pitch and the octave used. */
export function foldOctave(hz: number, octave: number | null): { readonly hz: number; readonly octave: number } {
  if (!(hz > 0) || !Number.isFinite(hz)) return { hz: 60, octave: 0 };
  if (octave !== null) {
    const kept = hz * Math.pow(2, octave);
    if (kept >= 38 && kept < 106) return { hz: kept, octave };
  }
  const k = Math.floor(Math.log2(90 / hz));
  let f = hz * Math.pow(2, k);
  let o = k;
  if (f >= 90) {
    f /= 2;
    o -= 1;
  }
  return { hz: f, octave: o };
}

interface ShipLike {
  readonly speed: number;
  readonly stretch: number;
}

/** The piloted ship's speed and stretch from `extras.probe`, read by shape so the bed works with or without the ship's system. */
function shipOf(extras: Readonly<Record<string, unknown>>): ShipLike | null {
  const e = extras['probe'];
  if (typeof e !== 'object' || e === null) return null;
  const ship = (e as { ship?: unknown }).ship;
  if (typeof ship !== 'object' || ship === null) return null;
  const s = ship as { speed?: unknown; stretch?: unknown };
  return typeof s.speed === 'number' && typeof s.stretch === 'number' ? { speed: s.speed, stretch: s.stretch } : null;
}

/** Follows the scene from snapshot to snapshot (the accretion rate needs two). */
export class AmbientTracker {
  private masses = new Map<string, number>();
  private lastT = Number.NaN;
  private octave: number | null = null;
  private roar = 0;

  /** Forget the previous snapshot (a new scene). */
  reset(): void {
    this.masses.clear();
    this.lastT = Number.NaN;
    this.roar = 0;
  }

  update(snap: SimSnapshot | null): AmbientTargets {
    if (!snap) return SILENT;
    const holes = holesOf(snap);
    // The brightest disk.
    let bestL = 0;
    let bestHz = 0;
    for (const h of holes) {
      if (!h.disk) continue;
      const l = diskLuminosityWatts(h.disk.mdot, h.hole.mass);
      if (l > bestL) {
        bestL = l;
        bestHz = innerEdgeHz(h.hole.mass, diskSpin(h.hole));
      }
    }
    let drone = 0;
    let bright = 0;
    let droneHz = 60;
    if (bestL > 0) {
      bright = clamp01((Math.log10(bestL) - 30) / 10);
      drone = bright > 0 ? 0.35 + 0.65 * bright : 0;
      const folded = foldOctave(bestHz, this.octave);
      this.octave = folded.octave;
      droneHz = folded.hz;
    }
    // Gas falling in: smooth growth of the holes' masses, in Eddington units.
    const dt = snap.t - this.lastT;
    let rate = 0;
    let edd = 0;
    const next = new Map<string, number>();
    for (const h of holes) {
      next.set(h.id, h.hole.mass);
      const before = this.masses.get(h.id);
      if (before !== undefined && dt > 0) {
        const dm = h.hole.mass - before;
        if (dm > 0 && dm < 1e-4 * h.hole.mass) rate += dm / dt;
      }
      edd += eddingtonAccretionRate(h.hole.mass, diskSpin(h.hole));
    }
    this.masses = next;
    if (dt > 0 || !Number.isFinite(this.lastT)) this.lastT = snap.t;
    const roarNow = rate > 0 && edd > 0 ? clamp01((Math.log10(rate / edd) + 2) / 4) : 0;
    this.roar += (roarNow - this.roar) * 0.2;
    if (this.roar < 1e-4) this.roar = 0;
    // The ship.
    const ship = shipOf(snap.extras);
    const stretchSi = ship ? Math.abs(ship.stretch) / (SIM_TIME_S * SIM_TIME_S) : 0;
    const creak = ship && stretchSi > 0 ? clamp01((Math.log10(stretchSi) + 4) / 6) : 0;
    const wind = ship ? clamp01(Math.sqrt(Math.max(0, ship.speed))) : 0;
    return { drone, droneHz, bright, roar: this.roar, creak, wind };
  }
}
