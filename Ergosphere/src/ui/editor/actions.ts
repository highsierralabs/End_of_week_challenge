// Everything the editor can do to the scene (plan T15): one function per control, each turning
// what the visitor asked for into exactly one undoable `edit` on the app's services. No page.
//
// The one thing to know before changing anything: a control never builds an edit command
// itself. It calls one of these, and each of these calls `app.edit` once or not at all, with a
// fixed label per kind of change. The store joins edits of one body under one label that follow
// each other closely into a single undo step, which is what makes a drag one step; a label that
// varied with the value would make every frame of a drag its own step. All values are sim units
// and are read from the live snapshot at the moment of the call, so an edit made while time
// runs starts from where the body is now.
import { norm, type Vec3 } from '../../contracts/math';
import { SPIN_MAX, type DiskSpec } from '../../contracts/physics';
import { type BodyPatch } from '../../contracts/sim';
import { type AppServices } from '../../contracts/ui';
import { type StarType, inSimUnits } from '../../data/types';
import { DEFAULT_DISK } from './derived';
import {
  type BodyView,
  type ElementKey,
  type NewBodySpec,
  type PlacementCamera,
  MASS_MAX,
  MASS_MIN,
  SPEED_MAX,
  addRefusal,
  bodyOf,
  capSpeed,
  chiFromPolar,
  circularVelocity,
  copyOf,
  elementForm,
  escapeVelocity,
  fromRelative,
  heldBodiesOf,
  newBody,
  orbitAxisAbout,
  relativeTo,
  spinPolar,
  stateOfElements,
  withElement,
} from './model';

/** What came of an action: done (perhaps with something the visitor should know), or not done and why. */
export type Outcome =
  | { readonly ok: true; readonly notice?: string; readonly id?: string }
  | { readonly ok: false; readonly reason: string };

/** The part of the services the actions use; the tests hand in a recorder. */
export type ActionServices = Pick<AppServices, 'snapshot' | 'edit'> & { readonly camera?: Pick<AppServices['camera'], 'pose' | 'state'> };

const DONE: Outcome = { ok: true };
const GONE: Outcome = { ok: false, reason: 'That body is no longer in the scene.' };
const TOO_FAST = `That would be faster than this sandbox allows. The speed is held at ${SPEED_MAX} of light speed.`;

/** The undo labels, one per kind of change. They are what the visitor reads beside Undo. */
export const LABELS = {
  rename: 'Rename',
  mass: 'Change mass',
  radius: 'Change radius',
  temperature: 'Change temperature',
  starType: 'Change star type',
  spin: 'Change spin',
  spinAxis: 'Turn spin axis',
  disk: 'Switch disk',
  diskRate: 'Change accretion rate',
  diskSize: 'Change disk size',
  diskColour: 'Change disk colour',
  position: 'Move',
  velocity: 'Change velocity',
  orbit: 'Change orbit',
  circularize: 'Circularize',
  escape: 'Set escape speed',
  stop: 'Stop',
  add: 'Add body',
  copy: 'Copy body',
  remove: 'Delete body',
} as const;

export interface EditorActions {
  rename(id: string, name: string): Outcome;
  setMass(id: string, mass: number): Outcome;
  setRadius(id: string, radius: number): Outcome;
  setTemperature(id: string, kelvin: number): Outcome;
  /** Give a star the mass, radius and temperature of a star type. */
  setStarType(id: string, type: StarType): Outcome;
  /** Spin size, keeping the axis (`keep` is the axis to use while the hole has no spin). */
  setSpinSize(id: string, size: number, keep: { readonly tilt: number; readonly turn: number }): Outcome;
  /** Spin axis as two angles, keeping the size. With no spin there is nothing to turn: no edit. */
  setSpinAxis(id: string, tilt: number, turn: number): Outcome;
  /** Turn the spin axis to the axis `otherId` goes round the hole about. */
  alignSpin(id: string, otherId: string): Outcome & { readonly axis?: Vec3 };
  setDiskOn(id: string, on: boolean): Outcome;
  patchDisk(id: string, patch: Partial<DiskSpec>, label: string): Outcome;
  /** Position as seen from `refId` (null: the scene's own frame). */
  setPosition(id: string, pos: Vec3, refId: string | null): Outcome;
  setVelocity(id: string, vel: Vec3, refId: string | null): Outcome;
  /** One field of the orbit about `centreId`. */
  setElement(id: string, centreId: string, key: ElementKey, value: number): Outcome;
  circularize(id: string, centreId: string): Outcome;
  setEscapeSpeed(id: string, centreId: string): Outcome;
  /** At rest relative to `refId`, or in the scene's frame for null. */
  stop(id: string, refId: string | null): Outcome;
  add(spec: NewBodySpec): Outcome;
  duplicate(id: string): Outcome;
  remove(id: string): Outcome;
}

