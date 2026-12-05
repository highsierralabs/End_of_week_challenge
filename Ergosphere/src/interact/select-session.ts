// The select tool's state and behaviour, with no page in it (plan T20): which body the pointer
// is over, selecting by a press, dragging the selected body across the working plane, and
// re-aiming it by its velocity handle.
//
// The one thing to know before changing anything: a drag here sends the same edits the editor
// panel sends, under the editor's own labels ('Move', 'Change velocity'), one per pointer
// event. The store joins edits of one body under one label that follow each other closely into
// a single undo step, so a whole drag is one step, and it would stop being one if the label
// varied or a different command were mixed in. The velocity handle is drawn on the throw
// tool's speed scale: its length means the same as a throw's arrow.
import { type Signal, signal } from '@preact/signals';
import { add, norm, normalize, quatRotate, scale, sub, type Vec3 } from '../contracts/math';
import { type AppServices, type ToolPointer } from '../contracts/ui';
import { type BodyView, bodiesOf, capSpeed, toBody } from '../ui/editor/model';
import { type Aim, type AimSummary, readoutLines, solveAim, summarize } from './aim';
import { type WorkingPlane, clearPlacement, keepOutRadius, obstaclesFor, pickBody, planeCentre, rayPlane, workingPlane, type Ray } from './geometry';
import { specFromBody } from './kinds';
import { type Prediction, type Predictor, createPredictor } from './predict';
import { planarDirection } from './snaps';
import { DRAG_SLOP, PREDICT_BUDGET_MS } from './session';
import { dominantAt, dragFromSpeed, localSpeeds, speedFromDrag } from './speed';

/** The editor's undo labels for the same two changes (src/ui/editor/actions.ts `LABELS`); a test holds them equal. */
export const MOVE_LABEL = 'Move';
export const AIM_LABEL = 'Change velocity';

/** How near the pointer must come to a body or a handle, CSS pixels: wider for a finger. */
export const PICK_PX = { mouse: 10, pen: 12, touch: 22 } as const;
/** A handle shorter than this is not offered: its end would sit on the body and steal every press meant for it. */
export const HANDLE_MIN_PX = 16;
/**
 * A handle is never drawn longer than this, so a body moving at many times the local circular
 * speed keeps its handle on the canvas. Taking hold of such a handle sets the speed its drawn
 * length stands for, which is slower than the body was going.
 */
export const HANDLE_MAX_PX = 360;
/** The speed a pixel of handle stands for where nothing has mass to measure against (the same as a throw's). */
const LONE_SPEED_PER_PX = 1e-3;

export interface Handle {
  /** The body's velocity relative to what it goes round, as a unit direction in the scene; null at rest. */
  readonly dir: Vec3 | null;
  /** Length of the handle's arrow in CSS pixels, on the throw tool's speed scale. */
  readonly px: number;
}

export interface SelectPreview {
  readonly id: string;
  readonly mode: 'move' | 'aim';
  readonly aim: Aim;
  readonly prediction: Prediction | null;
  readonly summary: AimSummary;
  readonly lines: readonly string[];
  readonly pointer: { readonly x: number; readonly y: number; readonly touch: boolean };
}

export interface SelectSession {
  /** The body under the pointer, or null. */
  readonly hoverId: Signal<string | null>;
  /** True while the pointer is over the selected body's velocity handle. */
  readonly hoverHandle: Signal<boolean>;
  readonly preview: Signal<SelectPreview | null>;
  readonly notice: Signal<string>;
  plane(): WorkingPlane;
  /** The velocity handle of a body: which way and how long its arrow is. */
  handleOf(id: string): Handle | null;
  pointer(event: ToolPointer): boolean;
  cancel(): void;
  refresh(nowMs?: number): void;
}

interface Press {
  readonly pointerId: number;
  readonly kind: 'mouse' | 'touch' | 'pen';
  readonly id: string;
  readonly on: 'body' | 'handle';
  /** True when the body was already selected when it was pressed: only then does a drag move it. */
  readonly wasSelected: boolean;
  readonly x0: number;
  readonly y0: number;
  /** The plane the body slides on: the working plane's direction, through where the body was. */
  readonly plane: WorkingPlane;
  /** From where the pointer's ray met that plane at the press to the body's centre. */
  readonly grab: Vec3;
  dragging: boolean;
  x: number;
  y: number;
}

export interface SelectOptions {
  readonly now?: () => number;
  readonly predictor?: Predictor;
}

/** The handle of a body among `bodies`, in the plane with unit normal `normal`. */
export function handleFor(body: BodyView, bodies: readonly BodyView[], normal: Vec3): Handle {
  const centre = dominantAt(body.pos, bodies, body.id);
  if (!centre) {
    const speed = norm(body.vel);
    return { dir: speed > 0 ? normalize(body.vel) : null, px: Math.min(HANDLE_MAX_PX, speed / LONE_SPEED_PER_PX) };
  }
  const rel = sub(body.vel, centre.vel);
  const speed = norm(rel);
  const local = localSpeeds(body.pos, body.mass, centre, normal);
  return { dir: speed > 0 ? normalize(rel) : null, px: Math.min(HANDLE_MAX_PX, dragFromSpeed(speed, local.circular)) };
}

