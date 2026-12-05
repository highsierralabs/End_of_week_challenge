// What the ship's display says, as plain text worked out from the worker's read-out (plan T19):
// the two clocks, speed, distance, tides against the two marks, what the path will do, and the
// engine. No page: the components only place these strings.
//
// The one thing to know before changing anything: every string here is something a visitor
// reads as a statement of fact, so it says "about" where the number is rounded and says what
// cannot be known instead of showing a number that means nothing (the far clock inside the
// horizon). The numbers themselves are the worker's (`extras.probe`); nothing is recomputed
// here but units.
import { type ProbeLost, type ProbeReadout } from '../../sim/systems/probe/types';
import { BODY_LENGTH_M, PERSON_LIMIT_G, accelInG, steelLimitG, tideInG } from '../../physics/probe/units';
import { type Dimension } from '../../contracts/units';
import { formatNumber } from '../kit/quantity-core';

/** The app's formatter: a sim-unit value as text in the visitor's unit (`AppServices.format`). */
export type Format = (value: number, dimension: Dimension, digits?: number) => string;

/** The tide gauge runs over these powers of ten of g, on a logarithmic scale. */
export const GAUGE_MIN_LOG = -6;
export const GAUGE_MAX_LOG = 9;

/** Where a number of g falls on the gauge, 0 to 1. */
export function gaugeFraction(g: number): number {
  if (!(g > 0)) return 0;
  return Math.min(1, Math.max(0, (Math.log10(g) - GAUGE_MIN_LOG) / (GAUGE_MAX_LOG - GAUGE_MIN_LOG)));
}

/** A number of g as a visitor reads it: "about 204,000 g", "about 21 million g", "about 5 x 10^-11 g". */
export function gText(g: number): string {
  if (!Number.isFinite(g)) return 'more than any engine could give';
  if (g === 0) return '0 g';
  const a = Math.abs(g);
  if (a >= 1e15) return `about ${formatNumber(g, 2, { notation: 'times' })} g`;
  if (a >= 1e12) return `about ${formatNumber(g / 1e12, 2)} trillion g`;
  if (a >= 1e9) return `about ${formatNumber(g / 1e9, 2)} billion g`;
  if (a >= 1e6) return `about ${formatNumber(g / 1e6, 2)} million g`;
  if (a >= 1000) return `about ${Number(g.toPrecision(3)).toLocaleString('en-US')} g`;
  if (a >= 0.001) return `about ${formatNumber(g, 2)} g`;
  return `about ${formatNumber(g, 2, { notation: 'times' })} g`;
}

export type TideLevel = 'calm' | 'person' | 'steel';

export interface ShipLines {
  /** The two clocks and their ratio. `farClock` is null inside the horizon: there is nothing to compare with. */
  readonly shipClock: string;
  readonly farClock: string | null;
  readonly ratio: string;
  readonly ratioNote: string;
  readonly speed: string;
  /** Where the ship is relative to the horizon, in the visitor's unit and in gravitational radii. */
  readonly distance: string;
  readonly distanceNote: string;
  readonly tide: string;
  readonly tideNote: string;
  readonly tideLevel: TideLevel;
  /** Positions on the gauge, 0 to 1: the reading and the two marks. */
  readonly tideFraction: number;
  readonly personFraction: number;
  readonly steelFraction: number;
  readonly squeeze: string;
  /** One sentence on what the path does, and up to three rows of detail. */
  readonly path: string;
  readonly pathRows: readonly { readonly label: string; readonly value: string }[];
  /** Inside the horizon: the ship's own time left on this path. */
  readonly remaining: string | null;
  readonly engine: string;
  readonly thrust: string;
  readonly weight: string;
  readonly deltaV: string;
}

const inM = (length: number, mass: number, digits = 3): string => `${formatNumber(length / mass, digits)} M`;

