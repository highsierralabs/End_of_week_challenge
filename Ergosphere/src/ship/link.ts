// From the pilot's wishes to the worker's commands (plan T19): watches the pilot store and the
// snapshots, and sends `thrust` commands and `probe` reports through the app's services. Also
// the actions the panel's buttons call: launch, board, leave, hold, burn.
//
// The one thing to know before changing anything: a command restarts the worker's integrator,
// so nothing here sends one that would change nothing. The engine's setting is sent when the
// pilot's wish differs from what was last sent by more than two percent, not every frame. The
// throttle is a multiple of the local pull of gravity, which changes as the ship moves; that is
// why a held key near a hole re-sends now and then, and why the same throttle is usable from a
// stellar hole to M87*.
import { type Vec3, ZERO3, cross, norm, scale, sub } from '../contracts/math';
import { type Body, type ProbeBody } from '../contracts/scene';
import { OFF_POS, OFF_VEL, holesOf, vecOf, type SimSnapshot } from '../contracts/sim';
import { type AppServices } from '../contracts/ui';
import { holeFrame } from '../physics/kerr/field';
import { horizonRadius } from '../physics/kerr/radii';
import { circularizeBurn } from '../physics/probe/autopilot';
import { accelFromG } from '../physics/probe/units';
import { PROBE_SYSTEM_ID, probeExtraOf, type ProbeReadout, type ProbeReport } from '../sim/systems/probe/types';
import { LOCK_AXES, SHIP_RIG_ID, pilot as sharedPilot, type Pilot } from './pilot';

/** A wish is re-sent when any component differs from what was sent by more than this fraction of its size. */
export const RESEND_FRACTION = 0.02;
/** The worker is believed about an engine it switched off only after this many snapshots since the last command, so that a snapshot already on its way is not taken for an answer. */
const SETTLE_SNAPSHOTS = 3;

type Wish = { readonly kind: 'off' } | { readonly kind: 'thrust' | 'push'; readonly accel: Vec3 };

function differs(a: Wish, b: Wish | null): boolean {
  if (!b || a.kind !== b.kind) return true;
  if (a.kind === 'off' || b.kind === 'off') return false;
  const size = Math.max(norm(a.accel), norm(b.accel));
  return norm(sub(a.accel, b.accel)) > RESEND_FRACTION * size;
}

const mat = (m: readonly number[], v: Vec3): Vec3 => [m[0]! * v[0] + m[1]! * v[1] + m[2]! * v[2], m[3]! * v[0] + m[4]! * v[1] + m[5]! * v[2], m[6]! * v[0] + m[7]! * v[1] + m[8]! * v[2]];
const matT = (m: readonly number[], v: Vec3): Vec3 => [m[0]! * v[0] + m[3]! * v[1] + m[6]! * v[2], m[1]! * v[0] + m[4]! * v[1] + m[7]! * v[2], m[2]! * v[0] + m[5]! * v[1] + m[8]! * v[2]];

/** The ship's read-out in the newest snapshot, or null. */
export function shipReadout(app: Pick<AppServices, 'snapshot'>): ProbeReadout | null {
  const snap = app.snapshot.peek();
  return snap ? (probeExtraOf(snap.extras)?.ship ?? null) : null;
}

/** Send a report to the probe system. */
export function tellProbe(app: Pick<AppServices, 'send'>, payload: ProbeReport): void {
  app.send({ type: 'report', system: PROBE_SYSTEM_ID, payload });
}

/** The thrust the pilot's throttle stands for now, in sim units: the throttle times the local pull of gravity, or times one g where nothing pulls. */
export function throttleAccel(throttle: number, ship: Pick<ProbeReadout, 'localGravity'>): number {
  return throttle * (ship.localGravity > 0 ? ship.localGravity : accelFromG(1));
}

/** The links attached, per app and pilot store, with how many callers hold each (Rev 3). */
const links = new WeakMap<object, Map<Pilot, { holders: number; readonly stop: () => void }>>();

/**
 * Keep the worker's engine in step with the pilot store until the function returned is called.
 * Idempotent (Rev 3): a second call for the same app and pilot store shares the link already
 * there, so the ship panel and the touch controls can each attach one and every engine command
 * is still sent once. The link stops when every caller has let go.
 */