export function createSelectSession(app: AppServices, options: SelectOptions = {}): SelectSession {
  const now = options.now;
  const predictor = options.predictor ?? createPredictor(now);
  const hoverId = signal<string | null>(null);
  const hoverHandle = signal(false);
  const preview = signal<SelectPreview | null>(null);
  const notice = signal('');

  let press: Press | null = null;
  let dirty = false;

  const bodies = (): BodyView[] => bodiesOf(app.snapshot.peek());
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
  const planeNow = (list: readonly BodyView[] = bodies()): WorkingPlane => workingPlane('orbit', planeCentre(list, focusId()), list, forward());

  const say = (text: string): void => {
    notice.value = text;
    try {
      app.caption(text);
    } catch {
      // No caption line: the notice signal still has it.
    }
  };

  /** The angle one CSS pixel covers at this point of the canvas. */
  const pixelAngleAt = (x: number, y: number, ray: Ray): number => {
    const next = app.camera.rayThrough(x + 1, y).dir;
    const cos = Math.min(1, ray.dir[0] * next[0] + ray.dir[1] * next[1] + ray.dir[2] * next[2]);
    const a = Math.acos(cos);
    return a > 0 && Number.isFinite(a) ? a : 1e-3;
  };

  const pick = (x: number, y: number, kind: 'mouse' | 'touch' | 'pen', list: readonly BodyView[]): BodyView | null => {
    const ray = app.camera.rayThrough(x, y);
    const hit = pickBody(ray, list.map((b) => b.pos), list.map((b) => keepOutRadius(b)), PICK_PX[kind] * pixelAngleAt(x, y, ray));
    return hit ? list[hit.index] ?? null : null;
  };

  /** Where the tip of the selected body's handle is on the canvas, or null. */
  const handleTip = (body: BodyView, list: readonly BodyView[], plane: WorkingPlane): { readonly x: number; readonly y: number } | null => {
    const h = handleFor(body, list, plane.normal);
    const at = app.camera.project(body.pos);
    if (!at || !h.dir || !(h.px >= HANDLE_MIN_PX)) return null;
    const reach = norm(sub(app.camera.rayThrough(at.x, at.y).origin, body.pos)) * 1e-3;
    const ahead = app.camera.project(add(body.pos, scale(h.dir, reach > 0 ? reach : 1)));
    if (!ahead) return null;
    const dx = ahead.x - at.x;
    const dy = ahead.y - at.y;
    const n = Math.hypot(dx, dy);
    return n > 0 ? { x: at.x + (dx / n) * h.px, y: at.y + (dy / n) * h.px } : null;
  };

  const overHandle = (x: number, y: number, kind: 'mouse' | 'touch' | 'pen', list: readonly BodyView[]): BodyView | null => {
    const selected = list.find((b) => b.id === app.selection.peek());
    if (!selected) return null;
    const tip = handleTip(selected, list, planeNow(list));
    return tip && Math.hypot(tip.x - x, tip.y - y) <= PICK_PX[kind] ? selected : null;
  };

  /** The preview for the body being dragged, from its state in the newest snapshot. */
  const previewOf = (list: readonly BodyView[], withPath: boolean): SelectPreview | null => {
    if (!press || !press.dragging) return null;
    const body = list.find((b) => b.id === press!.id);
    if (!body) return null;
    const others = list.filter((b) => b.id !== body.id);
    const spec = specFromBody(body);
    const h = handleFor(body, list, press.plane.normal);
    const aim = solveAim({ bodies: others, spec, pos: body.pos, dir: h.dir, dragPx: h.dir ? h.px : 1e-9, normal: press.plane.normal, snap: 'free', periapsisM: 0 });
    const prediction = withPath ? predictor.predict({ bodies: others, thrown: toBody(body), refId: aim.centre?.id ?? null }, now ? { budgetMs: PREDICT_BUDGET_MS } : {}) : preview.peek()?.prediction ?? null;
    const summary = summarize(aim, spec, prediction, others);
    return { id: body.id, mode: press.on === 'handle' ? 'aim' : 'move', aim, prediction, summary, lines: readoutLines(aim, summary, app.format, body.kind, null), pointer: { x: press.x, y: press.y, touch: press.kind === 'touch' } };
  };

  const end = (): void => {
    press = null;
    preview.value = null;
    dirty = false;
  };

  return {
    hoverId, hoverHandle, preview, notice,
    plane: () => planeNow(),

    handleOf(id: string): Handle | null {
      const list = bodies();
      const body = list.find((b) => b.id === id);
      return body ? handleFor(body, list, planeNow(list).normal) : null;
    },

    pointer(ev: ToolPointer): boolean {
      const list = bodies();
      if (press && ev.pointerId !== press.pointerId) {
        // A second finger ends the drag where it is; the edits already sent stand as one undo step.
        if (ev.type === 'down') end();
        return false;
      }
      if (!press) {
        if (ev.type === 'move') {
          if (ev.buttons !== 0) return false;
          const onHandle = overHandle(ev.x, ev.y, ev.pointerType, list) !== null;
          hoverHandle.value = onHandle;
          hoverId.value = onHandle ? null : pick(ev.x, ev.y, ev.pointerType, list)?.id ?? null;
          return false;
        }
        if (ev.type !== 'down') return false;
        const main = ev.pointerType === 'touch' || (ev.buttons & 1) !== 0;
        if (!main || (ev.buttons & ~1) !== 0 || ev.ctrl) return false;
        const handleBody = overHandle(ev.x, ev.y, ev.pointerType, list);
        const body = handleBody ?? pick(ev.x, ev.y, ev.pointerType, list);
        // Empty space is the camera's: a drag there still turns the view.
        if (!body) return false;
        const base = planeNow(list);
        const plane: WorkingPlane = { ...base, point: body.pos };
        const hit = rayPlane(app.camera.rayThrough(ev.x, ev.y), plane);
        press = {
          pointerId: ev.pointerId, kind: ev.pointerType, id: body.id, on: handleBody ? 'handle' : 'body',
          wasSelected: app.selection.peek() === body.id, x0: ev.x, y0: ev.y, plane, grab: hit ? sub(body.pos, hit.point) : [0, 0, 0],
          dragging: false, x: ev.x, y: ev.y,
        };
        hoverId.value = body.id;
        return true;
      }

      const p = press;
      p.x = ev.x;
      p.y = ev.y;
      if (ev.type === 'cancel') {
        end();
        return true;
      }
      const body = list.find((b) => b.id === p.id);
      if (!body) {
        end();
        return true;
      }
      if (!p.dragging && Math.hypot(ev.x - p.x0, ev.y - p.y0) > DRAG_SLOP[p.kind]) {
        p.dragging = true;
        if (p.on === 'body' && !p.wasSelected) say(`Select ${body.name} first, then drag it to move it.`);
      }
      if (p.dragging && ev.type === 'move') {
        const ray = app.camera.rayThrough(ev.x, ev.y);
        const hit = rayPlane(ray, p.plane);
        if (p.on === 'body' && p.wasSelected && hit) {
          // Slide across the working plane's direction, the velocity untouched.
          const want = add(hit.point, p.grab);
          const cleared = clearPlacement(want, { origin: add(ray.origin, p.grab), dir: ray.dir }, obstaclesFor(list, keepOutRadius(body), body.id));
          app.edit(MOVE_LABEL, { type: 'editBody', id: body.id, patch: { pos: cleared.point } });
          if (cleared.pushedBy) notice.value = `Kept out of ${cleared.pushedBy}.`;
          dirty = true;
        } else if (p.on === 'handle') {
          const at = app.camera.project(body.pos);
          const dir = hit ? planarDirection(body.pos, hit.point, p.plane.normal) : null;
          if (at && dir) {
            const px = Math.hypot(ev.x - at.x, ev.y - at.y);
            const centre = dominantAt(body.pos, list, body.id);
            const speed = centre ? speedFromDrag(px, localSpeeds(body.pos, body.mass, centre, p.plane.normal).circular) : px * LONE_SPEED_PER_PX;
            const rel = capSpeed(scale(dir, speed));
            const whole = capSpeed(centre ? add(centre.vel, rel.vel) : rel.vel);
            app.edit(AIM_LABEL, { type: 'editBody', id: body.id, patch: { vel: whole.vel } });
            dirty = true;
          }
        }
        return true;
      }
      if (ev.type === 'up') {
        if (!p.dragging) {
          app.select(body.id);
          say(`Selected ${body.name}.`);
        }
        end();
      }
      return true;
    },

    cancel(): void {
      end();
      hoverId.value = null;
      hoverHandle.value = false;
    },

    refresh(): void {
      if (!press || !press.dragging) {
        if (preview.peek()) preview.value = null;
        return;
      }
      const list = bodies();
      // The path follows the body as the worker reports it, so it shows what was really set.
      preview.value = previewOf(list, dirty || preview.peek()?.prediction === null);
      dirty = false;
    },
  };
}

const sessions = new WeakMap<AppServices, SelectSession>();

/** The app's one select session, made on first use with the browser's clock. */
export function selectSessionFor(app: AppServices): SelectSession {
  let s = sessions.get(app);
  if (!s) {
    const clock = typeof performance !== 'undefined' ? (): number => performance.now() : undefined;
    s = createSelectSession(app, clock ? { now: clock } : {});
    sessions.set(app, s);
  }
  return s;
}
