// Orbit paths: the conic through a body's position and velocity, and the choice of the body it
// is drawn about.
import { describe, expect, it } from 'vitest';
import { createRng, cross, dot, norm, scale, sub, type Vec3 } from '../../../src/contracts/math';
import { AU_M, GM_EARTH_M3_S2, GM_SUN_M3_S2, SIM_LENGTH_M } from '../../../src/contracts/units';
import { elementsFromClassical, stateFromElements } from '../../../src/physics/orbits/kepler';
import { CONIC_MAX_POINTS, EDGE_ON_FLOOR, OPEN_REACH, PATH_FIT, PATH_HUGE, PATH_INNER_NARROW, WINDOW_MAX_PAIRS, conicPath, edgeOnFade, pathFade, pathWindow, primaryOf, segmentInWindow, type ConicPath } from '../../../src/render/overlays/orbitPath';
import { makeSnapshot } from '../bodies/helpers';

const info = (): ConicPath => ({ count: 0, closed: false, bodyAt: 0, e: 0, periapsis: 0 });
const buffer = (): Float64Array => new Float64Array(CONIC_MAX_POINTS * 3);
const point = (out: Float64Array, i: number): Vec3 => [out[i * 3]!, out[i * 3 + 1]!, out[i * 3 + 2]!];

/**
 * How far point `q` is from the conic through (pos, vel) about a mass mu at the origin, as a
 * fraction of the orbit's size. Every point of a Kepler orbit satisfies |q| + e . q = p, with
 * e the eccentricity vector (v x h) / mu - r / |r| and p = h^2 / mu (the orbit equation
 * r = p / (1 + e cos(nu)) written without angles), and lies in the plane perpendicular to h.
 */
function offConic(q: Vec3, pos: Vec3, vel: Vec3, mu: number): number {
  const h = cross(pos, vel);
  const e = sub(scale(cross(vel, h), 1 / mu), scale(pos, 1 / norm(pos)));
  const p = dot(h, h) / mu;
  return Math.max(Math.abs(norm(q) + dot(e, q) - p) / p, Math.abs(dot(q, h)) / (norm(h) * norm(q)));
}

