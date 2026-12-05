// What the orbit explorer shows, worked out from a snapshot without a page (plan T35): which
// body, about which primary, its constants and the "what if" ones, the verdict and its reason
// in words, the read-out lines, and the frame and curves of the plot.
//
// The one thing to know before changing anything: everything a visitor reads is built here and
// tested in Node (tests/ui/orbit/model.test.ts); OrbitView only lays it out and plot.ts only
// draws it. A primary without spin is spherically symmetric, so its orbits are shown in their
// own plane: L becomes the total sqrt(L_z^2 + Q) and Q zero there, which changes no radial
// number and lets every orbit about a star or a Schwarzschild hole use the familiar V_eff.
import { type SimSnapshot } from '../../contracts/sim';
import { SIM_TIME_S, YEAR_S, type Dimension } from '../../contracts/units';
import { type KerrHole } from '../../physics/kerr/field';
import { horizonRadius, iscoRadius, marginallyBoundRadius, photonOrbitRadius, type Sense } from '../../physics/kerr/radii';
import {
  analyseRadial, effectivePotential, epicyclic, fundamentalFrequencies, precessionOf, radialR,
  type Epicyclic, type FundamentalFrequencies, type Precession, type RadialAnalysis, type RadialConstants,
} from '../../physics/radial/index';
import { constantsOf, isOutward, twoBodyOf, type TwoBody } from '../../physics/radial/state';
import { ksRadius } from '../../physics/kerr/field';

export type PlotMode = 'veff' | 'radial';

/** The visitor's "what if": an energy and a factor on the angular momentum, both null when unchanged. */
export interface WhatIf {
  /** Energy per unit rest mass, absolute. */
  readonly energy: number | null;
  /** Factor on L_z and on sqrt(Q) together, so the orbit keeps its tilt. */
  readonly lScale: number | null;
}

export const NO_WHAT_IF: WhatIf = { energy: null, lScale: null };

export interface Marker {
  readonly key: 'horizon' | 'photonOrbit' | 'isco' | 'marginal' | 'surface';
  readonly r: number;
  readonly label: string;
}

export interface PlotFrame {
  /** log10 of r / M at the left and right edges. */
  readonly xLo: number;
  readonly xHi: number;
  /** Vertical range: E - 1 for the potential, R / r^4 for the radial function. */
  readonly yLo: number;
  readonly yHi: number;
}

export interface OrbitReady {
  readonly status: 'ok';
  readonly id: string;
  readonly name: string;
  readonly primaryName: string;
  readonly primaryKind: string;
  readonly hole: KerrHole;
  /** The primary's surface for a star or planet, 0 for a hole. */
  readonly surface: number;
  /** Boyer-Lindquist radius now, and whether it is growing. */
  readonly r: number;
  readonly outward: boolean;
  /** The constants in the primary's frame, as the body has them. */
  readonly raw: RadialConstants;
  /** The constants the plot uses (in the orbit's plane when the primary has no spin). */
  readonly live: RadialConstants;
  /** The same with the "what if" applied. */
  readonly shown: RadialConstants;
  readonly changed: boolean;
  /** True when the orbit lies in the equatorial plane, or the primary has no spin. */
  readonly planar: boolean;
  readonly sense: Sense;
  readonly liveAnalysis: RadialAnalysis;
  readonly analysis: RadialAnalysis;
  readonly frequencies: FundamentalFrequencies | null;
  readonly precession: Precession | null;
  /** A circular orbit at the present radius, when one exists there. */
  readonly epicyclic: Epicyclic | null;
  readonly markers: readonly Marker[];
  /** One frame per plot mode, from the body's own constants, so a "what if" does not move the axes. */
  readonly frames: Readonly<Record<PlotMode, PlotFrame>>;
  /** The default plot: the potential for a planar orbit, the radial function otherwise. */
  readonly defaultMode: PlotMode;
}

export interface OrbitAbsent {
  readonly status: 'none' | 'alone' | 'impossible';
  readonly message: string;
}

export type OrbitState = OrbitReady | OrbitAbsent;

/** The body to explain: the selection, or with nothing selected the piloted probe. -1 when there is none. */
export function subjectIndex(snapshot: SimSnapshot, selection: string | null): number {
  if (selection !== null) {
    const i = snapshot.meta.findIndex((m) => m.id === selection);
    if (i >= 0) return i;
  }
  return snapshot.meta.findIndex((m) => m.piloted);
}

