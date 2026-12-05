// One throw, worked out (plan T20): from where the body is put and how the visitor dragged to
// the velocity it is given, the speeds it is measured against, whether it will fall in, and the
// words of the read-out. No page.
//
// The one thing to know before changing anything: the pointer tool and the "by numbers" form
// both come through `solveAim`, and the select tool's velocity handle comes through the same
// speed scale, so a throw made by keyboard is the same throw as one made by dragging. The
// read-out prefers what the predicted path found (the real closest approach, a capture) over
// Kepler's formulas, which near a hole put the closest approach about twice too far out; where
// it has to fall back on them it says "by Kepler's laws".
import { add, norm, scale, sub, type Vec3 } from '../contracts/math';
import { type BodyKind } from '../contracts/scene';
import { type Dimension } from '../contracts/units';
import { type KerrHole, kerrHole } from '../physics/kerr/field';
import { geodesicShare } from '../physics/nbody/weights';
import { elementsFromState, periapsisDistance } from '../physics/orbits/kepler';
import { type Fate, fate } from '../physics/tidal/tidal';
import { type BodyView, capSpeed } from '../ui/editor/model';
import { type CaptureAim, captureAim } from './capture';
import { type ThrownSpec } from './kinds';
import { type Prediction } from './predict';
import { type Snap, applySnap } from './snaps';
import { tidalStartLine } from './tidal-start';
import { dominantAt, localSpeeds, speedFromDrag } from './speed';

export interface AimInput {
  readonly bodies: readonly BodyView[];
  readonly spec: ThrownSpec;
  /** Where the body is put, scene coordinates. */
  readonly pos: Vec3;
  /** The way the visitor dragged, a unit vector in the scene; null for a press with no drag. */
  readonly dir: Vec3 | null;
  /** The drag's length in CSS pixels. */
  readonly dragPx: number;
  /** Unit normal of the working plane. */
  readonly normal: Vec3;
  readonly snap: Snap;
  /** The closest approach the 'periapsis' snap asks for, in gravitational radii of the body gone round (its mass). */
  readonly periapsisM: number;
  /** A body to leave out of the search for what the throw goes round (the body itself, when one is being re-aimed). */
  readonly exceptId?: string | null;
}

export interface Aim {
  readonly pos: Vec3;
  /** Velocity in the scene. */
  readonly vel: Vec3;
  /** The body the throw goes round, or null when nothing in the scene has mass. */
  readonly centre: BodyView | null;
  /** Velocity relative to the centre, and its size. */
  readonly relVel: Vec3;
  readonly speed: number;
  /** Local circular and escape speeds, and the distance from the centre; zero without one. */
  readonly circular: number;
  readonly escape: number;
  readonly distance: number;
  /** The snap that was applied, and why the one asked for was not, if it was not. */
  readonly applied: Snap;
  readonly note: string | null;
  /** True when the speed had to be held below light speed. */
  readonly capped: boolean;
  /** True when the body would move on the centre's geodesics (a light body near a hole). */
  readonly geodesic: boolean;
  /** The capture ring and whether this aim falls in; null unless the centre is a hole and the body is light. */
  readonly capture: CaptureAim | null;
}

/** Work a throw out. A press with no drag (`dir` null and no length) is a circular orbit, whatever the snap. */
export function solveAim(input: AimInput): Aim {
  const { spec, pos } = input;
  const centre = dominantAt(pos, input.bodies, input.exceptId ?? null);
  if (!centre) {
    // Nothing to go round: the drag is a plain speed, a pixel a thousandth of light speed.
    const speed = Math.min(0.5, Math.max(0, input.dragPx) * 1e-3);
    const vel = input.dir ? scale(input.dir, speed) : ([0, 0, 0] as Vec3);
    return { pos, vel, centre: null, relVel: vel, speed: norm(vel), circular: 0, escape: 0, distance: 0, applied: 'free', note: null, capped: false, geodesic: false, capture: null };
  }
  const rel = sub(pos, centre.pos);
  const local = localSpeeds(pos, spec.mass, centre, input.normal);
  const mu = centre.mass + Math.max(spec.mass, 0);
  const geodesic = centre.kind === 'blackhole' && geodesicShare(spec.mass, spec.kind, centre.mass, centre.kind, local.distance) > 0.5;
  const tap = !input.dir && !(input.dragPx > 0);
  const snapped = applySnap(tap ? 'circular' : input.snap, {
    rel,
    dir: input.dir,
    speed: speedFromDrag(input.dragPx, local.circular),
    normal: input.normal,
    mu,
    circular: local.circular,
    geodesic,
    periapsis: input.periapsisM * centre.mass,
  });
  const relCap = capSpeed(snapped.vel);
  const whole = capSpeed(add(centre.vel, relCap.vel));
  const relVel = sub(whole.vel, centre.vel);
  const capture = geodesic ? captureAim(rel, relVel, { mass: centre.mass, chi: centre.chi }, mu) : null;
  return {
    pos,
    vel: whole.vel,
    centre,
    relVel,
    speed: norm(relVel),
    circular: local.circular,
    escape: local.escape,
    distance: local.distance,
    applied: snapped.applied,
    note: snapped.note,
    capped: relCap.capped || whole.capped,
    geodesic,
    capture,
  };
}

/** What becomes of the thrown body, as far as the prediction can tell. */
export type Outcome = 'orbit' | 'escape' | 'captured' | 'collision' | 'unknown';

export interface AimSummary {
  /** The closest approach to the centre, or null when there is none to speak of. */
  readonly periapsis: number | null;
  /** True when that number is Kepler's and not the predicted path's. */
  readonly periapsisIsKepler: boolean;
  readonly outcome: Outcome;
  /** Name of the body that catches or is hit, when one does. */
  readonly outcomeBody: string | null;
  /** What the pass does to a thrown star (plan T21's `fate`); null for anything but a star about a hole. */
  readonly starFate: Fate | null;
}

