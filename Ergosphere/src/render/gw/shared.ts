// What the grid, the slice and their label share each frame (plan T26): the wave history as a
// texture, the orbit's axes, the spacing and the exaggeration. Worked out once per frame by
// whichever of the three layers draws first, and published in `waveDisplay` for the wave panel
// (plan T27) and the tests.
//
// The one thing to know before changing anything: what is kept between frames is in sim units
// (spacing, wavelength, the orbit's normal as a direction); the render-unit numbers handed to
// the shaders are made again every frame from the frame of reference, because the origin and
// the unit may change between frames (architecture.md section 4).
import { type FrameContext } from '../../contracts/render';
import { BODY_STRIDE, OFF_MASS, OFF_POS, OFF_VEL } from '../../contracts/sim';
import { type DataTexture, type Gfx } from '../../gfx/index';
import { createGwTexture, packHistory, packedTexels, type GwTexture } from './field';
import { MAX_SHIFT_CELLS, createScales, peakQdd, radiiOf, stepScales, waveOmegaOf, type WaveScales } from './scale';

/** What the displays show now, for the wave panel and the tests. Overwritten every frame; do not keep it. */
export const waveDisplay = {
  /** True when a history is drawn this frame. */
  active: false,
  grid: false,
  slice: false,
  /** The factor the strain is multiplied by in the grid: the very number printed. */
  exaggeration: 0,
  manual: false,
  /** Sim units. */
  spacing: 0,
  wavelength: 0,
  outerRadius: 0,
};

/** The orbit's axes and radii for this frame, in the scene's axes, and the history's uniforms. */
export interface WaveFrame {
  active: boolean;
  /** Source relative to the camera, render units. */
  src: Float32Array;
  e1: Float32Array;
  e2: Float32Array;
  e3: Float32Array;
  /** Render units. */
  spacing: number;
  rStart: number;
  rFull: number;
  rOuter: number;
  maxShift: number;
  /** Exaggeration times the history's scale over the frame's unit (see field.ts). */
  gain: number;
  /** The uniforms of the gwfield chunk. */
  history: { u_gwHistory: WebGLTexture | null; u_gwCount: number; u_gwNow: number; u_gwPerUnit: number };
  /** Normalisations of the slice's two colourings. */
  plusNorm: number;
  fluxNorm: number;
  /** The packed history, for tests and the dev page. */
  tex: GwTexture;
  scales: WaveScales;
}

interface Shared {
  frame: WaveFrame;
  texture: DataTexture;
  lastHistory: unknown;
  lastKey: { snapshot: unknown; time: number; view: unknown; camera: unknown };
  normal: [number, number, number];
  /** Rev 4: the radiating pair's indices and centre of mass (sim units), kept to allocate nothing. */
  pair: [number, number];
  centre: [number, number, number];
  /** What the scales were last worked out for (Rev 2): a new history starts them again. */
  scalesFor: { epoch: unknown; count: number; time: number };
}

/** The automatic exaggeration never magnifies more than it would a wave this fraction of the history's strongest. */
export const PEAK_FLOOR = 0.05;

const byGfx = new WeakMap<object, Shared>();

function createShared(gfx: Gfx): Shared {
  const tex = createGwTexture();
  return {
    frame: {
      active: false,
      src: new Float32Array(3),
      e1: new Float32Array([1, 0, 0]),
      e2: new Float32Array([0, 1, 0]),
      e3: new Float32Array([0, 0, 1]),
      spacing: 1,
      rStart: 0,
      rFull: 0,
      rOuter: 0,
      maxShift: 0,
      gain: 0,
      history: { u_gwHistory: null, u_gwCount: 0, u_gwNow: 0, u_gwPerUnit: 0 },
      plusNorm: 1,
      fluxNorm: 1,
      tex,
      scales: createScales(),
    },
    texture: gfx.dataTexture({ width: tex.cols, height: tex.rows, format: 'rgba32f', data: tex.data, filter: 'nearest' }),
    lastHistory: null,
    lastKey: { snapshot: null, time: NaN, view: null, camera: null },
    normal: [0, 0, 1],
    pair: [0, 1],
    centre: [0, 0, 0],
    scalesFor: { epoch: null, count: 0, time: -Infinity },
  };
}