const isPlanar = (c: RadialConstants, hole: KerrHole): boolean => hole.a < 1e-9 * hole.mass || Math.abs(c.carter) <= 1e-9 * (c.lz * c.lz + hole.mass * hole.mass);

/** The constants of a primary without spin seen in the orbit's own plane. */
function inPlane(c: RadialConstants, hole: KerrHole): RadialConstants {
  if (hole.a >= 1e-9 * hole.mass) return c;
  const l = Math.sqrt(c.lz * c.lz + Math.max(0, c.carter));
  return { energy: c.energy, lz: c.lz < 0 ? -l : l, carter: 0 };
}

/** Apply a "what if" to constants. */
export function applyWhatIf(c: RadialConstants, w: WhatIf): RadialConstants {
  const k = w.lScale ?? 1;
  return { energy: w.energy ?? c.energy, lz: c.lz * k, carter: c.carter * k * k };
}

/** The full analysis of body `index`, or why there is none. */
export function analyseOrbit(snapshot: SimSnapshot, index: number, whatIf: WhatIf = NO_WHAT_IF): OrbitState {
  if (index < 0) return { status: 'none', message: 'Select a star, a planet or a probe near a black hole, or launch the ship, to see its orbit here.' };
  const meta = snapshot.meta[index]!;
  const tb = twoBodyOf(snapshot, index);
  if (!tb) {
    // Rev (visitor QA 3): say what to do next. A hole alone in its scene is the usual case.
    const others = snapshot.meta.length > 1;
    const hint = others ? 'Select another body, or throw one with the Throw tool, to see its orbit.' : 'Throw a star or a probe near it with the Throw tool, then select it, to see its orbit.';
    return { status: 'alone', message: `${meta.name} has nothing much heavier near it to orbit. ${hint}` };
  }
  return analyseTwoBody(snapshot, tb, whatIf);
}

export function analyseTwoBody(snapshot: SimSnapshot, tb: TwoBody, whatIf: WhatIf): OrbitState {
  const meta = snapshot.meta[tb.index]!;
  const pmeta = snapshot.meta[tb.primary]!;
  const hole = tb.hole;
  const raw = constantsOf(tb.x, tb.v, hole);
  if (!raw) return { status: 'impossible', message: `${meta.name} is moving at or beyond the local speed of light, so it has no orbit.` };
  const r = ksRadius(tb.x, hole.a);
  const outward = isOutward(tb.x, tb.v, hole);
  const live = inPlane(raw, hole);
  const shown = applyWhatIf(live, whatIf);
  const changed = whatIf.energy !== null || (whatIf.lScale !== null && whatIf.lScale !== 1);
  const planar = isPlanar(live, hole);
  const sense: Sense = live.lz < 0 ? -1 : 1;
  const liveAnalysis = analyseRadial(r, live, hole, outward, tb.surface);
  const analysis = changed ? analyseRadial(r, shown, hole, outward, tb.surface) : liveAnalysis;
  let frequencies: FundamentalFrequencies | null = null;
  if ((analysis.verdict === 'bound' || analysis.verdict === 'circular') && analysis.periapsis !== null && analysis.apoapsis !== null) {
    frequencies = fundamentalFrequencies(shown, analysis.periapsis, analysis.apoapsis, hole);
  }
  const precession = frequencies ? precessionOf(frequencies) : null;
  const photon = photonOrbitRadius(hole, sense);
  const epi = r > photon * 1.0001 && tb.surface < r ? epicyclic(r, hole, sense) : null;
  const markers: Marker[] = [];
  if (pmeta.kind === 'blackhole') {
    markers.push({ key: 'horizon', r: horizonRadius(hole), label: 'Horizon' });
    markers.push({ key: 'photonOrbit', r: photon, label: 'Photon orbit' });
    markers.push({ key: 'marginal', r: marginallyBoundRadius(hole, sense), label: 'Marginally bound' });
    markers.push({ key: 'isco', r: iscoRadius(hole, sense), label: 'Innermost stable' });
  } else if (tb.surface > 0) markers.push({ key: 'surface', r: tb.surface, label: 'Surface' });
  const frames = { veff: frameOf('veff', r, live, liveAnalysis, hole, tb.surface), radial: frameOf('radial', r, live, liveAnalysis, hole, tb.surface) };
  return {
    status: 'ok', id: meta.id, name: meta.name, primaryName: pmeta.name, primaryKind: pmeta.kind, hole, surface: tb.surface, r, outward,
    raw, live, shown, changed, planar, sense, liveAnalysis, analysis, frequencies, precession, epicyclic: epi, markers, frames,
    defaultMode: planar ? 'veff' : 'radial',
  };
}

