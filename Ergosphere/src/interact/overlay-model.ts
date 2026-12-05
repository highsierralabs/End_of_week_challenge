// What the pointer tools draw over the canvas, as plain shapes in CSS pixels (plan T20): the
// working plane's grid and its distance scale, the body about to be thrown, its velocity arrow,
// the predicted path with its markers, the capture ring, the read-out, and the select tool's
// rings and velocity handle. No page: overlay.ts turns these shapes into SVG.
//
// The one thing to know before changing anything: every shape is placed with the camera's own
// `project`, which ignores the bending of light, so the drawing is a diagram at coordinate
// positions like the app's other overlays (architecture.md section 7) and sits beside a body's
// lensed image near a hole, not on it. Lines are cut where a point falls behind the camera or
// far off the canvas; nothing here may hand the page a coordinate that is not a finite number.
import { add, norm, normalize, scale, sub, type Vec3 } from '../contracts/math';
import { type AppServices } from '../contracts/ui';
import { unit as contractUnit } from '../contracts/units';
import { type BodyView } from '../ui/editor/model';
import { type QuantityUnit, autoUnit, formatQuantity, rgUnit } from '../ui/kit/quantity-core';
import { niceStep } from '../render/overlays/overlayGeometry';
import { type Aim } from './aim';
import { type WorkingPlane, planeAxes } from './geometry';
import { type MarkerKind, type Prediction } from './predict';
import { type Handle, type SelectSession, HANDLE_MIN_PX } from './select-session';
import { type ThrowSession } from './session';
import { dragFromSpeed } from './speed';

export interface Pt {
  readonly x: number;
  readonly y: number;
}

export interface Disc extends Pt {
  /** Radius in CSS pixels. */
  readonly r: number;
}

export interface OverlayMarker extends Pt {
  readonly kind: MarkerKind;
  readonly label: string;
}

export interface OverlayModel {
  /** Polylines as flat x, y lists. */
  readonly grid: readonly number[][];
  readonly gridLabel: (Pt & { readonly text: string }) | null;
  readonly path: readonly number[][];
  readonly ring: readonly number[][];
  readonly arrow: { readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number } | null;
  /** The body about to be thrown, or being dragged. */
  readonly body: Disc | null;
  /** Where a press would put a body. */
  readonly hover: Disc | null;
  /** Rings round bodies: the one under the pointer, the selected one. */
  readonly highlights: readonly (Disc & { readonly selected: boolean })[];
  /** The round end of the selected body's velocity arrow. */
  readonly handle: (Disc & { readonly hot: boolean }) | null;
  readonly markers: readonly OverlayMarker[];
  /**
   * The read-out and where it goes. `above` (a finger): over the point, clear of the hand.
   * Otherwise beside the point, on the side (`awayX`, `awayY`, a unit vector) that the throw is
   * not aimed at, so the box never covers what the visitor is aiming for. `alt` is the pointer,
   * used instead when the point is off the canvas (`readoutPlace`).
   */
  readonly readout: (Pt & { readonly lines: readonly string[]; readonly above: boolean; readonly awayX: number; readonly awayY: number; readonly alt?: Pt | null }) | null;
  /** The label of the predicted path, shown under the read-out. */
  readonly note: string | null;
}

export const EMPTY_MODEL: OverlayModel = { grid: [], gridLabel: null, path: [], ring: [], arrow: null, body: null, hover: null, highlights: [], handle: null, markers: [], readout: null, note: null };

/** How the predicted path is labelled wherever it is shown (plan T20). */
export const PATH_LABEL = 'Predicted, ignoring the motion of other bodies';

type Project = (pos: Vec3) => Pt | null;

/** Beyond this many pixels from the canvas corner a point is not drawn: SVG numbers must stay sane. */
const FAR_PX = 20000;
const RING_PIECES = 72;
const GRID_RINGS = 6;
const GRID_SPOKES = 12;
/** The most points of a predicted path that are projected in one frame. */
const PATH_POINTS = 700;