describe('the osculating conic', () => {
  it('passes through the body and lies on the Kepler orbit, for any bound or unbound state', () => {
    const rng = createRng(11);
    const out = buffer();
    const path = info();
    let closed = 0;
    let open = 0;
    for (let trial = 0; trial < 200; trial++) {
      const pos: Vec3 = [rng.next() * 2 - 1, rng.next() * 2 - 1, rng.next() * 2 - 1];
      const speed = 0.2 + 1.6 * rng.next();
      const dir: Vec3 = [rng.next() * 2 - 1, rng.next() * 2 - 1, rng.next() * 2 - 1];
      const vel = scale(dir, (speed * Math.sqrt(1 / norm(pos))) / norm(dir));
      conicPath(pos, vel, 1, out, path);
      expect(path.count).toBeGreaterThanOrEqual(2);
      expect(path.count).toBeLessThanOrEqual(CONIC_MAX_POINTS);
      if (path.closed) closed++;
      else open++;
      // The body is one of the points.
      const body = point(out, path.bodyAt);
      expect(norm(sub(body, pos)) / norm(pos)).toBeLessThan(1e-9);
      for (let i = 0; i < path.count; i++) {
        const q = point(out, i);
        expect(Number.isFinite(q[0] + q[1] + q[2])).toBe(true);
        expect(offConic(q, pos, vel, 1)).toBeLessThan(1e-8);
      }
      if (path.closed) expect(norm(sub(point(out, path.count - 1), point(out, 0)))).toBeLessThan(1e-9 * norm(pos));
    }
    // Speeds run from 0.2 to 1.8 of the circular speed, and escape is at 1.41: both kinds occur often.
    expect(closed).toBeGreaterThan(100);
    expect(open).toBeGreaterThan(25);
  });

  it('draws the Earth\'s orbit as an ellipse from perihelion to aphelion', () => {
    // a = 1.00000261 au, e = 0.01671123 (Standish and Williams, JPL "Approximate Positions of
    // the Planets", Table 1, the J2000 elements of the Earth-Moon barycentre).
    const au = AU_M / SIM_LENGTH_M;
    const a = 1.00000261 * au;
    const e = 0.01671123;
    const mu = 1 + GM_EARTH_M3_S2 / GM_SUN_M3_S2;
    const state = stateFromElements(elementsFromClassical(a, e, 0.1, 0.7, 1.9, 2.4), mu);
    const out = buffer();
    const path = conicPath(state.pos, state.vel, mu, out, info());
    expect(path.closed).toBe(true);
    expect(path.e).toBeCloseTo(e, 10);
    expect(path.periapsis / au).toBeCloseTo(1.00000261 * (1 - e), 9);
    let near = Infinity;
    let far = 0;
    for (let i = 0; i < path.count; i++) {
      const r = norm(point(out, i));
      near = Math.min(near, r);
      far = Math.max(far, r);
    }
    // 96 pieces: the nearest and farthest vertices are within a part in a thousand of the apsides.
    expect(near / (a * (1 - e))).toBeCloseTo(1, 4);
    expect(far / (a * (1 + e))).toBeCloseTo(1, 4);
    expect(path.bodyAt).toBe(0);
  });

  it('uses more pieces for a more eccentric ellipse, so its ends stay round', () => {
    const out = buffer();
    const round = conicPath([1, 0, 0], [0, 1, 0], 1, out, info()).count;
    // Speed 0.2 of circular at apoapsis: e = 0.96.
    const sharp = conicPath([1, 0, 0], [0, 0.2, 0], 1, out, info());
    expect(sharp.e).toBeCloseTo(0.96, 12);
    expect(round).toBe(97);
    expect(sharp.count).toBeGreaterThan(300);
    expect(sharp.count).toBeLessThanOrEqual(CONIC_MAX_POINTS);
  });

  it('draws an open orbit in and out as far as its reach, with a point on the body', () => {
    const out = buffer();
    // 1.5 times the circular speed, moving outwards at 45 degrees: a hyperbola.
    const pos: Vec3 = [1, 0, 0];
    const vel: Vec3 = [1.5 * Math.SQRT1_2, 1.5 * Math.SQRT1_2, 0];
    const path = conicPath(pos, vel, 1, out, info());
    expect(path.closed).toBe(false);
    expect(path.e).toBeGreaterThan(1);
    expect(norm(sub(point(out, path.bodyAt), pos))).toBeLessThan(1e-9);
    const reach = OPEN_REACH * Math.max(1, 4 * path.periapsis);
    expect(norm(point(out, 0)) / reach).toBeCloseTo(1, 9);
    expect(norm(point(out, path.count - 1)) / reach).toBeCloseTo(1, 9);
    // It comes in, passes periapsis, goes out: the distance has one minimum, at the periapsis.
    let least = Infinity;
    for (let i = 0; i < path.count; i++) least = Math.min(least, norm(point(out, i)));
    expect(least / path.periapsis).toBeGreaterThan(1 - 1e-9);
    expect(least / path.periapsis).toBeLessThan(1.01);
  });

  it('draws a straight line to the primary for a body falling straight in, and nothing without a primary', () => {
    const out = buffer();
    const fall = conicPath([3, 4, 0], [-0.3, -0.4, 0], 1, out, info());
    expect(fall.count).toBe(2);
    expect(point(out, 0)).toEqual([3, 4, 0]);
    expect(point(out, 1)).toEqual([0, 0, 0]);
    expect(conicPath([3, 4, 0], [0, 1, 0], 0, out, info()).count).toBe(0);
    expect(conicPath([0, 0, 0], [0, 1, 0], 1, out, info()).count).toBe(0);
    expect(conicPath([1, 0, 0], [NaN, 0, 0], 1, out, info()).count).toBe(0);
  });
});

describe('the primary', () => {
  it('is the Earth for the Moon and the Sun for the Earth', () => {
    // Distances in au and masses in solar masses: Earth 3.003e-6, Moon 1/81.3 of that at
    // 384,400 km (0.00257 au). The Sun pulls on the Moon about twice as hard as the Earth does,
    // but its tide across the Earth-Moon distance is 170 times weaker, and that decides.
    const snapshot = makeSnapshot([
      { id: 'sun', kind: 'star', pos: [0, 0, 0], mass: 1 },
      { id: 'earth', kind: 'planet', pos: [1, 0, 0], mass: 3.003e-6 },
      { id: 'moon', kind: 'planet', pos: [1.00257, 0, 0], mass: 3.003e-6 / 81.3 },
      { id: 'probe', kind: 'probe', pos: [1, 0.0001, 0], mass: 0 },
      { id: 'gas', kind: 'star', pos: [1.0026, 0, 0], mass: 5, ghost: true },
    ]);
    const name = (i: number): string => (primaryOf(snapshot, i) < 0 ? 'none' : snapshot.meta[primaryOf(snapshot, i)]!.id);
    expect(name(0)).toBe('none');
    expect(name(1)).toBe('sun');
    expect(name(2)).toBe('earth');
    expect(name(3)).toBe('earth');
    const pull = (m: number, d: number): number => m / (d * d);
    expect(pull(1, 1.00257) / pull(3.003e-6, 0.00257)).toBeGreaterThan(2);
    const tide = (m: number, d: number): number => m / (d * d * d);
    expect(tide(3.003e-6, 0.00257) / tide(1, 1.00257)).toBeGreaterThan(150);
  });

  it('lets two equal bodies orbit each other', () => {
    const pair = makeSnapshot([
      { id: 'a', kind: 'blackhole', pos: [-5, 0, 0], mass: 30 },
      { id: 'b', kind: 'blackhole', pos: [5, 0, 0], mass: 30 },
    ]);
    expect(primaryOf(pair, 0)).toBe(1);
    expect(primaryOf(pair, 1)).toBe(0);
  });
});