/** Every string of the display for one read-out. */
export function shipLines(ship: ProbeReadout, format: Format): ShipLines {
  const hasHole = ship.holeId !== null && ship.holeMass > 0;
  const tideG = tideInG(ship.stretch, BODY_LENGTH_M);
  const steel = steelLimitG(BODY_LENGTH_M);
  const tideLevel: TideLevel = tideG >= steel ? 'steel' : tideG >= PERSON_LIMIT_G ? 'person' : 'calm';
  const tideNote = tideLevel === 'steel' ? 'Steel would be pulled apart' : tideLevel === 'person' ? 'No person would survive this' : tideG >= 0.5 ? 'You would feel this' : 'Too gentle to feel';

  let distance = 'No black hole here';
  let distanceNote = '';
  if (hasHole) {
    const gap = ship.radius - ship.horizon;
    if (ship.inside) {
      distance = 'Inside the horizon';
      distanceNote = `${inM(ship.radius, ship.holeMass)} from the centre`;
    } else {
      distance = format(gap, 'length', 3);
      distanceNote = `${inM(gap, ship.holeMass)} above the horizon, ${inM(ship.radius, ship.holeMass)} from the centre`;
    }
  } else if (ship.primaryId !== null) {
    distance = format(ship.distance, 'length', 3);
    distanceNote = 'from the nearest large body';
  }

  let path = 'Coasting';
  const pathRows: { label: string; value: string }[] = [];
  const o = ship.orbit;
  if (o) {
    const closest = o.periapsis !== null ? `${inM(o.periapsis, ship.holeMass)} (${format(o.periapsis, 'length', 3)})` : null;
    const farthest = o.apoapsis !== null ? `${inM(o.apoapsis, ship.holeMass)} (${format(o.apoapsis, 'length', 3)})` : null;
    if (o.kind === 'bound') {
      const round = o.periapsis !== null && o.apoapsis !== null && o.apoapsis / o.periapsis < 1.001;
      path = round ? 'In a circular orbit' : 'In orbit';
      if (closest) pathRows.push({ label: 'Closest', value: closest });
      if (farthest && !round) pathRows.push({ label: 'Farthest', value: farthest });
    } else if (o.kind === 'unbound') {
      path = closest ? 'Passing the hole and leaving' : 'Leaving for good';
      if (closest) pathRows.push({ label: 'Closest', value: closest });
    } else if (o.kind === 'plunging') {
      path = 'On a path into the hole';
      pathRows.push({ label: 'Horizon in', value: ship.toHorizon !== null ? `${format(ship.toHorizon, 'time', 3)} on your clock` : 'not yet known' });
    } else {
      path = 'Falling inwards: every path from here does';
    }
  }

  const engine = ship.engine === 'hold' ? 'Holding still' : ship.engine === 'off' ? 'Engines off' : ship.engine === 'push' ? 'Pushing where you look' : 'Engine on';
  return {
    shipClock: format(ship.tau, 'time', 5),
    farClock: ship.inside ? null : format(ship.far, 'time', 5),
    ratio: ship.inside ? 'Not comparable' : `${formatNumber(ship.rate * 100, 4)} %`,
    ratioNote: ship.inside
      ? 'No signal from here reaches that clock'
      : ship.rate > 0 ? `1 second here is ${formatNumber(1 / ship.rate, 4)} far away` : '',
    speed: `${formatNumber(ship.speed * 100, 4)} % of light speed`,
    distance,
    distanceNote,
    tide: gText(tideG),
    tideNote,
    tideLevel,
    tideFraction: gaugeFraction(tideG),
    personFraction: gaugeFraction(PERSON_LIMIT_G),
    steelFraction: gaugeFraction(steel),
    squeeze: gText(tideInG(ship.squeeze, BODY_LENGTH_M)),
    path,
    pathRows,
    remaining: ship.inside ? (ship.remaining !== null ? format(ship.remaining, 'time', 3) : 'not known') : null,
    engine,
    thrust: ship.thrust > 0 ? gText(accelInG(ship.thrust)) : 'none',
    weight: ship.hoverGravity !== null ? gText(accelInG(ship.hoverGravity)) : hasHole ? 'Nothing can hover here' : 'Nothing to hover over',
    deltaV: ship.deltaV > 0 ? `${formatNumber(ship.deltaV, 3)} c` : 'none',
  };
}

/** What to say when a ride has ended inside a hole. */
export function lostLines(lost: ProbeLost, format: Format): { readonly title: string; readonly text: string } {
  const inside = lost.tauAtHorizon !== null ? ` It crossed the horizon when its clock read ${format(lost.tauAtHorizon, 'time', 4)}, and the rest took ${format(lost.tau - lost.tauAtHorizon, 'time', 3)}.` : '';
  return {
    title: 'The ride is over',
    text: `The ship fell as far into the hole as this simulation follows it. Its clock read ${format(lost.tau, 'time', 5)} at the end.${inside} What happens beyond that point is not known, and nothing is shown.`,
  };
}

/** The throttle in a few words, short enough for the slider's own read-out in a narrow panel. */
export function throttleShort(throttle: number): string {
  return `${formatNumber(throttle, 2)} × local gravity`;
}

/** What the throttle gives here, in g, as a sentence. */
export function throttleNow(accelSim: number): string {
  return `That is ${gText(accelInG(accelSim))} here.`;
}

/** The throttle as a visitor reads it: the multiple of local gravity and what that is in g. */
export function throttleText(throttle: number, accelSim: number): string {
  return `${formatNumber(throttle, 2)} of local gravity, ${gText(accelInG(accelSim))}`;
}