const usable = (p: Pt | null): p is Pt => p !== null && Number.isFinite(p.x) && Number.isFinite(p.y) && Math.abs(p.x) < FAR_PX && Math.abs(p.y) < FAR_PX;

/** Scene points to polylines on the canvas, cut wherever a point cannot be drawn. */
export function polylines(points: readonly Vec3[], project: Project): number[][] {
  const out: number[][] = [];
  let run: number[] = [];
  for (const p of points) {
    const at = project(p);
    if (usable(at)) run.push(at.x, at.y);
    else {
      if (run.length >= 4) out.push(run);
      run = [];
    }
  }
  if (run.length >= 4) out.push(run);
  return out;
}

/** A circle of `radius` about `centre` in the plane spanned by the unit vectors `u` and `v`. */
function circle(centre: Vec3, u: Vec3, v: Vec3, radius: number, pieces = RING_PIECES): Vec3[] {
  const out: Vec3[] = [];
  for (let k = 0; k <= pieces; k++) {
    const a = (2 * Math.PI * k) / pieces;
    out.push(add(centre, add(scale(u, radius * Math.cos(a)), scale(v, radius * Math.sin(a)))));
  }
  return out;
}

/** The unit a length is shown in: the visitor's choice, or one that suits its size. */
export function lengthUnit(app: Pick<AppServices, 'units'>, value: number, bodies: readonly BodyView[]): QuantityUnit {
  const prefs = app.units.peek();
  const holes = bodies.filter((b) => b.kind === 'blackhole');
  const ref = holes.find((b) => b.id === prefs.rgHole) ?? holes.reduce<BodyView | null>((best, b) => (!best || b.mass > best.mass ? b : best), null);
  const reference = ref ? { mass: ref.mass, name: ref.name } : null;
  if (prefs.length === 'rg' && reference) return rgUnit(reference);
  if (prefs.length !== 'auto' && prefs.length !== 'rg') {
    try {
      return contractUnit(prefs.length);
    } catch {
      // A stored unit id this build does not know: choose one.
    }
  }
  return autoUnit(value, 'length', reference);
}

/**
 * The working plane's grid: rings about the plane's centre a round number of the visitor's
 * length unit apart, and spokes, sized so that about four rings lie between the centre and the
 * point a quarter of the way to the camera. The label says what one ring is worth.
 */
export function gridShapes(plane: WorkingPlane, cameraDistance: number, unit: (value: number) => QuantityUnit, project: Project): { readonly lines: number[][]; readonly label: (Pt & { readonly text: string }) | null } {
  if (!(cameraDistance > 0) || !Number.isFinite(cameraDistance)) return { lines: [], label: null };
  const rough = cameraDistance / 8;
  const u = unit(rough);
  const step = niceStep(rough / u.sim) * u.sim;
  if (!(step > 0) || !Number.isFinite(step)) return { lines: [], label: null };
  const [ex, ey] = planeAxes(plane.normal);
  const lines: number[][] = [];
  for (let k = 1; k <= GRID_RINGS; k++) lines.push(...polylines(circle(plane.point, ex, ey, k * step), project));
  for (let s = 0; s < GRID_SPOKES; s++) {
    const a = (2 * Math.PI * s) / GRID_SPOKES;
    const dir = add(scale(ex, Math.cos(a)), scale(ey, Math.sin(a)));
    // Several pieces per spoke, so one end going off the canvas does not lose the rest.
    const pts: Vec3[] = [];
    for (let k = 2; k <= 2 * GRID_RINGS; k++) pts.push(add(plane.point, scale(dir, 0.5 * k * step)));
    lines.push(...polylines(pts, project));
  }
  // On the first ring, up and to the left of the centre: clear of the spokes.
  const at = project(add(plane.point, add(scale(ex, -step * Math.SQRT1_2), scale(ey, step * Math.SQRT1_2))));
  return { lines, label: usable(at) ? { x: at.x, y: at.y, text: `Rings every ${formatQuantity(step, u, 3)}` } : null };
}

