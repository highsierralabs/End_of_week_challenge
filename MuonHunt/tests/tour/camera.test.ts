// The camera path: legs that start and end where and how fast they should.
import { describe, expect, it } from 'vitest';
import {
  alignDrift, frameOf, nearest, poseAt, poseOf, sample, sane, velocityOf, ZERO, type Frame, type Leg,
} from '../../src/tour/camera';

const A = frameOf({ target: [0, 13, 0], distance: 95, azimuthDeg: 55, elevationDeg: 22 });
const B = frameOf({ target: [0, 1.6, 0], distance: 17, azimuthDeg: 120, elevationDeg: 14 });
const KEYS = ['az', 'el', 'ld', 'tx', 'ty', 'tz'] as const;

const leg = (over: Partial<Leg> = {}): Leg => ({ from: A, v0: ZERO, to: B, v1: velocityOf({ azimuthDegPerS: 2, elevationDegPerS: 0, dollyPerS: -0.01 }), seconds: 4, ...over });

describe('a leg of the camera path', () => {
  it('starts where the camera is and arrives where the stop says', () => {
    const l = leg();
    const start = sample(l, 0).frame;
    const end = sample(l, l.seconds).frame;
    for (const k of KEYS) {
      expect(start[k]).toBeCloseTo(A[k], 9);
      expect(end[k]).toBeCloseTo(B[k], 9);
    }
  });

  it('keeps the speed it had at the start and ends at the drift of the stop', () => {
    const v0: Frame = { az: 1.5, el: -0.3, ld: 0.01, tx: 0, ty: 0, tz: 0 };
    const l = leg({ v0 });
    const s0 = sample(l, 0).velocity;
    const s1 = sample(l, l.seconds - 1e-9).velocity;
    for (const k of KEYS) {
      expect(s0[k]).toBeCloseTo(v0[k], 6);
      expect(s1[k]).toBeCloseTo(l.v1[k], 6);
    }
  });

  it('has no jump in position or in speed where the leg ends and the drift goes on', () => {
    const l = leg();
    const before = sample(l, l.seconds - 1e-6);
    const after = sample(l, l.seconds + 1e-6);
    for (const k of KEYS) {
      expect(Math.abs(after.frame[k] - before.frame[k])).toBeLessThan(1e-3);
      expect(Math.abs(after.velocity[k] - before.velocity[k])).toBeLessThan(1e-3);
    }
  });

  it('goes on at the drift speed for as long as the camera stays', () => {
    const l = leg();
    const at = (t: number): Frame => sample(l, t).frame;
    expect(at(l.seconds + 5).az - at(l.seconds).az).toBeCloseTo(10, 9);
    expect(at(l.seconds + 5).ld - at(l.seconds).ld).toBeCloseTo(-0.05, 9);
  });

  it('never rests part way: from rest to a drift in the same direction it moves the whole time', () => {
    const l = leg({ v1: velocityOf({ azimuthDegPerS: 2, elevationDegPerS: 0, dollyPerS: 0 }) });
    let last = sample(l, 0.02).frame.az;
    for (let t = 0.1; t < 8; t += 0.1) {
      const az = sample(l, t).frame.az;
      expect(az, `t=${t}`).toBeGreaterThan(last);
      last = az;
    }
  });

  it('is smooth: no frame to frame step is out of proportion', () => {
    const l = leg();
    let prev = sample(l, 0).frame;
    let worst = 0;
    for (let t = 1 / 60; t < 8; t += 1 / 60) {
      const f = sample(l, t).frame;
      worst = Math.max(worst, Math.abs(f.az - prev.az));
      prev = f;
    }
    // the whole turn is 65 degrees in 4 s: a 60 Hz frame may move a few degrees at most
    expect(worst).toBeLessThan(1.2);
  });
});

describe('azimuth and drift', () => {
  it('turns a leg the short way round', () => {
    const from = frameOf({ target: [0, 0, 0], distance: 10, azimuthDeg: 350, elevationDeg: 0 });
    const to = frameOf({ target: [0, 0, 0], distance: 10, azimuthDeg: 20, elevationDeg: 0 });
    expect(nearest(from, to).az).toBe(380);
    expect(nearest(to, from).az).toBe(-10);
  });

  it('lets the drift follow the move that arrived, but keeps its own direction for a small move', () => {
    const drift = { azimuthDegPerS: 2, elevationDegPerS: 0.4, dollyPerS: -0.01 };
    const back = alignDrift(drift, frameOf({ target: [0, 0, 0], distance: 50, azimuthDeg: 120, elevationDeg: 10 }), frameOf({ target: [0, 0, 0], distance: 17, azimuthDeg: 70, elevationDeg: 14 }));
    expect(back.azimuthDegPerS).toBe(-2);
    expect(back.elevationDegPerS).toBe(0.4);
    expect(back.dollyPerS).toBe(-0.01);
    const out = alignDrift(drift, frameOf({ target: [0, 0, 0], distance: 17, azimuthDeg: 70, elevationDeg: 14 }), frameOf({ target: [0, 0, 0], distance: 82, azimuthDeg: 71, elevationDeg: 14 }));
    expect(out.azimuthDegPerS).toBe(2);
    expect(out.dollyPerS).toBe(0.01);
  });
});

describe('poses and limits', () => {
  it('round-trips a pose through a frame', () => {
    const pose = { target: [1, 2, 3] as [number, number, number], distance: 42, azimuthDeg: 77, elevationDeg: -12 };
    const back = poseOf(frameOf(pose));
    expect(back.distance).toBeCloseTo(42, 9);
    expect(back.azimuthDeg).toBe(77);
    expect(back.elevationDeg).toBe(-12);
    expect(back.target).toEqual([1, 2, 3]);
    expect(poseAt(leg(), 0).distance).toBeCloseTo(95, 6);
  });

  it('keeps the camera at a sane elevation and distance', () => {
    expect(sane({ ...A, el: -200 }).el).toBe(-80);
    expect(sane({ ...A, el: 200 }).el).toBe(85);
    expect(Math.exp(sane({ ...A, ld: -5 }).ld)).toBeCloseTo(2, 9);
    expect(Math.exp(sane({ ...A, ld: 99 }).ld)).toBeCloseTo(600, 6);
  });
});