const usable = (x: number): boolean => Number.isFinite(x);
const usable3 = (v: Vec3): boolean => usable(v[0]) && usable(v[1]) && usable(v[2]);

export function createActions(app: ActionServices): EditorActions {
  const body = (id: string): BodyView | null => bodyOf(app.snapshot.peek(), id);
  const patch = (label: string, id: string, p: BodyPatch): void => app.edit(label, { type: 'editBody', id, patch: p });

  /** The camera for placing a new body, or null when there is none yet. */
  const placement = (): { readonly focus: string | null; readonly camera: PlacementCamera | null } => {
    try {
      const state = app.camera?.state() ?? null;
      const focus = app.camera?.pose().target ?? null;
      const right = state?.tetrad[1];
      return { focus, camera: state && right ? { pos: state.pos, right: [right[1], right[2], right[3]] } : null };
    } catch {
      // A camera that is not ready is no reason to refuse an add: place without it.
      return { focus: null, camera: null };
    }
  };

  /** Send a new position and velocity, the velocity held below light speed. */
  const move = (label: string, id: string, pos: Vec3 | null, vel: Vec3 | null): Outcome => {
    if ((pos && !usable3(pos)) || (vel && !usable3(vel))) return { ok: false, reason: 'That is not a place or a speed the scene can hold.' };
    const held = vel ? capSpeed(vel) : null;
    patch(label, id, { ...(pos ? { pos } : {}), ...(held ? { vel: held.vel } : {}) });
    return held?.capped ? { ok: true, notice: TOO_FAST } : DONE;
  };

  return {
    rename(id, name) {
      const b = body(id);
      if (!b) return GONE;
      const next = name.trim().slice(0, 80);
      if (!next) return { ok: false, reason: 'A body needs a name.' };
      if (next === b.name) return DONE;
      patch(LABELS.rename, id, { name: next });
      return DONE;
    },

    setMass(id, mass) {
      const b = body(id);
      if (!b) return GONE;
      // A probe pulls on nothing: its mass may be zero. Everything else must weigh something.
      const least = b.kind === 'probe' ? 0 : MASS_MIN;
      if (!usable(mass) || mass < least || mass > MASS_MAX) return { ok: false, reason: 'That mass is outside what the scene can hold.' };
      patch(LABELS.mass, id, { mass });
      return DONE;
    },

    setRadius(id, radius) {
      const b = body(id);
      if (!b) return GONE;
      if (!usable(radius) || !(radius > 0)) return { ok: false, reason: 'A radius must be more than zero.' };
      patch(LABELS.radius, id, { radius });
      return DONE;
    },

    setTemperature(id, kelvin) {
      if (!body(id)) return GONE;
      if (!usable(kelvin) || !(kelvin > 0)) return { ok: false, reason: 'A temperature must be more than zero.' };
      patch(LABELS.temperature, id, { temperature: kelvin });
      return DONE;
    },

    setStarType(id, type) {
      const b = body(id);
      if (!b) return GONE;
      if (b.kind !== 'star') return { ok: false, reason: 'Only a star has a star type.' };
      patch(LABELS.starType, id, { mass: inSimUnits(type.mass), radius: inSimUnits(type.radius), temperature: type.teff.value });
      return DONE;
    },

    setSpinSize(id, size, keep) {
      const b = body(id);
      if (!b) return GONE;
      if (!usable(size)) return { ok: false, reason: 'That is not a spin.' };
      const now = spinPolar(b.chi, keep);
      patch(LABELS.spin, id, { chi: chiFromPolar(size, now.tilt, now.turn) });
      return size > SPIN_MAX ? { ok: true, notice: `Spin is held at ${SPIN_MAX}, the most a hole fed by a disk can reach.` } : DONE;
    },

    setSpinAxis(id, tilt, turn) {
      const b = body(id);
      if (!b) return GONE;
      if (!usable(tilt) || !usable(turn)) return { ok: false, reason: 'That is not a direction.' };
      const size = norm(b.chi);
      // Without spin the axis is only remembered by the panel; the scene has nothing to change.
      if (!(size > 0)) return DONE;
      patch(LABELS.spinAxis, id, { chi: chiFromPolar(size, tilt, turn) });
      return DONE;
    },

    alignSpin(id, otherId) {
      const b = body(id);
      const other = body(otherId);
      if (!b || !other) return GONE;
      const axis = orbitAxisAbout(b, other);
      if (!axis) return { ok: false, reason: `${other.name} is not going round ${b.name}, so there is no orbit to line up with.` };
      const size = norm(b.chi);
      if (size > 0) {
        const p = spinPolar(axis);
        patch(LABELS.spinAxis, id, { chi: chiFromPolar(size, p.tilt, p.turn) });
      }
      return { ok: true, axis };
    },

    setDiskOn(id, on) {
      const b = body(id);
      if (!b) return GONE;
      if (b.kind !== 'blackhole') return { ok: false, reason: 'Only a black hole has a disk here.' };
      if ((b.disk !== null) === on) return DONE;
      patch(LABELS.disk, id, { disk: on ? DEFAULT_DISK : null });
      return DONE;
    },

    patchDisk(id, change, label) {
      const b = body(id);
      if (!b) return GONE;
      if (!b.disk) return { ok: false, reason: 'This hole has no disk.' };
      const next: DiskSpec = { ...b.disk, ...change };
      const kelvinOk = next.displayKelvin === null || (usable(next.displayKelvin) && next.displayKelvin >= 500 && next.displayKelvin <= 1e5);
      if (!usable(next.mdot) || !(next.mdot > 0) || next.mdot > 100 || !usable(next.outer) || !(next.outer > 0) || next.outer > 1e6 || !kelvinOk) {
        return { ok: false, reason: 'That is outside what a disk can be set to here.' };
      }
      patch(label, id, { disk: next });
      return DONE;
    },

    setPosition(id, pos, refId) {
      const b = body(id);
      const ref = refId === null ? null : body(refId);
      if (!b || (refId !== null && !ref)) return GONE;
      return move(LABELS.position, id, fromRelative({ pos, vel: [0, 0, 0] }, ref).pos, null);
    },

    setVelocity(id, vel, refId) {
      const b = body(id);
      const ref = refId === null ? null : body(refId);
      if (!b || (refId !== null && !ref)) return GONE;
      return move(LABELS.velocity, id, null, fromRelative({ pos: [0, 0, 0], vel }, ref).vel);
    },

    setElement(id, centreId, key, value) {
      const b = body(id);
      const centre = body(centreId);
      if (!b || !centre) return GONE;
      const form = elementForm(b, centre);
      if (!form) return { ok: false, reason: `${b.name} has no orbit about ${centre.name} to change. Circularize it first.` };
      if (!usable(value)) return { ok: false, reason: 'That is not a number.' };
      if ((key === 'a' || key === 'q') && !(value > 0)) return { ok: false, reason: 'The size of an orbit must be more than zero.' };
      const next = stateOfElements(withElement(form, key, value), centre, b.mass);
      return move(LABELS.orbit, id, next.pos, next.vel);
    },

    circularize(id, centreId) {
      const b = body(id);
      const centre = body(centreId);
      if (!b || !centre) return GONE;
      if (!(centre.mass > 0)) return { ok: false, reason: `${centre.name} has no mass to go round.` };
      if (!(norm(relativeTo(b, centre).pos) > 0)) return { ok: false, reason: `${b.name} is at the centre of ${centre.name}. Move it away first.` };
      const v = circularVelocity(b, centre);
      patch(LABELS.circularize, id, { vel: v.vel });
      return v.capped ? { ok: true, notice: `This close, a circular orbit would be faster than this sandbox allows. ${b.name} is moving as fast as it may.` } : DONE;
    },

    setEscapeSpeed(id, centreId) {
      const b = body(id);
      const centre = body(centreId);
      if (!b || !centre) return GONE;
      if (!(centre.mass > 0)) return { ok: false, reason: `${centre.name} has no mass to escape from.` };
      if (!(norm(relativeTo(b, centre).pos) > 0)) return { ok: false, reason: `${b.name} is at the centre of ${centre.name}. Move it away first.` };
      const v = escapeVelocity(b, centre);
      patch(LABELS.escape, id, { vel: v.vel });
      return v.capped ? { ok: true, notice: TOO_FAST } : DONE;
    },

    stop(id, refId) {
      const b = body(id);
      const ref = refId === null ? null : body(refId);
      if (!b || (refId !== null && !ref)) return GONE;
      patch(LABELS.stop, id, { vel: ref ? ref.vel : [0, 0, 0] });
      return DONE;
    },

    add(spec) {
      // Ghosts included: a star resolved into gas still holds its id and its place in the scene.
      const bodies = heldBodiesOf(app.snapshot.peek());
      const refusal = addRefusal(spec.kind, bodies);
      if (refusal) return { ok: false, reason: refusal };
      const { focus, camera } = placement();
      const made = newBody(spec, bodies, focus, camera);
      app.edit(LABELS.add, { type: 'addBody', body: made });
      return { ok: true, id: made.id };
    },

    duplicate(id) {
      const b = body(id);
      if (!b) return GONE;
      const bodies = heldBodiesOf(app.snapshot.peek());
      const refusal = addRefusal(b.kind, bodies);
      if (refusal) return { ok: false, reason: refusal };
      const made = copyOf(b, bodies);
      app.edit(LABELS.copy, { type: 'addBody', body: made });
      return { ok: true, id: made.id };
    },

    remove(id) {
      if (!body(id)) return GONE;
      app.edit(LABELS.remove, { type: 'removeBody', id });
      return DONE;
    },
  };
}