/** The shared state of one graphics kit, made on first use. */
export function sharedOf(gfx: Gfx): Shared {
  let s = byGfx.get(gfx);
  if (!s) {
    s = createShared(gfx);
    byGfx.set(gfx, s);
  }
  return s;
}

/** Forget the shared state of a kit (when its last layer is disposed). */
export function releaseShared(gfx: Gfx): void {
  const s = byGfx.get(gfx);
  if (!s) return;
  s.texture.dispose();
  byGfx.delete(gfx);
}

/**
 * Rev 4: the pair of massive bodies that radiates most, written into `out` as two snapshot
 * indices; false when there are fewer than two massive bodies. Each pair is rated by the
 * quadrupole formula's scaling for a circular pair, mu^2 r^4 omega^6 (Peters and Mathews 1963,
 * Phys. Rev. 131, 435: power (32/5) mu^2 M^3 / r^5 with omega^2 = M / r^3), with omega the larger
 * of Kepler's sqrt(M / r^3) and the rate the line between the two turns at: the same rating as
 * the wave system's `measure` (plan T25, src/sim/systems/gw/engine.ts), which picks the wave's
 * frequency (`waveOmega`) and is not exported, so the grid is drawn about the pair whose
 * wavelength sets its spacing. A probe counts for nothing, as in the worker. Allocates nothing.
 */
export function radiatingPair(state: Float64Array, n: number, out: [number, number], kinds?: readonly { readonly kind: string }[]): boolean {
  let best = 0;
  let found = false;
  for (let i = 0; i < n; i++) {
    const a = i * BODY_STRIDE;
    const mi = kinds?.[i]?.kind === 'probe' ? 0 : state[a + OFF_MASS]!;
    if (!(mi > 0)) continue;
    for (let j = i + 1; j < n; j++) {
      const b = j * BODY_STRIDE;
      const mj = kinds?.[j]?.kind === 'probe' ? 0 : state[b + OFF_MASS]!;
      if (!(mj > 0)) continue;
      const x = state[a + OFF_POS]! - state[b + OFF_POS]!;
      const y = state[a + OFF_POS + 1]! - state[b + OFF_POS + 1]!;
      const z = state[a + OFF_POS + 2]! - state[b + OFF_POS + 2]!;
      const r2 = x * x + y * y + z * z;
      if (!(r2 > 0)) continue;
      const u = state[a + OFF_VEL]! - state[b + OFF_VEL]!;
      const v = state[a + OFF_VEL + 1]! - state[b + OFF_VEL + 1]!;
      const w = state[a + OFF_VEL + 2]! - state[b + OFF_VEL + 2]!;
      const lx = y * w - z * v;
      const ly = z * u - x * w;
      const lz = x * v - y * u;
      const kepler2 = (mi + mj) / (r2 * Math.sqrt(r2));
      const turn2 = (lx * lx + ly * ly + lz * lz) / (r2 * r2);
      const omega2 = kepler2 > turn2 ? kepler2 : turn2;
      const mu = (mi * mj) / (mi + mj);
      const rating = mu * mu * r2 * r2 * omega2 * omega2 * omega2;
      if (!Number.isFinite(rating) || !(rating > best)) continue;
      best = rating;
      out[0] = i;
      out[1] = j;
      found = true;
    }
  }
  return found;
}

/**
 * Rev 4: the normal of the plane of the pair `i`, `j`: the direction of their relative angular
 * momentum, r x v. Keeps `prev` for a pair falling straight in or out. With two massive bodies it
 * is `orbitNormal`'s direction; with three or more it follows the radiating pair, not the sum of
 * every orbit, which a wide third body can dominate.
 */