/** The predicted path as polylines: its points are relative to the reference body, which is where it is now. */
export function pathShapes(prediction: Prediction, refPos: Vec3, project: Project): number[][] {
  const stride = Math.max(1, Math.ceil(prediction.count / PATH_POINTS));
  const pts: Vec3[] = [];
  for (let k = 0; k < prediction.count; k += stride) pts.push([refPos[0] + prediction.points[3 * k]!, refPos[1] + prediction.points[3 * k + 1]!, refPos[2] + prediction.points[3 * k + 2]!]);
  // Always the true last point: a path that ends in a hole should reach its marker.
  const last = prediction.count - 1;
  if (last > 0 && last % stride !== 0) pts.push([refPos[0] + prediction.points[3 * last]!, refPos[1] + prediction.points[3 * last + 1]!, refPos[2] + prediction.points[3 * last + 2]!]);
  return polylines(pts, project);
}

const MARKER_WORDS: Readonly<Record<MarkerKind, string>> = { periapsis: 'Closest', horizon: 'Falls in', tidal: 'Tidal radius', collision: 'Hits' };

/** The velocity arrow on the speed scale: from the body, along the velocity as the camera sees it, `px` pixels long. */
export function arrowShape(pos: Vec3, dir: Vec3 | null, px: number, cameraPos: Vec3 | null, project: Project): OverlayModel['arrow'] {
  const at = project(pos);
  if (!usable(at) || !dir || !(px > 0) || !Number.isFinite(px)) return null;
  const reach = cameraPos ? norm(sub(cameraPos, pos)) * 1e-3 : 1;
  const ahead = project(add(pos, scale(dir, reach > 0 ? reach : 1)));
  if (!usable(ahead)) return null;
  const dx = ahead.x - at.x;
  const dy = ahead.y - at.y;
  const n = Math.hypot(dx, dy);
  if (!(n > 0)) return null;
  const length = Math.min(px, FAR_PX);
  return { x1: at.x, y1: at.y, x2: at.x + (dx / n) * length, y2: at.y + (dy / n) * length };
}

interface Scene {
  readonly bodies: readonly BodyView[];
  readonly project: Project;
  readonly cameraPos: Vec3 | null;
  readonly format: AppServices['format'];
}

function sceneOf(app: AppServices, bodies: readonly BodyView[]): Scene {
  let cameraPos: Vec3 | null = null;
  try {
    cameraPos = app.camera.rayThrough(0, 0).origin;
  } catch {
    cameraPos = null;
  }
  return { bodies, project: (pos) => app.camera.project(pos), cameraPos, format: app.format };
}

/** The path, markers and capture ring of an aim. */
function aimShapes(aim: Aim, prediction: Prediction | null, s: Scene, merging: boolean): Pick<OverlayModel, 'path' | 'markers' | 'ring' | 'note'> {
  let path: number[][] = [];
  const markers: OverlayMarker[] = [];
  const ref = prediction?.refId ? s.bodies.find((b) => b.id === prediction.refId) : null;
  if (prediction && ref) {
    path = pathShapes(prediction, ref.pos, s.project);
    for (const m of prediction.markers) {
      const at = s.project(add(ref.pos, m.pos));
      if (!usable(at)) continue;
      const label = m.kind === 'periapsis' ? `${MARKER_WORDS.periapsis}: about ${s.format(m.distance, 'length', 3)}` : m.kind === 'horizon' && merging ? 'Merges' : MARKER_WORDS[m.kind];
      markers.push({ x: at.x, y: at.y, kind: m.kind, label });
    }
  }
  let ring: number[][] = [];
  const centre = aim.centre;
  if (centre && aim.capture && aim.capture.ring !== null) {
    const toHole = sub(centre.pos, aim.pos);
    // The ring lies in the plane of the throw: the line of flight misses the hole by less than
    // the ring's radius exactly when it crosses this circle. It only means something while
    // the throw heads inward.
    if (toHole[0] * aim.relVel[0] + toHole[1] * aim.relVel[1] + toHole[2] * aim.relVel[2] > 0) {
      const [u, v] = planeAxes(aim.capture.constants.axis);
      ring = polylines(circle(centre.pos, u, v, aim.capture.ring), s.project);
    }
  }
  return { path, markers, ring, note: prediction && prediction.refId ? PATH_LABEL : null };
}

