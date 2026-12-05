// Checks of what the embedding diagram draws (plan T36): the mesh's layout, the rings, the plane,
// the rim, the added depths of several holes, and markers that sit on the drawn surface.
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../../src/contracts/math';
import { BODY_STRIDE, OFF_CHI, OFF_MASS, OFF_POS, OFF_VEL, type BodyMeta, type SimSnapshot } from '../../../src/contracts/sim';
import { flammZ, zetaAt } from '../../../src/physics/embed/embedding';
import { iscoRadius, photonOrbitRadius } from '../../../src/physics/kerr/radii';
import { EMBED_MAX_DEPTH_PER_RIM, EMBED_RIM_MIN_M, EMBED_RIM_PER_DISTANCE, appliedExaggeration, embedFrame, ringsFor, surfaceDepth } from '../../../src/render/embed/frame';
import { embedLabelLines } from '../../../src/render/embed/label';
import { EMBED_BAND_VERTICES, EMBED_BANDS, EMBED_SAMPLES_PER_RING, bandsFor, funnelMesh, ringMesh } from '../../../src/render/embed/mesh';
import { setEmbed, embedSettings } from '../../../src/render/embed/settings';

interface B {
  readonly id: string;
  readonly kind: BodyMeta['kind'];
  readonly mass: number;
  readonly pos: Vec3;
  readonly vel?: Vec3;
  readonly chi?: Vec3;
}

function snapshot(bodies: readonly B[]): SimSnapshot {
  const state = new Float64Array(bodies.length * BODY_STRIDE);
  bodies.forEach((b, i) => {
    const k = i * BODY_STRIDE;
    state.set(b.pos, k + OFF_POS);
    state.set(b.vel ?? [0, 0, 0], k + OFF_VEL);
    state[k + OFF_MASS] = b.mass;
    state.set(b.chi ?? [0, 0, 0], k + OFF_CHI);
  });
  const meta = bodies.map((b) => ({ id: b.id, kind: b.kind, name: b.id, color: null, disk: null, temperature: null, polytrope: null, type: null, piloted: false, ghost: false }) as unknown as BodyMeta);
  return { t: 0, rev: 1, n: bodies.length, state, meta, events: [], warpAchieved: 0, limiter: 'none', diag: { energy: 0, momentum: [0, 0, 0], angMom: [0, 0, 0], steps: 0, dt: 0 }, extras: {} };
}

describe('the funnel mesh', () => {
  it('is ordered in bands of equal size from the horizon outwards', () => {
    const m = funnelMesh();
    expect(m.vertices).toBe(EMBED_BANDS * EMBED_BAND_VERTICES);
    // Every vertex of band b lies between its ring and the next.
    for (const b of [0, 7, EMBED_BANDS - 1]) {
      for (let v = b * EMBED_BAND_VERTICES; v < (b + 1) * EMBED_BAND_VERTICES; v++) {
        const j = m.first[2 * v]!;
        expect(j).toBeGreaterThanOrEqual(b * EMBED_SAMPLES_PER_RING);
        expect(j).toBeLessThanOrEqual((b + 1) * EMBED_SAMPLES_PER_RING);
      }
    }
    expect(ringMesh().vertices % 2).toBe(0);
  });

  it('draws every ring inside the rim', () => {
    // A rim at 60 M: rings at 2M 2^(b/4) up to 60 M need b <= 4 log2(30) = 19.6.
    expect(bandsFor(60)).toBe(21);
    expect(bandsFor(1)).toBe(1);
    expect(bandsFor(1e30)).toBe(EMBED_BANDS);
  });
});

describe('the special rings', () => {
  it('are T02\'s radii made circumferential, the horizon at 2M', () => {
    const r0 = ringsFor(0);
    // Without spin R = r: photon orbit 3M, innermost stable orbit 6M (Bardeen, Press and Teukolsky 1972).
    expect(r0.radii[0]).toBe(2);
    expect(r0.radii[1]).toBeCloseTo(3, 12);
    expect(r0.radii[3]).toBeCloseTo(6, 12);
    expect(r0.retrograde).toBe(false);
    const r9 = ringsFor(0.9);
    const hole = { mass: 1, a: 0.9 };
    const R = (r: number): number => Math.sqrt(r * r + 0.81 + (2 * 0.81) / r);
    expect(r9.radii[1]).toBeCloseTo(R(photonOrbitRadius(hole, 1)), 12);
    expect(r9.radii[4]).toBeCloseTo(R(iscoRadius(hole, -1)), 12);
    expect(r9.retrograde).toBe(true);
  });
});