export function pairNormal(state: Float64Array, i: number, j: number, prev: [number, number, number]): [number, number, number] {
  const a = i * BODY_STRIDE;
  const b = j * BODY_STRIDE;
  const x = state[a + OFF_POS]! - state[b + OFF_POS]!;
  const y = state[a + OFF_POS + 1]! - state[b + OFF_POS + 1]!;
  const z = state[a + OFF_POS + 2]! - state[b + OFF_POS + 2]!;
  const u = state[a + OFF_VEL]! - state[b + OFF_VEL]!;
  const v = state[a + OFF_VEL + 1]! - state[b + OFF_VEL + 1]!;
  const w = state[a + OFF_VEL + 2]! - state[b + OFF_VEL + 2]!;
  const lx = y * w - z * v;
  const ly = z * u - x * w;
  const lz = x * v - y * u;
  const l = Math.hypot(lx, ly, lz);
  if (!(l > 1e-6 * Math.hypot(x, y, z) * Math.hypot(u, v, w)) || !Number.isFinite(l)) return prev;
  prev[0] = lx / l;
  prev[1] = ly / l;
  prev[2] = lz / l;
  return prev;
}

/**
 * Rev 4: the centre of mass of the pair `i`, `j` (Float64, scene coordinates) into `out`. Probes
 * are never chosen by `radiatingPair`, so the masses here are the bodies' own.
 */
export function pairCentre(state: Float64Array, i: number, j: number, out: [number, number, number]): [number, number, number] {
  const a = i * BODY_STRIDE;
  const b = j * BODY_STRIDE;
  const mi = state[a + OFF_MASS]!;
  const mj = state[b + OFF_MASS]!;
  const m = mi + mj;
  for (let c = 0; c < 3; c++) {
    const p = state[a + OFF_POS + c]!;
    const q = state[b + OFF_POS + c]!;
    out[c] = m > 0 ? (mi * p + mj * q) / m : 0.5 * (p + q);
  }
  return out;
}

/**
 * The direction of the total orbital angular momentum of the massive bodies about their
 * barycentre: the normal of "the orbit's plane". Keeps `prev` when there is none (one body).
 * Rev 2: with `kinds`, a probe counts for nothing, as in the worker's force loops (its mass is
 * cosmetic: `activeMass` in src/physics/nbody/weights.ts), so a ship launched near the pair does
 * not tip the plane the waves are drawn in.
 */
export function orbitNormal(state: Float64Array, n: number, prev: [number, number, number], kinds?: readonly { readonly kind: string }[]): [number, number, number] {
  const massOf = (i: number): number => (kinds?.[i]?.kind === 'probe' ? 0 : state[i * BODY_STRIDE + OFF_MASS]!);
  let m = 0;
  let x = 0;
  let y = 0;
  let z = 0;
  let vx = 0;
  let vy = 0;
  let vz = 0;
  for (let i = 0; i < n; i++) {
    const k = i * BODY_STRIDE;
    const mi = massOf(i);
    if (!(mi > 0)) continue;
    m += mi;
    x += mi * state[k + OFF_POS]!;
    y += mi * state[k + OFF_POS + 1]!;
    z += mi * state[k + OFF_POS + 2]!;
    vx += mi * state[k + OFF_VEL]!;
    vy += mi * state[k + OFF_VEL + 1]!;
    vz += mi * state[k + OFF_VEL + 2]!;
  }
  if (!(m > 0)) return prev;
  x /= m;
  y /= m;
  z /= m;
  vx /= m;
  vy /= m;
  vz /= m;
  let lx = 0;
  let ly = 0;
  let lz = 0;
  let scale = 0;
  for (let i = 0; i < n; i++) {
    const k = i * BODY_STRIDE;
    const mi = massOf(i);
    if (!(mi > 0)) continue;
    const rx = state[k + OFF_POS]! - x;
    const ry = state[k + OFF_POS + 1]! - y;
    const rz = state[k + OFF_POS + 2]! - z;
    const ux = state[k + OFF_VEL]! - vx;
    const uy = state[k + OFF_VEL + 1]! - vy;
    const uz = state[k + OFF_VEL + 2]! - vz;
    lx += mi * (ry * uz - rz * uy);
    ly += mi * (rz * ux - rx * uz);
    lz += mi * (rx * uy - ry * ux);
    scale += mi * Math.hypot(rx, ry, rz) * Math.hypot(ux, uy, uz);
  }
  const l = Math.hypot(lx, ly, lz);
  // Bodies moving almost straight out or in (a fall) have no plane worth following.
  if (!(l > 1e-6 * scale) || !Number.isFinite(l)) return prev;
  prev[0] = lx / l;
  prev[1] = ly / l;
  prev[2] = lz / l;
  return prev;
}

