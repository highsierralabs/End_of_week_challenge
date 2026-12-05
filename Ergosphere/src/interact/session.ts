// The throw tool's state and behaviour, with no page in it (plan T20): what is chosen, where the
// pointer would put it, the drag in progress, the preview that the overlay and the palette both
// show, and the one edit a release makes.
//
// The one thing to know before changing anything: a throw touches the world exactly once, in
// `commit`, through one `app.edit` (a shower of several bodies is one batch), so it is one undoable step and a cancelled gesture leaves no
// trace: everything before the release lives in signals here and in nothing else. There is one
// session per app (`throwSessionFor`), shared by the tool, which feeds it pointer events, and
// the palette, which reads and sets its signals; that is how the two meet without the shell
// knowing either. The predicted path is recomputed in `refresh`, which the overlay calls once
// per frame, never per pointer event.
import { type Signal, signal } from '@preact/signals';
import { add, createRng, norm, quatRotate, scale, sub, type Vec3 } from '../contracts/math';
import { type Body } from '../contracts/scene';
import { type AppServices, type ToolPointer } from '../contracts/ui';
import { type BodyView, addRefusal, bodiesOf, bodyOf } from '../ui/editor/model';
import { type Aim, type AimSummary, readoutLines, solveAim, summarize } from './aim';
import { type WorkingPlane, type PlaneMode, clearPlacement, keepOutRadius, obstaclesFor, planeAxes, planeCentre, rayPlane, tangentAbout, workingPlane } from './geometry';
import { type ThrowChoice, type ThrownSpec, DEFAULT_CHOICE, FLUID_FEATURE, makeThrown, specOf } from './kinds';
import { SIM_TIME_S } from '../contracts/units';
import { approachAdvisorOf } from '../state/warp-advice';
import { type Prediction, type Predictor, approachTime, createPredictor } from './predict';
import { type Snap, planarDirection } from './snaps';
import { DRAG_CIRCULAR_PX, dominantAt } from './speed';
import { keepOutsideTidal } from './tidal-start';

/** The undo labels: what the visitor reads beside Undo after a throw. */
export const THROW_LABEL = 'Throw body';
export const SHOWER_LABEL = 'Throw shower';

/** Movement below this many CSS pixels is a press, not a drag: the camera's own thresholds (plan T11). */
export const DRAG_SLOP = { mouse: 3, pen: 5, touch: 8 } as const;
/** Wall milliseconds one prediction may take, so a drag never holds a frame up for long. */
export const PREDICT_BUDGET_MS = 8;
/** While time runs, a preview is recomputed at most this often, in milliseconds. */
const REPREDICT_MS = 120;
export const SHOWER_MIN = 2;
export const SHOWER_MAX = 12;

export interface NumbersForm {
  /** Distance from the body the working plane is centred on, sim lengths; null until the form is first shown. */
  readonly distance: number | null;
  /** Angle round the working plane from its first axis, radians. */
  readonly bearing: number;
  /** Speed as a multiple of the local circular speed. */
  readonly speed: number;
  /** Direction of the throw: 0 along the orbit, a quarter turn outward, radians. */
  readonly heading: number;
}

export interface ThrowPreview {
  readonly origin: 'pointer' | 'numbers';
  readonly spec: ThrownSpec;
  readonly plane: WorkingPlane;
  readonly aim: Aim;
  /** Name of the body the placement was pushed out of, or null. */
  readonly pushedBy: string | null;
  /** Name of the hole a star's place was moved away from, to a few tidal radii (tidal-start.ts), or null. */
  readonly tidalBy: string | null;
  /** The drag's length in CSS pixels (for the numbers form, the length that would give its speed). */
  readonly dragPx: number;
  /** Where the pointer is on the canvas, CSS pixels; null for the numbers form. */
  readonly pointer: { readonly x: number; readonly y: number; readonly touch: boolean } | null;
  readonly prediction: Prediction | null;
  readonly summary: AimSummary;
  readonly lines: readonly string[];
}

export interface Hover {
  readonly pos: Vec3;
  readonly pushedBy: string | null;
  readonly tidalBy: string | null;
  readonly plane: WorkingPlane;
}

export type ThrowResult = { readonly ok: true; readonly ids: readonly string[] } | { readonly ok: false; readonly reason: string };