describe('how much of a long path is drawn (Rev 4, visitor QA 2026-12-05)', () => {
  it('draws a path that fits in a few views whole', () => {
    const w = pathWindow(PATH_FIT * 100, 100);
    expect(w.inner).toBe(Infinity);
    expect(pathFade(1e30, w)).toBe(1);
  });

  it('shrinks to a short stub round the body for a path far larger than the view, smoothly', () => {
    // Cygnus X-1: the hole's orbit about its companion (about 1.6e7 sim lengths) from a camera
    // 2,544 away, as the scenario opens.
    const w = pathWindow(3.2e7, 2544);
    expect(w.inner).toBeCloseTo(PATH_INNER_NARROW * 2544, 6);
    expect(pathFade(0.5 * w.inner, w)).toBe(1);
    expect(pathFade(w.outer, w)).toBe(0);
    expect(pathFade(0.5 * (w.inner + w.outer), w)).toBeCloseTo(0.5, 9);
    // The reach never grows as the path grows against the view.
    let last = Infinity;
    for (let ratio = PATH_FIT * 1.0001; ratio < 2 * PATH_HUGE; ratio *= 1.1) {
      const inner = pathWindow(ratio * 10, 10).inner;
      expect(inner).toBeLessThanOrEqual(last);
      last = inner;
    }
    // Just past the fit the whole path is still inside the window: no jump at the edge.
    const edge = pathWindow(PATH_FIT * 10 * 1.0001, 10);
    expect(edge.inner).toBeGreaterThanOrEqual(PATH_FIT * 10 * 0.999);
  });

  it('cuts a piece that runs from the body to a vertex far away where it leaves the window, fading by true distance', () => {
    // The vertices of a huge orbit lie far apart: the piece from the body to the next vertex
    // crosses the whole window, so a fade per vertex would leave it bright across the picture.
    const w = { inner: 100, outer: 300 };
    const out = new Float64Array(2 * WINDOW_MAX_PAIRS);
    const n = segmentInWindow([0, 0, 0], [2e5, 0, 0], w, out);
    expect(n).toBeGreaterThan(2);
    expect(out[0]).toBe(0);
    expect(out[1]).toBe(1);
    expect(out[2 * (n - 1)]! * 2e5).toBeCloseTo(300, 6);
    expect(out[2 * (n - 1) + 1]).toBeCloseTo(0, 9);
    for (let k = 1; k < n; k++) {
      expect(out[2 * k]!).toBeGreaterThan(out[2 * (k - 1)]!);
      expect(out[2 * k + 1]!).toBeLessThanOrEqual(out[2 * (k - 1) + 1]! + 1e-12);
    }
    // A piece passing by on the far side, never within the outer edge, gives nothing.
    expect(segmentInWindow([-1e4, 500, 0], [1e4, 500, 0], w, out)).toBe(0);
    // One passing through: in, brightest at its closest, out.
    const m = segmentInWindow([-1e3, 50, 0], [1e3, 50, 0], w, out);
    let best = 0;
    for (let k = 0; k < m; k++) best = Math.max(best, out[2 * k + 1]!);
    expect(best).toBe(1);
    expect(out[1]).toBeCloseTo(0, 9);
    expect(out[2 * (m - 1) + 1]).toBeCloseTo(0, 9);
  });

  it('dims an orbit seen edge-on but keeps it', () => {
    expect(edgeOnFade(0)).toBeCloseTo(EDGE_ON_FLOOR, 12);
    expect(edgeOnFade(1)).toBe(1);
    expect(edgeOnFade(-0.5)).toBe(1);
    expect(edgeOnFade(0.08)).toBeGreaterThan(EDGE_ON_FLOOR);
    expect(edgeOnFade(0.08)).toBeLessThan(1);
  });
});