const holeOf = (centre: BodyView, mass: number, capture: CaptureAim | null): { readonly hole: KerrHole; readonly sense: 1 | -1 } =>
  capture ? { hole: capture.constants.hole, sense: capture.constants.sense } : { hole: kerrHole(mass, 0), sense: 1 };

/** What the throw will do: the predicted path's findings where there are any, Kepler's otherwise. */
export function summarize(aim: Aim, spec: ThrownSpec, prediction: Prediction | null, bodies: readonly BodyView[]): AimSummary {
  const centre = aim.centre;
  if (!centre) return { periapsis: null, periapsisIsKepler: false, outcome: 'unknown', outcomeBody: null, starFate: null };
  const nameOf = (id: string): string | null => bodies.find((b) => b.id === id)?.name ?? null;
  const mu = centre.mass + Math.max(spec.mass, 0);
  const el = elementsFromState(sub(aim.pos, centre.pos), aim.relVel, mu);
  const kepler = el.p > 0 ? periapsisDistance(el) : 0;

  let outcome: Outcome = 'unknown';
  let outcomeBody: string | null = null;
  let periapsis: number | null = null;
  let periapsisIsKepler = false;
  const pathFor = prediction && prediction.refId === centre.id ? prediction : null;
  if (pathFor) {
    const stop = pathFor.markers.find((m) => m.kind === 'horizon' || m.kind === 'collision');
    if (pathFor.end === 'captured' || pathFor.end === 'collision') {
      outcome = pathFor.end;
      outcomeBody = stop ? nameOf(stop.bodyId) : centre.name;
    } else if (pathFor.end === 'left') outcome = 'escape';
    else if (pathFor.end === 'time') outcome = el.e < 1 ? 'orbit' : 'escape';
    periapsis = pathFor.periapsis;
  }
  if (outcome === 'unknown' && aim.capture?.captured) {
    outcome = 'captured';
    outcomeBody = centre.name;
  }
  if (periapsis === null && outcome !== 'captured' && outcome !== 'collision' && kepler > 0) {
    periapsis = kepler;
    periapsisIsKepler = true;
  }

  let starFate: Fate | null = null;
  if (spec.kind === 'star' && centre.kind === 'blackhole') {
    const { hole, sense } = holeOf(centre, mu, aim.capture);
    const polytrope = spec.polytrope ?? 3;
    // A path that ends in the hole has no closest approach: plan T21 asks for 0 then. Kepler's
    // closest approach is not the real one near a hole (about twice too large at the limit),
    // so a fate read from it is only given far out, where the two agree.
    const real = outcome === 'captured' ? 0 : periapsisIsKepler ? null : periapsis;
    const usable = real ?? (kepler > 50 * centre.mass ? kepler : null);
    if (usable !== null) starFate = fate({ mass: spec.mass, radius: spec.radius, polytrope }, hole, usable, sense);
  }
  return { periapsis, periapsisIsKepler, outcome, outcomeBody, starFate };
}

export const FATE_WORDS: Readonly<Record<Fate, string>> = {
  untouched: 'The star passes unharmed.',
  partial: 'The hole strips part of the star.',
  disrupted: 'The star is torn apart.',
  'swallowed-whole': 'The star is swallowed whole: its tidal radius is inside the horizon.',
};

export type Format = (value: number, dimension: Dimension, digits?: number) => string;

const ratio = (x: number): string => (x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2));

/** The read-out's lines, shortest first use: speed, its measure against the local speeds, the closest approach, what happens. */
export function readoutLines(aim: Aim, summary: AimSummary, format: Format, kind: BodyKind, pushedBy: string | null, tidalBy: string | null = null): string[] {
  const lines: string[] = [`Speed ${format(aim.speed, 'speed', 3)}`];
  if (aim.centre && aim.circular > 0) {
    const perCircular = aim.speed / aim.circular;
    const perEscape = aim.escape > 0 ? aim.speed / aim.escape : 0;
    lines.push(`${ratio(perCircular)} of circular speed, ${ratio(perEscape)} of escape speed`);
  }
  if (aim.centre && summary.periapsis !== null && summary.periapsis > 0) {
    lines.push(`Closest to ${aim.centre.name}: about ${format(summary.periapsis, 'length', 3)}${summary.periapsisIsKepler ? ' by Kepler\'s laws' : ''}`);
  }
  if (summary.outcome === 'captured') lines.push(kind === 'blackhole' ? `Merges with ${summary.outcomeBody ?? 'the hole'}.` : `Falls into ${summary.outcomeBody ?? 'the hole'}.`);
  else if (summary.outcome === 'collision') lines.push(`Hits ${summary.outcomeBody ?? 'another body'}.`);
  else if (summary.outcome === 'escape') lines.push('Leaves and does not come back.');
  else if (summary.outcome === 'orbit') lines.push('Stays in orbit.');
  // No ring is drawn when no aim could miss: say why, or the missing ring looks like a fault.
  if (aim.capture && aim.capture.captured && aim.capture.ring === null && aim.speed > 0) lines.push('At this speed any aim falls in.');
  if (summary.starFate && summary.outcome !== 'collision') lines.push(FATE_WORDS[summary.starFate]);
  if (aim.note) lines.push(aim.note);
  if (aim.capped) lines.push('Held just below light speed.');
  if (tidalBy) lines.push(tidalStartLine(tidalBy));
  if (pushedBy) lines.push(`Moved out of ${pushedBy}.`);
  return lines;
}