export interface ThrowSession {
  readonly choice: Signal<ThrowChoice>;
  readonly planeMode: Signal<PlaneMode>;
  readonly snap: Signal<Snap>;
  /** Closest approach the 'periapsis' snap aims for, in gravitational radii of the body gone round. */
  readonly periapsisM: Signal<number>;
  /** Keep throwing after a throw. Off: the tool stands down after one, until re-armed. */
  readonly repeat: Signal<boolean>;
  readonly armed: Signal<boolean>;
  readonly shower: Signal<boolean>;
  readonly showerCount: Signal<number>;
  readonly numbers: Signal<NumbersForm>;
  /** True while the "by numbers" form is open: its throw is previewed on the canvas. */
  readonly numbersOpen: Signal<boolean>;
  readonly preview: Signal<ThrowPreview | null>;
  readonly hover: Signal<Hover | null>;
  /** The last thing the tool had to tell the visitor. */
  readonly notice: Signal<string>;
  /** True while the tool is the active one (the overlay is up). */
  readonly active: Signal<boolean>;

  /** The working plane now, for drawing its grid. */
  plane(): WorkingPlane;
  /** A pointer event from the camera's input layer. True takes the pointer. */
  pointer(event: ToolPointer): boolean;
  /** Abandon the gesture in progress: the pointer is gone (the input layer says so). */
  cancel(): void;
  /** The visitor calls the throw off (Escape) while the pointer is still down. True when there was one to call off. */
  abort(): boolean;
  /** Once per frame: bring the preview up to date (the numbers form's aim, the predicted path). */
  refresh(nowMs?: number): void;
  /** Throw what the numbers form describes. */
  throwNumbers(): ThrowResult;
  /** True when a gas cloud can be thrown: the fluid is built. */
  canThrowCloud(): boolean;
}

interface Gesture {
  readonly pointerId: number;
  readonly kind: 'mouse' | 'touch' | 'pen';
  readonly x0: number;
  readonly y0: number;
  readonly pos: Vec3;
  readonly pushedBy: string | null;
  readonly tidalBy: string | null;
  readonly plane: WorkingPlane;
  x: number;
  y: number;
  dir: Vec3 | null;
  px: number;
}

const DEFAULT_NUMBERS: NumbersForm = { distance: null, bearing: 0, speed: 1, heading: 0 };

/** The offsets and velocity nudges of a shower's members: deterministic for a seed. Offsets are in units of the cluster's radius, nudges in units of the throw's speed. */
export function showerPattern(count: number, seed: number): { readonly offset: readonly [number, number]; readonly nudge: readonly [number, number] }[] {
  const rng = createRng(seed);
  const out: { offset: readonly [number, number]; nudge: readonly [number, number] }[] = [];
  for (let i = 0; i < count; i++) {
    // Uniform over a disc: the square root spreads the points evenly in area.
    const r = i === 0 ? 0 : Math.sqrt(rng.next());
    const a = 2 * Math.PI * rng.next();
    const nudge: readonly [number, number] = i === 0 ? [0, 0] : [0.04 * (rng.next() - 0.5), 0.04 * (rng.next() - 0.5)];
    out.push({ offset: [r * Math.cos(a), r * Math.sin(a)], nudge });
  }
  return out;
}

export interface SessionOptions {
  /** A clock in milliseconds for the prediction's budget. Without one a prediction runs to its step limit. */
  readonly now?: () => number;
  readonly predictor?: Predictor;
}