describe('the frame', () => {
  it('hangs a lone hole\'s funnel from its equator, with the rim tied to the camera', () => {
    const fr = embedFrame(snapshot([{ id: 'h', kind: 'blackhole', mass: 10, pos: [5, 5, 5], chi: [0, 0.6, 0] }]), [5, 5, 405], 1, [0, 0, 1]);
    expect(fr.normal[1]).toBeCloseTo(1, 12);
    expect(fr.holes[0]!.rim).toBeCloseTo(EMBED_RIM_PER_DISTANCE * 400, 9);
    const close = embedFrame(snapshot([{ id: 'h', kind: 'blackhole', mass: 10, pos: [0, 0, 0] }]), [0, 0, 20], 1, [0, 0, 1]);
    expect(close.holes[0]!.rim).toBe(EMBED_RIM_MIN_M * 10);
  });

  it('puts a planet\'s marker on the surface, on Flamm\'s paraboloid for a hole without spin', () => {
    const M = 2;
    const fr = embedFrame(
      snapshot([
        { id: 'h', kind: 'blackhole', mass: M, pos: [0, 0, 0] },
        { id: 'p', kind: 'planet', mass: 1e-6, pos: [30, 0, 0], vel: [0, 0.25, 0] },
      ]),
      [0, -1e5, 6e4],
      1,
      [0, 0, 1],
    );
    const rim = fr.holes[0]!.rim;
    const mk = fr.markers[0]!;
    expect(mk.index).toBe(1);
    // Depth below the rim: Z(rim) - Z(30) with Z = sqrt(8 M (R - 2M)) (Sadegh et al. 2023, eq 11).
    const want = flammZ(rim, M) - flammZ(30, M);
    expect(Math.abs(-mk.marker[2] - want) / want).toBeLessThan(1e-3);
    expect(mk.marker[0]).toBeCloseTo(30, 12);
    // The marker is on the same surface the shader draws.
    expect(-mk.marker[2]).toBeCloseTo(surfaceDepth(fr.holes, fr.normal, 30, 0, 0), 12);
    // Ten times deeper, ten times the depth.
    const deep = embedFrame(snapshot([{ id: 'h', kind: 'blackhole', mass: M, pos: [0, 0, 0] }, { id: 'p', kind: 'planet', mass: 1e-6, pos: [30, 0, 0], vel: [0, 0.25, 0] }]), [0, -1e5, 6e4], 10, [0, 0, 1]);
    expect(deep.markers[0]!.marker[2]).toBeCloseTo(10 * mk.marker[2], 9);
  });

  it('adds the depths of two holes and leaves bodies beyond every rim unmarked', () => {
    const holes = [
      { id: 'a', kind: 'blackhole' as const, mass: 36, pos: [-200, 0, 0] as Vec3, vel: [0, -0.1, 0] as Vec3 },
      { id: 'b', kind: 'blackhole' as const, mass: 29, pos: [250, 0, 0] as Vec3, vel: [0, 0.12, 0] as Vec3 },
    ];
    const fr = embedFrame(snapshot([...holes, { id: 's', kind: 'star', mass: 1, pos: [0, 30, 0] }, { id: 'far', kind: 'planet', mass: 1e-6, pos: [1e9, 0, 0] }]), [0, 0, 3000], 1, [0, 0, 1]);
    expect(fr.holes.length).toBe(2);
    expect(fr.normal[2]).toBeCloseTo(1, 9);
    const [a, b] = fr.holes;
    const one = (h: typeof a, x: number, y: number): number => h!.mass * (zetaAt(h!.table, h!.rim / h!.mass) - zetaAt(h!.table, Math.hypot(x - h!.centre[0], y - h!.centre[1]) / h!.mass));
    expect(surfaceDepth(fr.holes, fr.normal, 0, 30, 0)).toBeCloseTo(one(a, 0, 30) + one(b, 0, 30), 9);
    expect(fr.markers.map((m) => m.index)).toEqual([2]);
  });

  it('never makes a NaN from an empty or broken scene', () => {
    expect(embedFrame(snapshot([]), [0, 0, 1], 1, [0, 0, 1]).holes.length).toBe(0);
    const fr = embedFrame(snapshot([{ id: 'h', kind: 'blackhole', mass: 1, pos: [0, 0, 0] }, { id: 'p', kind: 'planet', mass: 0, pos: [Number.NaN, 0, 0] }]), [0, 0, 1], Number.NaN, [0, 0, 0]);
    expect(fr.markers.length).toBe(0);
    expect(fr.exaggeration).toBe(1);
    expect(Number.isFinite(fr.normal[0] + fr.normal[1] + fr.normal[2])).toBe(true);
  });
});

describe('the words and the switch', () => {
  it('says it is a diagram, the depth scale, and when depths are added', () => {
    expect(embedLabelLines(1, 0)).toEqual([]);
    const one = embedLabelLines(1, 1);
    expect(one[0]).toMatch(/diagram, not what a camera sees/);
    expect(one[1]).toMatch(/depth to scale/);
    expect(embedLabelLines(1000, 2).join(' ')).toMatch(/1,000 times deeper.*2 holes added together: illustrative/);
  });

  it('is off by default and refuses a depth scale it does not offer', () => {
    expect(embedSettings.peek().on).toBe(false);
    setEmbed({ on: true, exaggeration: 7 });
    expect(embedSettings.peek()).toEqual({ on: true, exaggeration: 1 });
    setEmbed({ exaggeration: 100 });
    expect(embedSettings.peek().exaggeration).toBe(100);
    setEmbed({ on: false, exaggeration: 1 });
  });
});

describe('the depth scale', () => {
  it('is limited so the throat stays within the view, and printed as applied', () => {
    // Cygnus X-1 (21 M) seen from 7.6e6 M: 1,000 times would put the throat 4 rims below.
    const hole = { mass: 21, rim: 1.14e7, rimZeta: Math.sqrt(8 * (1.14e7 / 21 - 2)) };
    const applied = appliedExaggeration(1000, [hole]);
    expect(applied * hole.mass * hole.rimZeta).toBeLessThanOrEqual(EMBED_MAX_DEPTH_PER_RIM * hole.rim);
    expect(applied).toBeGreaterThan(50);
    // Two significant figures, so the label's number is the one used.
    expect(String(applied)).toMatch(/^\d\d0*$/);
    expect(appliedExaggeration(10, [hole])).toBe(10);
    // Never shallower than true.
    expect(appliedExaggeration(1000, [{ mass: 1, rim: 12, rimZeta: Math.sqrt(80) }])).toBe(1);
    const lines = embedLabelLines(applied, 1, 1000).join(' ');
    expect(lines).toMatch(new RegExp(`drawn ${applied} times deeper than true`));
    expect(lines).toMatch(/Held at \d+ times so the funnel stays in view \(1,000 times asked\)/);
    expect(embedLabelLines(1, 1, 100).join(' ')).toMatch(/Held at true depth/);
  });
});