export function attachPilot(app: AppServices, pilot: Pilot = sharedPilot): () => void {
  let perApp = links.get(app);
  if (!perApp) {
    perApp = new Map();
    links.set(app, perApp);
  }
  const map = perApp;
  let entry = map.get(pilot);
  if (!entry) {
    entry = { holders: 0, stop: linkPilot(app, pilot) };
    map.set(pilot, entry);
  }
  const held = entry;
  held.holders++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--held.holders > 0) return;
    held.stop();
    if (map.get(pilot) === held) map.delete(pilot);
  };
}

/** Attach the pilot link for the life of the page, once per app and pilot store, however often it is called. */
export function ensurePilotLink(app: AppServices, pilot: Pilot = sharedPilot): void {
  let kept = ensured.get(app);
  if (!kept) {
    kept = new Set();
    ensured.set(app, kept);
  }
  if (kept.has(pilot)) return;
  kept.add(pilot);
  attachPilot(app, pilot);
}
/** The app and pilot pairs `ensurePilotLink` holds a link for, never let go. */
const ensured = new WeakMap<object, Set<Pilot>>();

function linkPilot(app: AppServices, pilot: Pilot): () => void {
  let sent: Wish | null = null;
  let sentFor: string | null = null;
  let limitSent: number | null | undefined;
  let since = 0;
  let busy = false;

  const sync = (): void => {
    if (busy) return;
    busy = true;
    try {
      const ship = shipReadout(app);
      if (!ship) {
        sent = null;
        sentFor = null;
        limitSent = undefined;
        return;
      }
      if (ship.id !== sentFor) {
        sentFor = ship.id;
        sent = null;
        limitSent = undefined;
      }
      const limit = pilot.limitG.peek();
      if (limit !== limitSent) {
        limitSent = limit;
        tellProbe(app, { type: 'limit', accel: limit !== null && limit > 0 ? accelFromG(limit) : null });
      }
      // The keys count only while the view is the ship's.
      const aboard = app.camera.pose().rig === SHIP_RIG_ID;
      const keys = aboard ? pilot.keys.peek() : ZERO3;
      const size = throttleAccel(pilot.throttle.peek(), ship);
      // The worker ended a burn by itself (a retrograde burn that brought the ship to a stop): take the lock off here too.
      if (sent?.kind === 'thrust' && ship.engine === 'off' && since >= SETTLE_SNAPSHOTS && pilot.lock.peek() !== 'off') {
        sent = { kind: 'off' };
        pilot.lock.value = 'off';
      }
      const lock = pilot.lock.peek();
      const wish: Wish = norm(keys) > 0 ? { kind: 'push', accel: scale(keys, size) } : lock !== 'off' ? { kind: 'thrust', accel: scale(LOCK_AXES[lock], size) } : { kind: 'off' };
      // Nothing was ever asked of this ship: its engine is as the scene or the autopilot left it.
      if (wish.kind === 'off' && sent === null) return;
      if (!differs(wish, sent)) return;
      if (wish.kind === 'push') tellProbe(app, { type: 'push', accel: wish.accel });
      else app.send({ type: 'thrust', id: ship.id, accel: wish.kind === 'thrust' ? wish.accel : ZERO3 });
      sent = wish;
      since = 0;
    } finally {
      busy = false;
    }
  };

  const stops = [
    app.snapshot.subscribe(() => { since++; sync(); }),
    pilot.lock.subscribe(sync),
    pilot.keys.subscribe(sync),
    pilot.throttle.subscribe(sync),
    pilot.limitG.subscribe(sync),
  ];
  return () => { for (const stop of stops) stop(); };
}

/** An id for a new ship that no body of the snapshot has. */
function freshId(snapshot: SimSnapshot | null): string {
  const taken = new Set(snapshot ? snapshot.meta.map((m) => m.id) : []);
  if (!taken.has('ship')) return 'ship';
  let n = 2;
  while (taken.has(`ship-${n}`)) n++;
  return `ship-${n}`;
}

/**
 * The probe a "launch" puts into the scene: at `at` (normally where the free camera is), on a
 * circular orbit round the heaviest hole's pull where one exists there, otherwise at rest
 * relative to it. A point inside a horizon, or with no hole in the scene, is taken as it is,
 * at rest. Pure.
 */