export function createThrowSession(app: AppServices, options: SessionOptions = {}): ThrowSession {
  const now = options.now;
  const predictor = options.predictor ?? createPredictor(now);

  const choice = signal<ThrowChoice>(DEFAULT_CHOICE);
  const planeMode = signal<PlaneMode>('orbit');
  const snap = signal<Snap>('free');
  const periapsisM = signal(10);
  const repeat = signal(true);
  const armed = signal(true);
  const shower = signal(false);
  const showerCount = signal(5);
  const numbers = signal<NumbersForm>(DEFAULT_NUMBERS);
  const numbersOpen = signal(false);
  const preview = signal<ThrowPreview | null>(null);
  const hover = signal<Hover | null>(null);
  const notice = signal('');
  const active = signal(false);

  let gesture: Gesture | null = null;
  /** A pointer whose gesture was cancelled but which is still down: its later events mean nothing. */
  let deadPointer: number | null = null;
  /** The snap held by a key during the drag in progress, so `refresh` predicts the throw the pointer shows. */
  let heldSnap: Snap | null = null;
  let throws = 0;
  let dirty = false;
  let predictedAt = -Infinity;
  let seenSnapshot: unknown = null;
  let seenInputs = '';

  const bodies = (): BodyView[] => bodiesOf(app.snapshot.peek());
  /**
   * Every body the worker holds, by id, name and kind: the bodies above and also any star that
   * is resolved into gas just now (a ghost). A ghost is not aimed at or placed round, but it
   * still owns its id and its name and still counts against the scene's limit.
   */
  const everyBody = (): { id: string; name: string; kind: Body['kind'] }[] => (app.snapshot.peek()?.meta ?? []).map((m) => ({ id: m.id, name: m.name, kind: m.kind }));

  const forward = (): Vec3 => {
    try {
      return quatRotate(app.camera.pose().orientation, [0, 0, -1]);
    } catch {
      return [0, 0, -1];
    }
  };
  const focusId = (): string | null => {
    try {
      return app.camera.pose().target;
    } catch {
      return null;
    }
  };

  const planeNow = (list: readonly BodyView[] = bodies()): WorkingPlane => workingPlane(planeMode.peek(), planeCentre(list, focusId()), list, forward());

  const ownReach = (spec: ThrownSpec, plane: WorkingPlane): number => {
    // A gas cloud is not solid: it needs no room of its own.
    if (spec.kind === 'cloud') return 0;
    if (spec.kind !== 'blackhole' || spec.choice.kind !== 'blackhole') return spec.radius;
    const chi: Vec3 = spec.choice.chi ?? scale(plane.normal, spec.choice.spin);
    return keepOutRadius({ kind: 'blackhole', mass: spec.mass, chi, radius: 0 });
  };

  const say = (text: string): void => {
    notice.value = text;
    try {
      app.caption(text);
    } catch {
      // A shell with no caption line is no reason to lose the throw.
    }
  };

  /** Where the pointer at canvas point (x, y) would put the chosen body. */
  const place = (x: number, y: number, list: readonly BodyView[]): Hover | null => {
    const plane = planeNow(list);
    const ray = app.camera.rayThrough(x, y);
    const hit = rayPlane(ray, plane);
    if (!hit) return null;
    const spec = specOf(choice.peek());
    // A star starts outside a few tidal radii of the hole first, then clear of every body.
    const start = keepOutsideTidal(hit.point, spec, list, plane.normal);
    const cleared = clearPlacement(start.point, ray, obstaclesFor(list, ownReach(spec, plane)));
    return { pos: cleared.point, pushedBy: cleared.pushedBy, tidalBy: start.hole, plane };
  };

  const makePreview = (origin: 'pointer' | 'numbers', list: readonly BodyView[], plane: WorkingPlane, pos: Vec3, dir: Vec3 | null, px: number, pushedBy: string | null, tidalBy: string | null, pointer: ThrowPreview['pointer'], snapNow: Snap): ThrowPreview => {
    const spec = specOf(choice.peek());
    const aim = solveAim({ bodies: list, spec, pos, dir, dragPx: px, normal: plane.normal, snap: snapNow, periapsisM: periapsisM.peek() });
    const summary = summarize(aim, spec, null, list);
    return { origin, spec, plane, aim, pushedBy, tidalBy, dragPx: px, pointer, prediction: null, summary, lines: readoutLines(aim, summary, app.format, spec.kind, pushedBy, tidalBy) };
  };

  const bodyFor = (p: ThrowPreview, list: readonly BodyView[]): Body => makeThrown(p.spec, list, p.aim.pos, p.aim.vel, p.plane.normal);

  /** The preview with its path predicted from the scene as it is now. */
  const withPrediction = (p: ThrowPreview, list: readonly BodyView[]): ThrowPreview => {
    const thrown = bodyFor(p, list);
    const prediction = predictor.predict({ bodies: list, thrown, refId: p.aim.centre?.id ?? null }, now ? { budgetMs: PREDICT_BUDGET_MS } : {});
    const summary = summarize(p.aim, p.spec, prediction, list);
    return { ...p, prediction, summary, lines: readoutLines(p.aim, summary, app.format, p.spec.kind, p.pushedBy, p.tidalBy) };
  };

  const pointerPreview = (list: readonly BodyView[]): ThrowPreview | null => {
    if (!gesture) return null;
    const g = gesture;
    return makePreview('pointer', list, g.plane, g.pos, g.dir, g.px, g.pushedBy, g.tidalBy, { x: g.x, y: g.y, touch: g.kind === 'touch' }, heldSnap ?? snap.peek());
  };

  /** The numbers form as a place, a direction and a drag length; or why it cannot be thrown. */
  const numbersAim = (list: readonly BodyView[]): { readonly plane: WorkingPlane; readonly pos: Vec3; readonly dir: Vec3; readonly px: number; readonly tidalBy: string | null } | { readonly reason: string } => {
    const plane = planeNow(list);
    const form = numbers.peek();
    const distance = form.distance ?? defaultDistance(list, plane);
    if (!(distance > 0) || !Number.isFinite(distance)) return { reason: 'Give a distance above zero.' };
    const [ex, ey] = planeAxes(plane.normal);
    const asked = add(plane.point, add(scale(ex, distance * Math.cos(form.bearing)), scale(ey, distance * Math.sin(form.bearing))));
    const spec = specOf(choice.peek());
    // A place inside a body is refused as typed; one merely too close for a star is moved out (tidal-start.ts).
    const within = obstaclesFor(list, 0).find((o) => norm(sub(asked, o.pos)) < o.clearance);
    if (within) return { reason: `That place is inside ${within.name}. Give a larger distance.` };
    const start = keepOutsideTidal(asked, spec, list, plane.normal);
    const pos = start.point;
    const inside = obstaclesFor(list, ownReach(spec, plane)).find((o) => norm(sub(pos, o.pos)) < o.clearance);
    if (inside) return { reason: `That place is inside ${inside.name}. Give a larger distance.` };
    const centre = dominantAt(pos, list);
    const rHat: Vec3 = centre && norm(sub(pos, centre.pos)) > 0 ? scale(sub(pos, centre.pos), 1 / norm(sub(pos, centre.pos))) : ex;
    const tangent = tangentAbout(plane.normal, rHat);
    const dir = add(scale(tangent, Math.cos(form.heading)), scale(rHat, Math.sin(form.heading)));
    const speed = Number.isFinite(form.speed) ? Math.max(0, form.speed) : 0;
    return { plane, pos, dir, px: speed * DRAG_CIRCULAR_PX, tidalBy: start.hole };
  };

  /** A first distance for the numbers form: a quarter of the way from the plane's centre to the camera, and clear of the centre. */
  const defaultDistance = (list: readonly BodyView[], plane: WorkingPlane): number => {
    const centre = bodyOf(app.snapshot.peek(), plane.centreId);
    const least = centre ? 4 * keepOutRadius(centre) : 0;
    let viewed = 0;
    try {
      const state = app.camera.state();
      if (state) viewed = 0.25 * norm(sub(state.pos, plane.point));
    } catch {
      viewed = 0;
    }
    const fallback = centre && centre.mass > 0 ? 20 * centre.mass : 1e6;
    return Math.max(least, viewed > 0 ? viewed : fallback, list.length === 0 ? 1e6 : 0);
  };

  const numbersPreview = (list: readonly BodyView[]): ThrowPreview | null => {
    const at = numbersAim(list);
    if ('reason' in at) return null;
    return makePreview('numbers', list, at.plane, at.pos, at.px > 0 ? at.dir : null, at.px, null, at.tidalBy, null, snap.peek());
  };

  /** Add the bodies of a preview to the scene. The only place the tool changes the world. */
  const commit = (p: ThrowPreview): ThrowResult => {
    const list = bodies();
    const known = everyBody();
    const refusal = addRefusal(p.spec.kind, known);
    if (refusal) {
      say(refusal);
      return { ok: false, reason: refusal };
    }
    const made: Body[] = [];
    const push = (pos: Vec3, vel: Vec3): boolean => {
      if (addRefusal(p.spec.kind, known)) return false;
      const body = makeThrown(p.spec, known, pos, vel, p.plane.normal);
      made.push(body);
      known.push({ id: body.id, name: body.name, kind: body.kind });
      return true;
    };
    push(p.aim.pos, p.aim.vel);
    const many = shower.peek();
    if (many) {
      const want = Math.max(SHOWER_MIN, Math.min(SHOWER_MAX, Math.round(showerCount.peek())));
      const reach = ownReach(p.spec, p.plane);
      // The cluster's radius: wide enough that its members do not touch, small against the orbit.
      const radius = Math.max(6 * reach * Math.sqrt(want), 0.04 * p.aim.distance, 1e-9);
      const [ex, ey] = planeAxes(p.plane.normal);
      const obstacles = obstaclesFor(list, reach);
      const pattern = showerPattern(want, 0x5eed0000 + throws);
      for (let i = 1; i < pattern.length; i++) {
        const m = pattern[i]!;
        const pos = add(p.aim.pos, add(scale(ex, m.offset[0] * radius), scale(ey, m.offset[1] * radius)));
        const crowded = obstacles.some((o) => norm(sub(pos, o.pos)) < o.clearance) || made.some((b) => norm(sub(pos, b.pos)) < 2.5 * reach);
        if (crowded) continue;
        const vel = add(p.aim.vel, add(scale(ex, m.nudge[0] * p.aim.speed), scale(ey, m.nudge[1] * p.aim.speed)));
        if (!push(pos, vel)) break;
      }
    }
    // One edit, so one undo step: a single body as it is, a shower as one batch (contract
    // change CCR-7, asked for by this plan).
    const first = made[0]!;
    if (made.length === 1) app.edit(many ? SHOWER_LABEL : THROW_LABEL, { type: 'addBody', body: first });
    else app.edit(SHOWER_LABEL, { type: 'batch', edits: made.map((body) => ({ type: 'addBody', body })) });
    throws++;
    try {
      app.select(first.id);
    } catch {
      // Selecting is a courtesy; the throw has happened.
    }
    const where = p.aim.centre ? ` near ${p.aim.centre.name}` : '';
    // The read-out's lines after the speed, as sentences.
    const tail = p.lines.slice(1).filter((l) => !l.startsWith('Moved out')).map((l) => (/[.!?]$/.test(l) ? l : `${l}.`)).join(' ');
    say(made.length > 1 ? `Threw ${made.length} bodies${where}. ${tail}`.trim() : `Threw ${first.name}${where}. ${tail}`.trim());
    // Rev 6 (visitor QA): a star thrown at a stellar hole at a scene's warp of a millisecond a
    // second reached its closest approach minutes of wall time later. The store suggests a warp
    // that brings it to about 15 s, and the time bar shows what was done, with Undo.
    const wait = p.prediction ? approachTime(p.prediction) : null;
    if (wait !== null) {
      try {
        approachAdvisorOf(app)?.adviseApproach(wait * SIM_TIME_S, made.length > 1 ? 'the shower' : first.name);
      } catch {
        // Advice is a courtesy; the throw has happened.
      }
    }
    if (!repeat.peek()) armed.value = false;
    return { ok: true, ids: made.map((b) => b.id) };
  };

  const endGesture = (): void => {
    gesture = null;
    heldSnap = null;
    preview.value = numbersOpen.peek() ? numbersPreview(bodies()) : null;
    dirty = preview.peek() !== null;
  };

  const inputsKey = (): string => {
    const c = choice.peek();
    const f = numbers.peek();
    return [JSON.stringify(c), planeMode.peek(), snap.peek(), periapsisM.peek(), numbersOpen.peek(), f.distance, f.bearing, f.speed, f.heading, focusId()].join('|');
  };

  return {
    choice, planeMode, snap, periapsisM, repeat, armed, shower, showerCount, numbers, numbersOpen, preview, hover, notice, active,

    plane: () => planeNow(),

    pointer(ev: ToolPointer): boolean {
      if (ev.pointerId === deadPointer) {
        if (ev.type === 'up' || ev.type === 'cancel') deadPointer = null;
        return true;
      }
      if (gesture && ev.pointerId !== gesture.pointerId) {
        // A second finger (or button) while aiming: the throw is off, and the camera may have the newcomer.
        if (ev.type === 'down') {
          deadPointer = gesture.pointerId;
          endGesture();
          say('Throw cancelled.');
        }
        return false;
      }
      const list = bodies();
      if (!gesture) {
        if (ev.type === 'move') {
          // Not pressed: show where a press would put the body. Never takes the pointer.
          hover.value = armed.peek() && ev.buttons === 0 ? place(ev.x, ev.y, list) : null;
          return false;
        }
        if (ev.type !== 'down') return false;
        // Only a plain press of the main button, a finger or a pen tip throws; anything else
        // (other buttons, Ctrl held) is the camera's, so the view can still be turned.
        const main = ev.pointerType === 'touch' || (ev.buttons & 1) !== 0;
        if (!armed.peek() || !main || (ev.buttons & ~1) !== 0 || ev.ctrl) return false;
        const at = place(ev.x, ev.y, list);
        if (!at) {
          say('The working plane is not under the pointer there. Turn the view, or switch the plane to face the camera.');
          return false;
        }
        hover.value = null;
        gesture = { pointerId: ev.pointerId, kind: ev.pointerType, x0: ev.x, y0: ev.y, pos: at.pos, pushedBy: at.pushedBy, tidalBy: at.tidalBy, plane: at.plane, x: ev.x, y: ev.y, dir: null, px: 0 };
        preview.value = pointerPreview(list);
        dirty = true;
        return true;
      }
      const g = gesture;
      if (ev.type === 'cancel') {
        endGesture();
        return true;
      }
      // Another mouse button pressed during the drag calls the throw off, as a second finger does.
      if (g.kind !== 'touch' && ev.type === 'move' && (ev.buttons & ~1) !== 0) {
        deadPointer = g.pointerId;
        endGesture();
        say('Throw cancelled.');
        return true;
      }
      g.x = ev.x;
      g.y = ev.y;
      const px = Math.hypot(ev.x - g.x0, ev.y - g.y0);
      if (px <= DRAG_SLOP[g.kind]) {
        g.px = 0;
        g.dir = null;
      } else {
        g.px = px;
        // The drag's direction in space: from the body to where the pointer's ray meets the
        // plane through the body. A ray that misses the plane keeps the last direction.
        const hit = rayPlane(app.camera.rayThrough(ev.x, ev.y), { point: g.pos, normal: g.plane.normal });
        const dir = hit ? planarDirection(g.pos, hit.point, g.plane.normal) : null;
        if (dir) g.dir = dir;
        if (!g.dir) g.px = 0;
      }
      // Shift and Alt are the held-key snaps: circular and escape speed.
      heldSnap = ev.shift ? 'circular' : ev.alt ? 'parabolic' : null;
      const next = pointerPreview(list);
      if (ev.type === 'up') {
        gesture = null;
        heldSnap = null;
        // The throw is described with its path worked out, so the caption says what it will do.
        if (next) commit(withPrediction(next, list));
        preview.value = numbersOpen.peek() ? numbersPreview(bodies()) : null;
        dirty = preview.peek() !== null;
        return true;
      }
      // Keep the last path on screen until the next one is ready, so it does not flicker.
      const last = preview.peek();
      preview.value = next && last?.prediction ? { ...next, prediction: last.prediction, summary: summarize(next.aim, next.spec, last.prediction, list) } : next;
      dirty = true;
      return true;
    },

    cancel(): void {
      if (gesture) {
        deadPointer = null;
        endGesture();
      }
      hover.value = null;
    },

    abort(): boolean {
      if (!gesture) return false;
      deadPointer = gesture.pointerId;
      endGesture();
      say('Throw cancelled.');
      return true;
    },

    refresh(nowMs?: number): void {
      const t = nowMs ?? now?.() ?? 0;
      const snapshot = app.snapshot.peek();
      const key = inputsKey();
      const moved = snapshot !== seenSnapshot;
      const changed = key !== seenInputs;
      seenSnapshot = snapshot;
      seenInputs = key;
      if (!gesture && !numbersOpen.peek()) {
        if (preview.peek()) preview.value = null;
        return;
      }
      // The world moving under a preview makes it stale, but not so stale that every frame must redo it.
      if (!dirty && !changed && !(moved && t - predictedAt >= REPREDICT_MS)) return;
      const list = bodies();
      let base: ThrowPreview | null;
      if (gesture) base = pointerPreview(list);
      else base = numbersPreview(list);
      preview.value = base ? withPrediction(base, list) : null;
      dirty = false;
      predictedAt = t;
    },

    throwNumbers(): ThrowResult {
      const list = bodies();
      const at = numbersAim(list);
      if ('reason' in at) {
        say(at.reason);
        return { ok: false, reason: at.reason };
      }
      if (numbers.peek().distance === null) numbers.value = { ...numbers.peek(), distance: norm(sub(at.pos, at.plane.point)) };
      const p = makePreview('numbers', list, at.plane, at.pos, at.px > 0 ? at.dir : null, at.px, null, at.tidalBy, null, snap.peek());
      const result = commit(withPrediction(p, list));
      dirty = true;
      return result;
    },

    canThrowCloud(): boolean {
      try {
        return app.has(FLUID_FEATURE);
      } catch {
        return false;
      }
    },
  };
}

const sessions = new WeakMap<AppServices, ThrowSession>();

/** The app's one throw session, made on first use with the browser's clock. */
export function throwSessionFor(app: AppServices): ThrowSession {
  let s = sessions.get(app);
  if (!s) {
    const clock = typeof performance !== 'undefined' ? (): number => performance.now() : undefined;
    s = createThrowSession(app, clock ? { now: clock } : {});
    sessions.set(app, s);
  }
  return s;
}
