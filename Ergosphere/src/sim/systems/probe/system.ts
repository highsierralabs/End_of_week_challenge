// The probe system of the simulation worker (plan T19, architecture.md section 5.8): it keeps
// every probe's clock, gives the piloted probe its engine, carries it through a horizon to the
// end of the ride, and writes the read-out the display shows.
//
// The one thing to know before changing anything: the ship is an ordinary light body. Gravity
// reaches it through the same laws as every other body (T07), and this system only *adds*: the
// engine's term in `accel`, and dtau/dt as extra state of the integrator (`rates`, whose state
// is the world's own `tau` array, so a clock follows its body when bodies are removed). With the
// engine off this file adds exactly nothing outside a horizon, which is what makes the path a
// geodesic to the integrator's precision. Inside a horizon the core would swallow the body, so
// the system claims it; a claimed body gets nothing from the ordinary laws, and `accel` then
// supplies the very same geodesic term (T02's, through the same frame change as T07's law).
// `claimed` below must mirror the core's own flag: it is set only in `claims`, the one place
// the core asks. Nothing in `accel` or `rates.rate` allocates.
import { type Vec3, type Vec4 } from '../../../contracts/math';
import { type SimCommand, type SimSystem, type SimSystemDef, type World } from '../../../contracts/sim';
import { createKerrField, kerrField, kerrHole, type KerrHole } from '../../../physics/kerr/field';
import { geodesicAccelInto } from '../../../physics/kerr/geodesic';
import { tetradFor } from '../../../physics/kerr/observers';
import { horizonRadius } from '../../../physics/kerr/radii';
import { createSpinFrames } from '../../../physics/nbody/kerr';
import { activeMass } from '../../../physics/nbody/weights';
import { circularizeBurn, periapsisBurn, rapidity, stopBurn, type Burn } from '../../../physics/probe/autopilot';
import { clockRate, hoverGravity, orbitalFrameInto, planeNormalInto, properAccel, sliceSpeed, thrustAccelInto } from '../../../physics/probe/frame';
import { orbitFacts, timeToRadius } from '../../../physics/probe/orbit';
import { addNewtonTide, tides, tidesOf } from '../../../physics/probe/tidal';
import { PROBE_SYSTEM_ID, type ProbeExtra, type ProbeLost, type ProbeOrbit, type ProbeReadout, type ProbeReport } from './types';

/**
 * The ride ends at this Kerr-Schild radius, in units of the hole's mass, or just outside the
 * inner horizon of a spinning hole if that is larger. Beyond the inner horizon the Kerr solution
 * is not believed to describe a real hole (it is unstable there), and at a twentieth of M the
 * fall from the horizon of a hole without spin is 99.6 percent over on the ship's clock.
 */
export const END_RADIUS_M = 0.05;
/** How far outside the inner horizon the ride ends, as a fraction of its radius. */
export const END_INNER_MARGIN = 0.02;
/** The autopilot lets go of a hold where 1 - 2 H falls below this: the static limit is at 0. */
export const HOLD_MARGIN = 0.05;
/** While holding, the ship's velocity dies away in this fraction of the local free-fall time sqrt(d^3 / m). */
export const HOLD_SETTLE = 0.2;

/** Where the ride ends for a hole of this mass and spin length. */
export function endRadius(hole: KerrHole): number {
  const inner = hole.mass - Math.sqrt(Math.max(0, hole.mass * hole.mass - hole.a * hole.a));
  return Math.max(END_RADIUS_M * hole.mass, (1 + END_INNER_MARGIN) * inner);
}

const finite3 = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x));