export function shipAt(snapshot: SimSnapshot | null, at: Vec3): ProbeBody {
  const base: ProbeBody = { kind: 'probe', id: freshId(snapshot), name: 'Ship', mass: 0, pos: at, vel: [0, 0, 0], tau: 0, piloted: true };
  if (!snapshot) return base;
  // The hole whose potential is deepest at the point, as the worker chooses.
  let best: ReturnType<typeof holesOf>[number] | null = null;
  let depth = 0;
  for (const h of holesOf(snapshot)) {
    const d = norm(sub(at, h.hole.pos));
    if (d > 0 && h.hole.mass / d > depth) {
      depth = h.hole.mass / d;
      best = h;
    }
  }
  if (!best) return base;
  const frame = holeFrame(best.hole);
  const x = mat(frame.rot, sub(at, best.hole.pos));
  let pos = at;
  let own = x;
  // Not on top of the horizon: a launch from just outside it starts at 1.2 horizon radii along the same line.
  const horizon = horizonRadius(frame.hole);
  if (norm(x) < 1.2 * horizon && norm(x) > horizon) {
    own = scale(x, (1.2 * horizon) / norm(x));
    pos = [best.hole.pos[0] + matT(frame.rot, own)[0], best.hole.pos[1] + matT(frame.rot, own)[1], best.hole.pos[2] + matT(frame.rot, own)[2]];
  }
  // A start in the hole's equatorial plane turns with the spin; elsewhere the plane goes through the spin axis.
  const seed = norm(cross(own, [0, 0, 1])) > 1e-9 * norm(own) ? cross([0, 0, 1], own) : ([1, 0, 0] as Vec3);
  const burn = circularizeBurn(own, scale(seed, 1e-6 / (norm(seed) || 1)), frame.hole);
  const v = burn ? matT(frame.rot, burn.vel) : ZERO3;
  return { ...base, pos, vel: [v[0] + best.hole.vel[0], v[1] + best.hole.vel[1], v[2] + best.hole.vel[2]] };
}

/** The piloted probe of the newest snapshot: its id, or null. */
export function pilotedId(app: Pick<AppServices, 'snapshot'>): string | null {
  return app.snapshot.peek()?.meta.find((m) => m.piloted)?.id ?? null;
}

/** Put a ship where the camera is (one undoable step) and take its seat. With a ship already in the scene, just take its seat. */
export function launchShip(app: AppServices, pilot: Pilot = sharedPilot): void {
  if (pilotedId(app) === null) {
    const snapshot = app.snapshot.peek();
    const camera = app.camera.state();
    const heaviest = snapshot ? holesOf(snapshot)[0] : undefined;
    const at: Vec3 = camera ? camera.pos : heaviest ? [heaviest.hole.pos[0] + 20 * heaviest.hole.mass, heaviest.hole.pos[1], heaviest.hole.pos[2]] : ZERO3;
    const body: Body = shipAt(snapshot, at);
    app.edit('Launch ship', { type: 'addBody', body });
    app.select(body.id);
  }
  boardShip(app, pilot);
}

/** Change the view to the ship's, facing the hole. */
export function boardShip(app: AppServices, pilot: Pilot = sharedPilot): void {
  app.camera.setRig(SHIP_RIG_ID);
  pilot.look.value = 'hole';
}

/** Back to the free camera, looking at the ship from outside. */
export function leaveShip(app: AppServices): void {
  const id = pilotedId(app);
  app.camera.setRig('orbit');
  if (id !== null) app.camera.focus(id);
}

/** Start or stop holding the ship still. Starting takes the engine over, so the direction lock comes off first. */
export function holdShip(app: AppServices, on: boolean, pilot: Pilot = sharedPilot): void {
  if (on) pilot.lock.value = 'off';
  tellProbe(app, { type: 'hold', on });
}

/** Engines off: the lock, any hold, and the worker's engine whoever set it. */
export function enginesOff(app: AppServices, pilot: Pilot = sharedPilot): void {
  pilot.lock.value = 'off';
  const ship = shipReadout(app);
  if (!ship) return;
  if (ship.hold) tellProbe(app, { type: 'hold', on: false });
  if (ship.engine === 'thrust' || ship.engine === 'push') app.send({ type: 'thrust', id: ship.id, accel: ZERO3 });
}

/** Where the snapshot has the piloted probe and what it is moving at: for views that draw it. */
export function shipState(snapshot: SimSnapshot): { readonly pos: Vec3; readonly vel: Vec3 } | null {
  const i = snapshot.meta.findIndex((m) => m.piloted);
  return i < 0 ? null : { pos: vecOf(snapshot, i, OFF_POS), vel: vecOf(snapshot, i, OFF_VEL) };
}