/** The constants to give the body when the visitor presses Apply, in the primary's frame. */
export function targetConstants(raw: RadialConstants, whatIf: WhatIf): RadialConstants {
  return applyWhatIf(raw, whatIf);
}

/** The innermost radius anything here applies to: the horizon or the surface. */
export const innerEdge = (o: Pick<OrbitReady, 'hole' | 'surface'>): number => (o.surface > 0 ? o.surface : horizonRadius(o.hole));

/** What the plot draws at radius r: V - 1, or R / r^4. NaN inside the inner edge. */
export function plotValue(mode: PlotMode, r: number, c: RadialConstants, hole: KerrHole, edge: number): number {
  if (!(r > edge)) return Number.NaN;
  if (mode === 'veff') return effectivePotential(r, c.lz, c.carter, hole) - 1;
  return radialR(r, c, hole) / (r * r * r * r);
}

/**
 * Axes that show the orbit: in r from just inside the inner edge to past the apoapsis, on a log
 * scale; in height, the bottom of the well round the orbit up to a little above the energy for
 * the potential, and the largest positive R round the orbit for the radial function.
 */
export function frameOf(mode: PlotMode, r: number, c: RadialConstants, an: RadialAnalysis, hole: KerrHole, surface: number): PlotFrame {
  const M = hole.mass;
  const edge = surface > 0 ? surface : horizonRadius(hole);
  const far = Math.max(an.apoapsis ?? 0, r, an.periapsis ?? 0) * (an.apoapsis !== null ? 2.5 : 8);
  let xLo = Math.log10(edge / M) - 0.05;
  let xHi = Math.log10(Math.max(far, 12 * M, edge * 3) / M);
  if (xHi - xLo < 1) xHi = xLo + 1;
  // Round the orbit: from a little inside the periapsis (or r) to a little past the apoapsis (or r).
  const lo = Math.max(edge * 1.0001, (an.periapsis ?? r) / 1.6);
  const hi = Math.max(lo * 1.01, (an.apoapsis ?? r) * 1.6);
  const n = 240;
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i <= n; i++) {
    const x = lo * Math.pow(hi / lo, i / n);
    const y = plotValue(mode, x, c, hole, edge);
    if (Number.isFinite(y)) { min = Math.min(min, y); max = Math.max(max, y); }
  }
  if (mode === 'veff') {
    const e = c.energy - 1;
    if (!Number.isFinite(min)) min = e - 1e-3;
    const d = Math.max(e - min, 0.1 * Math.abs(min), 1e-12);
    return { xLo, xHi, yLo: min - 0.3 * d, yHi: e + 1.1 * d };
  }
  const top = max > 0 ? max : Math.max(Math.abs(min), 1e-30);
  xLo = Math.max(xLo, Math.log10(edge / M) - 0.05);
  return { xLo, xHi, yLo: -1.1 * top, yHi: 1.4 * top };
}

/** The barrier's top: the largest V between the inner edge and r, for the verdict and the plot. */
export function barrierTop(o: OrbitReady): { r: number; energy: number } | null {
  return o.analysis.barrier;
}

// ----- words -----

export type Format = (value: number, dimension: Dimension, digits?: number) => string;

/** E for reading: plain digits when it is far from 1, else "1 - 2.31e-5" so the part that matters shows. */
export function energyText(E: number): string {
  if (!Number.isFinite(E)) return 'unknown';
  const d = E - 1;
  if (Math.abs(d) >= 1e-3) return E.toFixed(5);
  if (d === 0) return '1';
  return `1 ${d < 0 ? '-' : '+'} ${Math.abs(d).toExponential(2)}`;
}

/** A number of gravitational radii, to three figures. */
export function inM(r: number, hole: KerrHole): string {
  const x = r / hole.mass;
  return `${x >= 1e5 || x < 0.01 ? x.toExponential(2) : x.toPrecision(3)} M`;
}