function createProbeSystem(world: World): SimSystem {
  const frames = createSpinFrames(world.capacity);
  const field = createKerrField();
  /** Scratch: 0..5 the probe's position and velocity relative to its hole (in the hole's frame) or its primary; 6..8 and 9..11 accelerations. */
  const s = new Float64Array(12);
  const axes = new Float64Array(9);
  // What `locate` found for the probe it was last asked about.
  let hole = -1;
  let primary = -1;
  let mass = 0;
  let a = 0;
  let potential = 0;
  let pull = 0;
  let distance = 0;

  /**
   * Engine settings by probe id: three components of proper acceleration, and in entry 3 which
   * axes they are along: 0 the probe's orbital frame (forward, left, up: the `thrust` command),
   * 1 the scene's own axes (the `push` report: a direction that stays put while the frame turns).
   * Entries 4 to 6 are the normal of the probe's orbital plane, in the scene's axes, as it was
   * between the last two steps: the orbital frame's "up" (see `orbitalFrameInto` for why it is
   * kept here and not recomputed inside a step). Entries 7 to 9 are the probe's velocity
   * relative to what it orbits at that same moment, to notice a braking burn that has done its
   * work (see `refreshEngine`).
   */
  const engines = new Map<string, Float64Array>();
  let hold = false;
  let limit = Infinity;
  /** The core's claim on the piloted probe, as `claims` last answered it. */
  let claimed = false;
  /** Proper acceleration of the piloted probe's engine at the latest force evaluation. */
  let applied = 0;
  let deltaV = 0;
  let tauSeen = NaN;
  /**
   * Simulation time minus the ship's clock when this system first saw the ship: the moment the
   * two clocks are taken to have been set together. A ship launched in the middle of a scene
   * starts its clock at zero while the scene's time is already large; the distant clock it is
   * compared with must start with it.
   */
  let farOrigin = NaN;
  /** The probe `deltaV` and `tauAtHorizon` belong to. */
  let pilotSeen: string | null = null;
  // The force evaluation in progress, for `otherEngine`.
  let evalWorld: World = world;
  let evalOut: Float64Array = s;
  let evalPilot = -1;
  let tauAtHorizon: number | null = null;
  let lost: ProbeLost | null = null;
  let cache: { key: string; readout: ProbeReadout } | null = null;

  const pilotIndex = (w: World): number => {
    const meta = w.meta;
    for (let i = 0; i < w.count; i++) if (meta[i]!.piloted) return i;
    return -1;
  };

  /**
   * Find the hole whose metric body `i` is in (the one with the largest M / d), the body that
   * pulls on it hardest, and the Newtonian potential of everything but that hole; leave the
   * body's position and velocity relative to the hole, in the hole's own frame, in s[0..5].
   * With no hole they are relative to the primary, in the scene's axes.
   */
  const locate = (w: World, i: number): void => {
    const px = w.pos[3 * i]!;
    const py = w.pos[3 * i + 1]!;
    const pz = w.pos[3 * i + 2]!;
    hole = -1;
    primary = -1;
    potential = 0;
    pull = 0;
    distance = 0;
    let depth = 0;
    for (let k = 0; k < w.count; k++) {
      const m = w.mass[k]!;
      if (k === i || !(m > 0)) continue;
      const kind = w.meta[k]!.kind;
      if (kind === 'probe') continue;
      const dx = px - w.pos[3 * k]!;
      const dy = py - w.pos[3 * k + 1]!;
      const dz = pz - w.pos[3 * k + 2]!;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (!(d2 > 0)) continue;
      const d = Math.sqrt(d2);
      potential -= m / d;
      if (kind === 'blackhole' && m / d > depth) {
        depth = m / d;
        hole = k;
      }
      if (m / d2 > pull) {
        pull = m / d2;
        primary = k;
        distance = d;
      }
    }
    if (hole >= 0) {
      // The hole's own share of the potential is in the metric, not in the weak-field term.
      potential += depth;
      primary = hole;
      // A probe pulls on nothing (plan T07 Rev 5), so its own mass is not part of the hole's:
      // the relative motion is a geodesic of the hole alone, as T07's law 2 now computes it.
      mass = w.mass[hole]! + activeMass(w, i);
      a = frames.use(w, hole);
      distance = w.mass[hole]! / depth;
      pull = w.mass[hole]! / (distance * distance);
    } else {
      mass = 0;
      a = 0;
    }
    const o = primary;
    for (let c = 0; c < 3; c++) {
      s[c] = w.pos[3 * i + c]! - (o >= 0 ? w.pos[3 * o + c]! : 0);
      s[3 + c] = w.vel[3 * i + c]! - (o >= 0 ? w.vel[3 * o + c]! : 0);
    }
    if (hole >= 0) {
      frames.toHole(s, 0);
      frames.toHole(s, 3);
    }
  };

  /** dtau/dt of the body `locate` was last asked about. With no hole the clock runs in flat space with the weak-field term, at the body's speed in the scene. */
  const rateOf = (w: World, i: number): number => {
    if (hole >= 0) return clockRate(s[0]!, s[1]!, s[2]!, s[3]!, s[4]!, s[5]!, mass, a, potential);
    return clockRate(0, 0, 0, w.vel[3 * i]!, w.vel[3 * i + 1]!, w.vel[3 * i + 2]!, 0, 0, potential);
  };

  /** Kerr-Schild radius of the located body about its hole. */
  const radiusNow = (): number => kerrField(field, s[0]!, s[1]!, s[2]!, mass, a).r;
  const holeNow = (): KerrHole => ({ mass, a });
  /** True when the located body is inside its hole's horizon. */
  const insideNow = (): boolean => hole >= 0 && radiusNow() < horizonRadius(holeNow());

  /** Add the acceleration at s[o..o+2] (hole frame when there is a hole) to body `i`, in the scene's axes. */
  const addTo = (out: Float64Array, i: number, o: number, share: number): void => {
    if (hole >= 0) frames.toScene(s, o);
    out[3 * i] = out[3 * i]! + share * s[o]!;
    out[3 * i + 1] = out[3 * i + 1]! + share * s[o + 1]!;
    out[3 * i + 2] = out[3 * i + 2]! + share * s[o + 2]!;
  };

  /**
   * Refresh the orbital-plane normal kept with an engine setting from the located probe's state.
   * Where the motion defines no plane the normal stays as it was; `fresh` gives a new setting
   * the hole's spin axis (the scene's z with no hole) to start from.
   */
  const refreshNormal = (setting: Float64Array, fresh: boolean): void => {
    let found = primary >= 0 && planeNormalInto(s, 9, s[0]!, s[1]!, s[2]!, s[3]!, s[4]!, s[5]!);
    if (!found && fresh) {
      s[9] = 0;
      s[10] = 0;
      s[11] = 1;
      found = true;
    }
    if (found) {
      if (hole >= 0) frames.toScene(s, 9);
      setting[4] = s[9]!;
      setting[5] = s[10]!;
      setting[6] = s[11]!;
    }
  };

  /** The located probe's velocity relative to what it orbits, in the scene's axes, into s[9..11]. */
  const relativeVelocity = (): void => {
    s[9] = s[3]!;
    s[10] = s[4]!;
    s[11] = s[5]!;
    if (hole >= 0) frames.toScene(s, 9);
  };

  /** The engine of probe `i` with the given setting; returns the proper acceleration it produced. */
  const thrust = (w: World, out: Float64Array, i: number, setting: Float64Array): number => {
    const ahead = setting[0]!;
    const size = Math.hypot(ahead, setting[1]!, setting[2]!);
    if (!(size > 0)) return 0;
    let nx: number;
    let ny: number;
    let nz: number;
    if (setting[3] === 1) {
      s[9] = setting[0]!;
      s[10] = setting[1]!;
      s[11] = setting[2]!;
      if (hole >= 0) frames.toHole(s, 9);
      nx = s[9]!;
      ny = s[10]!;
      nz = s[11]!;
    } else {
      s[9] = setting[4]!;
      s[10] = setting[5]!;
      s[11] = setting[6]!;
      if (hole >= 0) frames.toHole(s, 9);
      // With nothing to orbit the frame has no "down": forward is the motion, or the scene's x at rest.
      if (primary >= 0) orbitalFrameInto(axes, s[0]!, s[1]!, s[2]!, s[3]!, s[4]!, s[5]!, s[9]!, s[10]!, s[11]!);
      else orbitalFrameInto(axes, 0, 0, 0, s[3]!, s[4]!, s[5]!, s[9]!, s[10]!, s[11]!);
      nx = ahead * axes[0]! + setting[1]! * axes[3]! + setting[2]! * axes[6]!;
      ny = ahead * axes[1]! + setting[1]! * axes[4]! + setting[2]! * axes[7]!;
      nz = ahead * axes[2]! + setting[1]! * axes[5]! + setting[2]! * axes[8]!;
    }
    const push = size < limit ? size : limit;
    s[9] = 0;
    s[10] = 0;
    s[11] = 0;
    // With no hole the metric is flat and the velocity that counts is the one in the scene.
    const moved = hole >= 0
      ? thrustAccelInto(s, 9, s[0]!, s[1]!, s[2]!, s[3]!, s[4]!, s[5]!, nx, ny, nz, push, mass, a)
      : thrustAccelInto(s, 9, 0, 0, 0, w.vel[3 * i]!, w.vel[3 * i + 1]!, w.vel[3 * i + 2]!, nx, ny, nz, push, 0, 0);
    if (!(moved > 0)) return 0;
    addTo(out, i, 9, 1);
    return push;
  };

  /**
   * Hold the piloted probe still: cancel whatever the laws of motion give it and let its
   * velocity relative to the primary die away. Capped by the engine's limit, in which case the
   * ship sinks. Returns the proper acceleration used.
   */
  const holdStill = (w: World, out: Float64Array, i: number): number => {
    const k = distance > 0 && pull > 0 ? Math.sqrt(pull / distance) / HOLD_SETTLE : 1;
    const o = primary;
    for (let c = 0; c < 3; c++) s[9 + c] = -out[3 * i + c]! - k * (w.vel[3 * i + c]! - (o >= 0 ? w.vel[3 * o + c]! : 0));
    if (hole >= 0) frames.toHole(s, 9);
    let need = hole >= 0
      ? properAccel(s[0]!, s[1]!, s[2]!, s[3]!, s[4]!, s[5]!, s[9]!, s[10]!, s[11]!, mass, a)
      : properAccel(0, 0, 0, w.vel[3 * i]!, w.vel[3 * i + 1]!, w.vel[3 * i + 2]!, s[9]!, s[10]!, s[11]!, 0, 0);
    if (!Number.isFinite(need)) return 0;
    let share = 1;
    if (need > limit) {
      share = limit / need;
      need = limit;
    }
    addTo(out, i, 9, share);
    return need;
  };

  /** A new ship starts with no burns to its name. */
  const pilotIs = (id: string): void => {
    if (pilotSeen === id) return;
    pilotSeen = id;
    deltaV = 0;
    tauSeen = NaN;
    farOrigin = NaN;
    tauAtHorizon = null;
  };

  /**
   * Between steps: every engine's orbital-plane normal from where its probe is now; engines of
   * probes that are gone are dropped.
   *
   * And the end of a braking burn. A push against the motion has no direction once the motion
   * has stopped: left running, it would reverse with the velocity, and a ship that brakes harder
   * than gravity pulls would chatter about a standstill, which no integrator can follow. So when
   * the velocity has turned round within one step while the engine pushed backwards, the
   * backward push is switched off and the visitor is told. (An orbit never turns that far in a
   * step.)
   */
  const refreshEngine = (setting: Float64Array, id: string): void => {
    const w = evalWorld;
    const i = w.indexOf(id);
    if (i < 0) {
      engines.delete(id);
      return;
    }
    locate(w, i);
    refreshNormal(setting, false);
    relativeVelocity();
    const turned = s[9]! * setting[7]! + s[10]! * setting[8]! + s[11]! * setting[9]! < 0;
    setting[7] = s[9]!;
    setting[8] = s[10]!;
    setting[9] = s[11]!;
    if (turned && setting[0]! < 0 && setting[3] === 0) {
      setting[0] = 0;
      if (setting[1] === 0 && setting[2] === 0) engines.delete(id);
      if (w.meta[i]!.piloted) w.emit({ type: 'refused', t: w.t, reason: 'The ship has stopped, so the retrograde burn is over.' });
    }
  };

  /** One entry of `engines` that is not the piloted probe's. Made once: `accel` may not allocate. */
  const otherEngine = (setting: Float64Array, id: string): void => {
    const i = evalWorld.indexOf(id);
    if (i < 0 || i === evalPilot) return;
    locate(evalWorld, i);
    thrust(evalWorld, evalOut, i, setting);
  };

  const refuse = (w: World, reason: string): void => { w.emit({ type: 'refused', t: w.t, reason }); };

  /** Set, change or (with all zeros) switch off the engine of probe `i`. */
  const setEngine = (w: World, i: number, accel: unknown, axesKind: 0 | 1): void => {
    if (!finite3(accel)) return refuse(w, 'A thrust must be three numbers.');
    const id = w.meta[i]!.id;
    if (accel[0] === 0 && accel[1] === 0 && accel[2] === 0) {
      engines.delete(id);
      return;
    }
    let setting = engines.get(id);
    if (!setting) {
      setting = new Float64Array(10);
      engines.set(id, setting);
      locate(w, i);
      refreshNormal(setting, true);
    } else {
      locate(w, i);
    }
    relativeVelocity();
    setting[7] = s[9]!;
    setting[8] = s[10]!;
    setting[9] = s[11]!;
    setting[0] = accel[0];
    setting[1] = accel[1];
    setting[2] = accel[2];
    setting[3] = axesKind;
    if (w.meta[i]!.piloted) hold = false;
  };

  /** The piloted probe's state in its hole's frame (or about its primary with no hole), for the functions that take vectors. */
  const stateOf = (): { x: Vec3; v: Vec3 } => ({ x: [s[0]!, s[1]!, s[2]!], v: [s[3]!, s[4]!, s[5]!] });

  const burn = (w: World, report: Extract<ProbeReport, { type: 'burn' }>): void => {
    const i = pilotIndex(w);
    if (i < 0) return refuse(w, 'There is no ship to fly.');
    locate(w, i);
    if (primary < 0) return refuse(w, 'There is nothing here to orbit.');
    if (insideNow()) return refuse(w, 'Inside the horizon no burn leads back out, and none is made.');
    // With no hole the body pulled hardest by stands in for one without spin: its circular
    // orbits are Kepler's to the accuracy of the weak field.
    const body: KerrHole = hole >= 0 ? holeNow() : kerrHole(w.mass[primary]!, 0);
    const { x, v } = stateOf();
    let made: Burn | null;
    let why: string;
    if (report.burn === 'circularize') {
      made = circularizeBurn(x, v, body);
      why = 'There is no circular orbit this close to the hole.';
    } else if (report.burn === 'stop') {
      made = stopBurn(x, v, body);
      why = 'Nothing can stand still here: space itself is dragged round the hole.';
    } else {
      made = 'periapsis' in report && Number.isFinite(report.periapsis) ? periapsisBurn(x, v, body, report.periapsis) : null;
      why = 'No burn along the present motion puts the closest approach there.';
    }
    if (!made) return refuse(w, why);
    s[9] = made.vel[0];
    s[10] = made.vel[1];
    s[11] = made.vel[2];
    if (hole >= 0) frames.toScene(s, 9);
    for (let c = 0; c < 3; c++) w.vel[3 * i + c] = s[9 + c]! + w.vel[3 * primary + c]!;
    pilotIs(w.meta[i]!.id);
    deltaV += rapidity(made.deltaV);
    cache = null;
  };

  const readout = (w: World, i: number): ProbeReadout => {
    locate(w, i);
    const rate = rateOf(w, i);
    const { x, v } = stateOf();
    const setting = engines.get(w.meta[i]!.id);
    // Rev 2: the slow part depends on the ship's state relative to its hole (s[0..5], in the
    // hole's own frame, so the hole's position, velocity and spin direction are all in it), on
    // the hole itself, and on where every other body that pulls is (their tides). The first
    // version keyed only on the ship's absolute state, and a hole moved while paused left the
    // read-out stale.
    const parts: number[] = [s[0]!, s[1]!, s[2]!, s[3]!, s[4]!, s[5]!, w.vel[3 * i]!, w.vel[3 * i + 1]!, w.vel[3 * i + 2]!, hole, primary, mass, a, potential];
    if (hole >= 0) parts.push(w.chi[3 * hole]!, w.chi[3 * hole + 1]!, w.chi[3 * hole + 2]!);
    for (let k = 0; k < w.count; k++) {
      if (k === i || k === hole || w.meta[k]!.kind === 'probe') continue;
      parts.push(k, w.mass[k]!, w.pos[3 * k]! - w.pos[3 * i]!, w.pos[3 * k + 1]! - w.pos[3 * i + 1]!, w.pos[3 * k + 2]! - w.pos[3 * i + 2]!);
    }
    const key = parts.join(',');
    let slow = cache !== null && cache.key === key ? cache.readout : null;
    if (!slow) {
      const body = holeNow();
      let stretch = 0;
      let squeeze = 0;
      let orbit: ProbeOrbit | null = null;
      let toHorizon: number | null = null;
      let remaining: number | null = null;
      let hover: number | null = null;
      let speed = Math.min(1, Math.hypot(w.vel[3 * i]!, w.vel[3 * i + 1]!, w.vel[3 * i + 2]!));
      let radius = 0;
      let horizon = 0;
      let inside = false;
      const others: number[] = [0, 0, 0, 0, 0, 0, 0, 0, 0];
      for (let k = 0; k < w.count; k++) {
        if (k === i || k === hole || !(w.mass[k]! > 0) || w.meta[k]!.kind === 'probe') continue;
        s[9] = w.pos[3 * k]! - w.pos[3 * i]!;
        s[10] = w.pos[3 * k + 1]! - w.pos[3 * i + 1]!;
        s[11] = w.pos[3 * k + 2]! - w.pos[3 * i + 2]!;
        if (hole >= 0) frames.toHole(s, 9);
        addNewtonTide(others, s[9]!, s[10]!, s[11]!, w.mass[k]!);
      }
      if (hole >= 0) {
        radius = radiusNow();
        horizon = horizonRadius(body);
        inside = radius < horizon;
        speed = sliceSpeed(x[0], x[1], x[2], v[0], v[1], v[2], mass, a);
        const g = hoverGravity(x[0], x[1], x[2], mass, a);
        hover = Number.isFinite(g) ? g : null;
        // The ship's own frame: T02's tetrad for its four-velocity, legs along the orbital frame.
        if (!planeNormalInto(s, 9, x[0], x[1], x[2], v[0], v[1], v[2])) { s[9] = 0; s[10] = 0; s[11] = 1; }
        orbitalFrameInto(axes, x[0], x[1], x[2], v[0], v[1], v[2], s[9]!, s[10]!, s[11]!);
        const frame = tetradFor(x, [1, v[0], v[1], v[2]], { forward: [axes[0]!, axes[1]!, axes[2]!], right: [-axes[3]!, -axes[4]!, -axes[5]!], up: [axes[6]!, axes[7]!, axes[8]!] }, [
          { mass, chi: [0, 0, mass > 0 ? a / mass : 0], pos: [0, 0, 0], vel: [0, 0, 0] },
        ]);
        const own = tides(x, frame.tetrad, body);
        // The other bodies' Newtonian tides, put on the same legs by their spatial parts: an approximation.
        const tensor = own.tensor.slice();
        const legs: readonly Vec4[] = [frame.tetrad[1], frame.tetrad[2], frame.tetrad[3]];
        for (let p = 0; p < 3; p++) {
          for (let q = 0; q < 3; q++) {
            let sum = 0;
            for (let m = 0; m < 3; m++) for (let n = 0; n < 3; n++) sum += others[3 * m + n]! * legs[p]![m + 1]! * legs[q]![n + 1]!;
            tensor[3 * p + q] = tensor[3 * p + q]! + sum;
          }
        }
        const felt = tidesOf(tensor);
        stretch = felt.stretch;
        squeeze = felt.squeeze;
        const facts = orbitFacts(x, v, body);
        // Since plan T02's Rev 2 a velocity at or beyond the local light cone has no momentum
        // (NaN, on purpose); such a state has no orbit to describe (`timelike` false), and the
        // panel gets none.
        orbit = facts.timelike
          ? { kind: facts.kind, periapsis: facts.periapsis, apoapsis: facts.apoapsis, energy: facts.energy, lz: facts.lz }
          : null;
        if (orbit !== null && facts.kind === 'plunging') toHorizon = timeToRadius(x, v, body, horizon)?.proper ?? null;
        if (inside) remaining = timeToRadius(x, v, body, endRadius(body))?.proper ?? null;
      } else {
        const felt = tidesOf(others);
        stretch = felt.stretch;
        squeeze = felt.squeeze;
      }
      slow = {
        id: w.meta[i]!.id, t: 0, far: 0, tau: 0, rate: 0, speed, holeId: hole >= 0 ? w.meta[hole]!.id : null, holeMass: hole >= 0 ? w.mass[hole]! : 0, horizon, radius, inside,
        primaryId: primary >= 0 ? w.meta[primary]!.id : null, localGravity: pull, distance, hoverGravity: hover, engine: 'off', thrust: 0, deltaV: 0, hold: false, limit: null,
        stretch, squeeze, orbit, toHorizon, remaining,
      };
      cache = { key, readout: slow };
    }
    const running = setting !== undefined && Math.hypot(setting[0]!, setting[1]!, setting[2]!) > 0;
    const engine = hold ? 'hold' : !running ? 'off' : setting[3] === 1 ? 'push' : 'thrust';
    pilotIs(w.meta[i]!.id);
    if (!Number.isFinite(farOrigin)) farOrigin = w.t - w.tau[i]!;
    return { ...slow, t: w.t, far: w.t - farOrigin, tau: w.tau[i]!, rate, engine, thrust: engine === 'off' ? 0 : applied, deltaV, hold, limit: Number.isFinite(limit) ? limit : null };
  };

  return {
    rates: {
      // The world's own clocks: entry i is body i's proper time, and stays with the body.
      state: world.tau,
      size: (w: World): number => w.count,
      rate(w: World, out: Float64Array): void {
        const n = w.count;
        for (let i = 0; i < n; i++) {
          if (w.meta[i]!.kind !== 'probe') {
            out[i] = 0;
            continue;
          }
          locate(w, i);
          out[i] = rateOf(w, i);
        }
      },
    },

    accel(w: World, out: Float64Array): void {
      const pilot = pilotIndex(w);
      if (pilot >= 0) {
        applied = 0;
        const setting = engines.get(w.meta[pilot]!.id);
        if (claimed || hold || setting !== undefined) {
          locate(w, pilot);
          if (claimed && hole >= 0) {
            // The same term as T07's law 2, which the core has just cleared for a claimed body.
            geodesicAccelInto(s, 6, s[0]!, s[1]!, s[2]!, s[3]!, s[4]!, s[5]!, mass, a);
            addTo(out, pilot, 6, w.mass[hole]! / mass);
          }
          if (hold) applied = holdStill(w, out, pilot);
          else if (setting !== undefined) applied = thrust(w, out, pilot, setting);
        }
      }
      if (engines.size > (pilot >= 0 && engines.has(w.meta[pilot]!.id) ? 1 : 0)) {
        // Probes nobody is flying may be given an engine by command too.
        evalWorld = w;
        evalOut = out;
        evalPilot = pilot;
        engines.forEach(otherEngine);
      }
    },

    afterStep(w: World): void {
      if (engines.size > 0) {
        evalWorld = w;
        engines.forEach(refreshEngine);
      }
      const i = pilotIndex(w);
      if (i < 0) return;
      const id = w.meta[i]!.id;
      const tau = w.tau[i]!;
      pilotIs(id);
      // The engine's proper acceleration, summed over the ship's own time: rapidity gained.
      if (Number.isFinite(tauSeen) && tau > tauSeen) deltaV += applied * (tau - tauSeen);
      tauSeen = tau;
      locate(w, i);
      if (hole < 0) return;
      const body = holeNow();
      const r = radiusNow();
      const inside = r < horizonRadius(body);
      if (inside && tauAtHorizon === null) tauAtHorizon = tau;
      if (hold && (inside || 1 - 2 * field.H < HOLD_MARGIN)) {
        hold = false;
        refuse(w, inside ? 'Inside the horizon nothing can hold still. The engines are off.' : 'This close to the hole nothing can hold still. The engines are off.');
      }
      if (inside && r <= endRadius(body)) {
        lost = { id, holeId: w.meta[hole]!.id, t: w.t, tau, tauAtHorizon };
        w.emit({ type: 'probe-lost', t: w.t, bodyId: id });
        engines.delete(id);
        hold = false;
        claimed = false;
        cache = null;
        w.removeBody(i);
      }
    },

    claims(w: World, index: number): boolean {
      if (!w.meta[index]!.piloted) return false;
      // The core asks after every load, edit and step: the place to see a new ship before its first step.
      pilotIs(w.meta[index]!.id);
      if (!Number.isFinite(tauSeen)) tauSeen = w.tau[index]!;
      if (!Number.isFinite(farOrigin)) farOrigin = w.t - w.tau[index]!;
      locate(w, index);
      claimed = insideNow();
      return claimed;
    },

    onCommand(cmd: SimCommand, w: World): void {
      if (cmd.type !== 'thrust') return;
      const i = typeof cmd.id === 'string' ? w.indexOf(cmd.id) : -1;
      if (i < 0 || w.meta[i]!.kind !== 'probe') return refuse(w, 'Only a probe has an engine.');
      setEngine(w, i, cmd.accel, 0);
    },

    onReport(payload: unknown, w: World): void {
      if (typeof payload !== 'object' || payload === null) return;
      const report = payload as ProbeReport;
      if (report.type === 'limit') {
        limit = typeof report.accel === 'number' && report.accel > 0 && Number.isFinite(report.accel) ? report.accel : Infinity;
      } else if (report.type === 'hold') {
        if (!report.on) {
          hold = false;
          return;
        }
        const i = pilotIndex(w);
        if (i < 0) return refuse(w, 'There is no ship to fly.');
        locate(w, i);
        if (insideNow()) return refuse(w, 'Inside the horizon nothing can hold still.');
        if (hole >= 0 && 1 - 2 * kerrField(field, s[0]!, s[1]!, s[2]!, mass, a).H < HOLD_MARGIN) return refuse(w, 'This close to the hole nothing can hold still.');
        hold = true;
        engines.delete(w.meta[i]!.id);
      } else if (report.type === 'burn') {
        burn(w, report);
      } else if (report.type === 'push') {
        const i = pilotIndex(w);
        if (i < 0) return refuse(w, 'There is no ship to fly.');
        setEngine(w, i, report.accel, 1);
      }
    },

    snapshot(w: World, extras: Record<string, unknown>): void {
      const i = pilotIndex(w);
      // With the ship gone (undone, deleted, lost) the next one, even under the same id, starts afresh.
      if (i < 0) pilotSeen = null;
      const extra: ProbeExtra = { ship: i >= 0 ? readout(w, i) : null, lost };
      extras[PROBE_SYSTEM_ID] = extra;
    },
  };
}

export const systems: SimSystemDef[] = [{ id: PROBE_SYSTEM_ID, order: 40, create: createProbeSystem }];