/** Where the read-out goes: above a finger so the hand does not cover it; else beside the body, away from the arrow. */
function readoutAt(pointer: { readonly x: number; readonly y: number; readonly touch: boolean } | null, body: Pt | null, arrow: OverlayModel['arrow'], lines: readonly string[]): OverlayModel['readout'] {
  if (lines.length === 0) return null;
  if (pointer?.touch) return { x: pointer.x, y: pointer.y, lines, above: true, awayX: 0, awayY: -1, alt: null };
  const at = body ?? pointer;
  if (!at) return null;
  const n = arrow ? Math.hypot(arrow.x2 - arrow.x1, arrow.y2 - arrow.y1) : 0;
  // With no arrow (a press, a body at rest): below and to the right.
  const away = arrow && n > 0 ? { x: -(arrow.x2 - arrow.x1) / n, y: -(arrow.y2 - arrow.y1) / n } : { x: Math.SQRT1_2, y: Math.SQRT1_2 };
  return { x: at.x, y: at.y, lines, above: false, awayX: away.x, awayY: away.y, alt: body && pointer ? { x: pointer.x, y: pointer.y } : null };
}

/** A box on the canvas, CSS pixels from its top left corner. */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const overlapArea = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** Gap between the read-out and the point it describes, CSS pixels; above a finger, more than a fingertip. */
const READOUT_GAP = 22;
const READOUT_FINGER_GAP = 56;

/**
 * Where the read-out box (`w` by `h`) goes on a canvas `width` by `height` (visitor QA,
 * 2026-12-05: it was laid under the throw palette and, for a body placed off the canvas, over the
 * app's title). Its anchor is the body, or the pointer when the body is off the canvas. Several
 * places round the anchor are tried, the preferred first (above a finger; else out along the
 * given direction, then right, left, below, above), each kept on the canvas, and the one that
 * covers least of the app's panels and bars (`chrome`) and of the anchor itself is taken.
 */
export function readoutPlace(r: NonNullable<OverlayModel['readout']>, w: number, h: number, width: number, height: number, chrome: readonly Box[]): { readonly x: number; readonly y: number } {
  const on = (p: Pt): boolean => p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height;
  // A point under a panel cannot be seen either: the box then goes by the pointer.
  const hidden = (p: Pt): boolean => chrome.some((c) => p.x >= c.x && p.x <= c.x + c.w && p.y >= c.y && p.y <= c.y + c.h);
  const anchor: Pt = (on(r) && !hidden(r)) || !r.alt ? r : r.alt;
  const ax = Math.max(0, Math.min(width, anchor.x));
  const ay = Math.max(0, Math.min(height, anchor.y));
  const right = { x: ax + READOUT_GAP, y: ay - h / 2 };
  const left = { x: ax - READOUT_GAP - w, y: ay - h / 2 };
  const below = { x: ax - w / 2, y: ay + (r.above ? READOUT_FINGER_GAP : READOUT_GAP) };
  const above = { x: ax - w / 2, y: ay - h - (r.above ? READOUT_FINGER_GAP : READOUT_GAP) };
  const reach = Math.abs(r.awayX) * (w / 2) + Math.abs(r.awayY) * (h / 2) + READOUT_GAP;
  const along = { x: ax + r.awayX * reach - w / 2, y: ay + r.awayY * reach - h / 2 };
  const tries = r.above ? [above, below, right, left] : [along, right, left, below, above];
  // And beside each panel, at the anchor's height or level: a box pushed just clear of it.
  for (const c of chrome) {
    tries.push({ x: c.x + c.w + 8, y: ay - h / 2 }, { x: c.x - w - 8, y: ay - h / 2 }, { x: ax - w / 2, y: c.y + c.h + 8 });
  }
  const self: Box = { x: ax - 14, y: ay - 14, w: 28, h: 28 };
  let best = { x: 4, y: 4 };
  let bestScore = Infinity;
  for (const t of tries) {
    const x = Math.max(4, Math.min(width - w - 4, t.x));
    const y = Math.max(4, Math.min(height - h - 4, t.y));
    const boxNow: Box = { x, y, w, h };
    // Covering a panel or the point itself costs most; among clear places, the nearest wins.
    let score = 10 * overlapArea(boxNow, self) + 0.5 * Math.hypot(x + w / 2 - ax, y + h / 2 - ay);
    for (const c of chrome) score += overlapArea(boxNow, c);
    if (score < bestScore - 1e-9) {
      best = { x, y };
      bestScore = score;
    }
  }
  return best;
}