/** A radius in the visitor's length unit and in M. */
export function radiusText(r: number, hole: KerrHole, format: Format): string {
  const text = format(r, 'length', 4);
  // When the visitor reads lengths in gravitational radii already, once is enough.
  return /\brg\b/.test(text) ? text : `${text} (${inM(r, hole)})`;
}

/** An angle in the unit that suits its size: whole turns, degrees, arcminutes or arcseconds. */
export function angleText(rad: number): string {
  if (!Number.isFinite(rad)) return 'unknown';
  const deg = (Math.abs(rad) * 180) / Math.PI;
  const sign = rad < 0 ? '-' : '';
  if (deg >= 720) return `${sign}${(deg / 360).toPrecision(3)} turns`;
  if (deg >= 1) return `${sign}${deg.toPrecision(3)} degrees`;
  if (deg * 60 >= 1) return `${sign}${(deg * 60).toPrecision(3)} arcminutes`;
  const sec = deg * 3600;
  return `${sign}${sec >= 0.01 ? sec.toPrecision(3) : sec.toExponential(2)} arcseconds`;
}

export const VERDICT_TITLE: Readonly<Record<RadialAnalysis['verdict'], string>> = {
  bound: 'Bound',
  circular: 'Circular',
  unstable: 'Unstable circular',
  plunging: 'Plunging',
  escaping: 'Escaping',
  collides: 'Hits the surface',
  inside: 'Inside the horizon',
  forbidden: 'Not possible here',
};

/** The verdict and why, in a few plain sentences. */
export function verdictText(o: OrbitReady, format: Format): string {
  const an = o.analysis;
  const E = o.shown.energy;
  const R = (r: number): string => radiusText(r, o.hole, format);
  const what = o.changed ? 'With these values the body would be' : `${o.name} is`;
  const eText = `E = ${energyText(E)}`;
  switch (an.verdict) {
    case 'bound':
      return `${VERDICT_TITLE.bound}. ${what} held between ${R(an.periapsis!)} and ${R(an.apoapsis!)}. ${eText} is below 1, the energy of a body at rest far away, and the potential rises above it on both sides, so it turns round at those two radii and comes back.`;
    case 'circular': {
      const near = o.markers.find((m) => m.key === 'isco');
      const edge = near && o.r < near.r * 1.05 ? ' It is close to the innermost stable orbit: a small push inwards and it falls in.' : '';
      return `${VERDICT_TITLE.circular}. ${what} on a circular orbit at ${R(o.r)}: its energy sits at the bottom of the potential well.${edge}`;
    }
    case 'unstable':
      // Rev 2 (final review finding 3): exactly on the barrier's top, R has a double root at r.
      return `${VERDICT_TITLE.unstable}. ${what} on a circular orbit at ${R(o.r)}, balanced on the top of the potential barrier: ${eText} is exactly the barrier's height there. The least push inwards and it falls into the hole; the least push outwards and it moves away.`;
    case 'plunging': {
      const top = barrierTop(o);
      const rise = an.apoapsis !== null && o.outward ? ` It rises to ${R(an.apoapsis)} first, then falls.` : '';
      const why = top && top.energy < E
        ? `${eText} is above the top of the potential barrier (about ${energyText(top.energy)} at ${R(top.r)}), so nothing turns it round on the way in.`
        : top
          ? `It is already inside the barrier's top at ${R(top.r)}, so nothing turns it round on the way in.`
          : 'Its angular momentum is too small to raise any barrier at all, so nothing turns it round on the way in.';
      return `${VERDICT_TITLE.plunging}. ${what} falling into the hole. ${why}${rise}`;
    }
    case 'escaping': {
      const pass = an.periapsis !== null && !o.outward ? ` It passes ${R(an.periapsis)} first.` : '';
      return `${VERDICT_TITLE.escaping}. ${what} leaving for good. ${eText} is at least 1, the energy of a body at rest far away, and nothing outside turns it back.${pass}`;
    }
    case 'collides':
      return `${VERDICT_TITLE.collides}. ${what} on a path that reaches the surface of ${o.primaryName} (${R(o.surface)}).`;
    case 'inside':
      return `${VERDICT_TITLE.inside}. ${o.name} is inside the horizon, where every path leads inwards.`;
    case 'forbidden':
      return `${VERDICT_TITLE.forbidden}. At ${R(o.r)} the potential is above ${eText}: no body at this radius can have this energy with this angular momentum. Raise the energy or lower the angular momentum.`;
  }
}