/** True when the visitor asked for reduced motion (the app's switch or the system's). */
function reducedMotion(): boolean {
  if (typeof document !== 'undefined' && document.documentElement?.dataset?.reducedMotion === 'true') return true;
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function set3(out: Float32Array, x: number, y: number, z: number): void {
  out[0] = x;
  out[1] = y;
  out[2] = z;
}

/**
 * Work out this frame's wave frame, once: a second call with the same snapshot, time, view and
 * camera (another of the three layers, or a redraw) returns what the first made.
 */
export function updateWaveFrame(gfx: Gfx, ctx: FrameContext): WaveFrame {
  const s = sharedOf(gfx);
  const fr = s.frame;
  const key = s.lastKey;
  if (key.snapshot === ctx.snapshot && key.time === ctx.time && key.view === ctx.view && key.camera === ctx.camera) return fr;
  key.snapshot = ctx.snapshot;
  key.time = ctx.time;
  key.view = ctx.view;
  key.camera = ctx.camera;

  const waves = ctx.view.waves;
  waveDisplay.grid = waves.grid;
  waveDisplay.slice = waves.slice;
  fr.active = false;
  waveDisplay.active = false;
  const h = ctx.gw;
  if ((!waves.grid && !waves.slice) || !h || !(h.count >= 2) || !(h.dt > 0)) return fr;

  if (h !== s.lastHistory) {
    s.lastHistory = h;
    packHistory(fr.tex, h);
    // Rev 3: the packing buffer is kept between histories and only grows, so after a long
    // history it is longer than a shorter one needs; the kit wants exactly cols x rows texels
    // (it threw "need 8192 numbers, got 32768" and the three wave layers were switched off when
    // the next scene opened). `packedTexels` is a view of exactly that length.
    s.texture.update(packedTexels(fr.tex), fr.tex.cols, fr.tex.rows);
  }
  // Rev 2: a history that starts again (a new scene, a reset, an undo: a new epoch, fewer samples
  // or time gone back) starts the scales again too, so nothing glides from the old scene's factor
  // and spacing (GW150914 opened after TON 618 once printed squares of 480 au).
  const epoch = (h as { epoch?: unknown }).epoch;
  const was = s.scalesFor;
  if (epoch !== was.epoch || h.count < was.count || ctx.time < was.time) fr.scales = createScales();
  was.epoch = epoch;
  was.count = h.count;
  was.time = ctx.time;
  const scales = fr.scales;
  // When nothing orbits any more (after a merger's ringdown has died away) the waves already
  // sent are still on their way out: keep the last wavelength and go on drawing them.
  const given = waveOmegaOf(h);
  const omega = given > 0 ? given : scales.chosenWavelength > 0 ? (2 * Math.PI) / scales.chosenWavelength : 0;
  if (!(omega > 0)) return fr;
  const wavelength = (2 * Math.PI) / omega;
  // The spacing in force decides the radii; the peak is read over what those radii show.
  const before = radiiOf(scales.spacing > 0 ? scales.spacing : wavelength / 4);
  // Floored at a twentieth of the strongest wave in the history: once a merger's wave has left
  // the grid the factor would otherwise climb without end, magnifying the ringdown's faint tail.
  // Rev 2: before the first light has reached the radius where the displays are whole, nothing
  // is drawn there yet to measure; the strongest wave of the history stands in, so the first
  // factor is already the right size instead of one twenty times too large.
  const reached = ctx.time - h.t0 >= before.full;
  const qPeak = reached ? Math.max(peakQdd(h, ctx.time, before.full, before.outer), PEAK_FLOOR * fr.tex.scale) : fr.tex.scale;
  stepScales(scales, wavelength, qPeak, waves.exaggeration, Math.max(0, Math.min(ctx.dt, 1)), reducedMotion());
  // No factor yet (an empty history): nothing is drawn or printed, rather than "0 times larger".
  if (!(scales.exaggeration > 0) || !(scales.spacing > 0)) return fr;
  const radii = radiiOf(scales.spacing);

  const unit = ctx.frame.unit > 0 ? ctx.frame.unit : 1;
  const c = ctx.camera.pos;
  const state = ctx.snapshot.state;
  const bodies = Math.min(ctx.snapshot.n, Math.floor(state.length / BODY_STRIDE));
  // Rev 4: centred on and turned with the pair that radiates most (whose wavelength already sets
  // the spacing, `waveOmega`), not the barycentre and total angular momentum of every massive
  // body: in the three-hole scene those put the lattice off the pair and could tip it to a wide
  // third body's orbit. With two massive bodies the two are the same. No pair: as before.
  let o: readonly number[] = h.origin;
  let nrm: [number, number, number];
  if (radiatingPair(state, bodies, s.pair, ctx.snapshot.meta)) {
    o = pairCentre(state, s.pair[0], s.pair[1], s.centre);
    nrm = pairNormal(state, s.pair[0], s.pair[1], s.normal);
  } else {
    nrm = orbitNormal(state, bodies, s.normal, ctx.snapshot.meta);
  }
  // Source minus camera, Float64, then scaled: the frame's origin cancels.
  set3(fr.src, (o[0]! - c[0]) / unit, (o[1]! - c[1]) / unit, (o[2]! - c[2]) / unit);
  // Axes in the orbit's plane: the x axis made perpendicular to the normal (as basisFromAxis does).
  const ref = Math.abs(nrm[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0];
  const d = ref[0]! * nrm[0] + ref[1]! * nrm[1] + ref[2]! * nrm[2];
  let ax = ref[0]! - d * nrm[0];
  let ay = ref[1]! - d * nrm[1];
  let az = ref[2]! - d * nrm[2];
  const al = Math.hypot(ax, ay, az) || 1;
  ax /= al;
  ay /= al;
  az /= al;
  set3(fr.e1, ax, ay, az);
  set3(fr.e2, nrm[1] * az - nrm[2] * ay, nrm[2] * ax - nrm[0] * az, nrm[0] * ay - nrm[1] * ax);
  set3(fr.e3, nrm[0], nrm[1], nrm[2]);

  fr.spacing = scales.spacing / unit;
  fr.rStart = radii.start / unit;
  fr.rFull = radii.full / unit;
  fr.rOuter = radii.outer / unit;
  fr.maxShift = MAX_SHIFT_CELLS * fr.spacing;
  fr.gain = (scales.exaggeration * fr.tex.scale) / unit;
  fr.history.u_gwHistory = s.texture.texture;
  fr.history.u_gwCount = fr.tex.count;
  fr.history.u_gwNow = (ctx.time - h.t0) / h.dt;
  fr.history.u_gwPerUnit = unit / h.dt;
  // A circular binary's r h+ in its own plane peaks at 1 / sqrt(2) of the largest normalised
  // |Qdd|; on its axis at twice that. So the orbit plane's pattern fills the colour range.
  fr.plusNorm = Math.SQRT2;
  // The flux per sample squared: 4 TT : TT of a change of one sample, at most 4 (|Qdd| omega dt)^2.
  const step = Math.min(1, omega * h.dt);
  fr.fluxNorm = step > 0 ? 1 / (4 * step * step) : 0;
  fr.active = true;

  waveDisplay.active = true;
  waveDisplay.exaggeration = scales.exaggeration;
  waveDisplay.manual = scales.manual;
  waveDisplay.spacing = scales.spacing;
  waveDisplay.wavelength = radii.wavelength;
  waveDisplay.outerRadius = radii.outer;
  return fr;
}