/** Everything the throw tool draws this frame. */
export function throwOverlay(session: Pick<ThrowSession, 'preview' | 'hover' | 'armed' | 'plane'>, app: AppServices, bodies: readonly BodyView[]): OverlayModel {
  const s = sceneOf(app, bodies);
  const p = session.preview.peek();
  const plane = p?.plane ?? session.plane();
  const cameraDistance = s.cameraPos ? norm(sub(s.cameraPos, plane.point)) : 0;
  const grid = gridShapes(plane, cameraDistance, (value) => lengthUnit(app, value, bodies), s.project);
  const hoverState = session.hover.peek();
  const hoverAt = !p && hoverState && session.armed.peek() ? s.project(hoverState.pos) : null;
  const hover: Disc | null = usable(hoverAt) ? { x: hoverAt.x, y: hoverAt.y, r: 5 } : null;
  if (!p) return { ...EMPTY_MODEL, grid: grid.lines, gridLabel: grid.label, hover };

  const at = s.project(p.aim.pos);
  const body: Disc | null = usable(at) ? { x: at.x, y: at.y, r: 6 } : null;
  const px = p.aim.centre ? dragFromSpeed(p.aim.speed, p.aim.circular) : p.dragPx;
  const dir = p.aim.speed > 0 ? normalize(p.aim.relVel) : null;
  const shapes = aimShapes(p.aim, p.prediction, s, p.spec.kind === 'blackhole');
  const arrow = arrowShape(p.aim.pos, dir, px, s.cameraPos, s.project);
  return { ...EMPTY_MODEL, grid: grid.lines, gridLabel: grid.label, body, arrow, readout: readoutAt(p.pointer, body, arrow, p.lines), ...shapes };
}

/** Everything the select tool draws this frame. */
export function selectOverlay(session: Pick<SelectSession, 'preview' | 'hoverId' | 'hoverHandle' | 'handleOf'>, app: AppServices, bodies: readonly BodyView[]): OverlayModel {
  const s = sceneOf(app, bodies);
  const selectedId = app.selection.peek();
  const highlights: (Disc & { selected: boolean })[] = [];
  const ringOf = (id: string | null, selected: boolean): void => {
    const b = bodies.find((x) => x.id === id);
    const at = b ? s.project(b.pos) : null;
    if (usable(at)) highlights.push({ x: at.x, y: at.y, r: selected ? 14 : 11, selected });
  };
  ringOf(selectedId, true);
  const hovered = session.hoverId.peek();
  if (hovered !== selectedId) ringOf(hovered, false);

  let arrow: OverlayModel['arrow'] = null;
  let handle: OverlayModel['handle'] = null;
  const selected = bodies.find((b) => b.id === selectedId);
  const h: Handle | null = selected ? session.handleOf(selected.id) : null;
  if (selected && h) {
    arrow = arrowShape(selected.pos, h.dir, h.px, s.cameraPos, s.project);
    // No handle on a body at rest or nearly so: its end would cover the body.
    if (arrow && h.px >= HANDLE_MIN_PX) handle = { x: arrow.x2, y: arrow.y2, r: 7, hot: session.hoverHandle.peek() };
  }
  const p = session.preview.peek();
  if (!p) return { ...EMPTY_MODEL, highlights, arrow, handle };
  const shapes = aimShapes(p.aim, p.prediction, s, false);
  const at = s.project(p.aim.pos);
  return { ...EMPTY_MODEL, highlights, arrow, handle, readout: readoutAt(p.pointer, usable(at) ? at : null, arrow, p.lines), ...shapes };
}