export interface ReadoutRow {
  readonly label: string;
  readonly value: string;
  readonly note?: string;
}

/** The read-out, row by row. */
export function readoutRows(o: OrbitReady, format: Format): ReadoutRow[] {
  const c = o.shown;
  const M = o.hole.mass;
  const rows: ReadoutRow[] = [
    { label: 'Energy, E', value: energyText(c.energy), note: 'per unit rest mass' },
    { label: o.hole.a > 1e-9 * M ? 'Angular momentum, L_z' : 'Angular momentum, L', value: `${(c.lz / M).toPrecision(4)} M` },
  ];
  if (o.hole.a > 1e-9 * M) rows.push({ label: 'Carter constant, Q', value: `${(c.carter / (M * M)).toPrecision(4)} M^2`, note: o.planar ? 'in the equatorial plane' : undefined });
  rows.push({ label: 'Radius now', value: radiusText(o.r, o.hole, format) });
  const an = o.analysis;
  rows.push({ label: 'Periapsis', value: an.periapsis !== null ? radiusText(an.periapsis, o.hole, format) : 'none, it reaches the hole' });
  rows.push({ label: 'Apoapsis', value: an.apoapsis !== null ? radiusText(an.apoapsis, o.hole, format) : 'none, it leaves' });
  const f = o.frequencies;
  if (f) {
    // Rev 2 (final review finding 4): a retrograde orbit's azimuthal frequency is negative; its period is 2 pi over the size.
    const period = (w: number): string => (Number.isFinite(w) && w !== 0 ? format((2 * Math.PI) / Math.abs(w), 'time', 4) : 'none');
    rows.push({ label: 'Orbital period', value: period(f.omegaPhi), note: 'once round the spin axis, by a distant clock' });
    rows.push({ label: 'Radial period', value: period(f.omegaR), note: 'periapsis to periapsis' });
    rows.push({ label: 'Vertical period', value: period(f.omegaTheta), note: o.planar ? 'of a small tilt' : 'up through the equator and back' });
    // Per century as well for a short orbit in a weak field, as Mercury's 43 arcseconds are quoted.
    const century = (100 * YEAR_S) / SIM_TIME_S;
    const weak = o.precession!.periapsisPerOrbit < Math.PI / 180 && (2 * Math.PI) / Math.abs(f.omegaR) < century / 10;
    const perCentury = weak ? `; ${angleText(o.precession!.periapsisRate * century)} per century` : '';
    rows.push({ label: 'Periapsis advance', value: `${angleText(o.precession!.periapsisPerOrbit)} per orbit${perCentury}`, note: f.converged ? undefined : 'about: close to the edge of stability' });
    rows.push({ label: 'Nodal precession', value: o.hole.a > 1e-9 * M ? `${angleText(o.precession!.nodalPerOrbit)} per orbit` : 'none without spin', note: 'Lense-Thirring' });
  }
  const e = o.epicyclic;
  if (e) {
    const period = (w: number): string => (w > 0 ? format((2 * Math.PI) / w, 'time', 3) : 'none: unstable here');
    rows.push({ label: 'Circular orbit here', value: format((2 * Math.PI) / Math.abs(e.omegaPhi), 'time', 3), note: 'orbital period' });
    rows.push({ label: 'Radial epicycle', value: period(e.omegaR) });
    rows.push({ label: 'Vertical epicycle', value: period(e.omegaTheta) });
  }
  return rows;
}

/** A short description of the plot for screen readers: what it shows and where the body is. */
export function plotSummary(o: OrbitReady, mode: PlotMode, format: Format): string {
  const what = mode === 'veff' ? 'Effective potential against radius, log scale, with the energy line' : 'Radial function R against radius, log scale; the body can be only where it is above zero';
  const marks = o.markers.map((m) => `${m.label.toLowerCase()} at ${inM(m.r, o.hole)}`).join(', ');
  return `${what}. ${o.name} is at ${radiusText(o.r, o.hole, format)}. Marked: ${marks}.`;
}
