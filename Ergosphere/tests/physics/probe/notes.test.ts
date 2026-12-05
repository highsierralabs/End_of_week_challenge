// The ship's notes: well formed for the registry and the panel, and quoting the numbers the
// code computes (plan T19).
import { describe, expect, it } from 'vitest';
import { SIM_LENGTH_M, SIM_TIME_S } from '../../../src/contracts/units';
import { circularOrbitState, iscoRadius, kerrHole } from '../../../src/physics/kerr/index';
import { clockRate, hoverGravity } from '../../../src/physics/probe/frame';
import { notes } from '../../../src/physics/probe/notes';
import { BODY_LENGTH_M, G0_M_S2, PERSON_LIMIT_G, accelFromG, accelInG, steelLimitG, tideInG } from '../../../src/physics/probe/units';
import { END_INNER_MARGIN, END_RADIUS_M } from '../../../src/sim/systems/probe/system';

describe('the ship\'s notes', () => {
  it('have unique ids, text, approximations and a way to find every source', () => {
    expect(notes.length).toBe(4);
    expect(new Set(notes.map((n) => n.id)).size).toBe(notes.length);
    for (const n of notes) {
      expect(n.id).toMatch(/^ship-[a-z-]+$/);
      expect(n.feature).toBe('ship');
      expect(n.body.length).toBeGreaterThan(200);
      expect(n.approximations.length).toBeGreaterThanOrEqual(2);
      expect(n.sources.length).toBeGreaterThanOrEqual(1);
      for (const s of n.sources) expect(Boolean(s.doi ?? s.arxiv ?? s.url)).toBe(true);
      expect(n.body).not.toMatch(/[<>]/);
      expect(n.body).not.toMatch(/[A-Za-z]:\|localhost|\d+\.\d+\.\d+\.\d+/);
    }
  });

  it('quote the numbers the code gives', () => {
    const text = notes.map((n) => `${n.body}\n${n.approximations.join('\n')}`).join('\n');
    // Hovering at 8 M from ten solar masses.
    const hover = accelInG(hoverGravity(80, 0, 0, 10, 0));
    expect(hover / 1e9).toBeCloseTo(11.2, 1);
    expect(text).toContain('about 11 billion g');
    expect(clockRate(80, 0, 0, 0, 0, 0, 10, 0)).toBeCloseTo(0.87, 2);
    expect(text).toContain('runs at 87 percent');
    expect(clockRate(0, 0, 0, 0.6, 0, 0, 0, 0)).toBeCloseTo(0.8, 14);
    expect(text).toContain('At 60 percent of the speed of light it runs at 80 percent');
    // Circular orbits.
    const still = kerrHole(1, 0);
    const at6 = circularOrbitState(6, still, 1);
    expect(clockRate(at6.pos[0], at6.pos[1], 0, at6.vel[0], at6.vel[1], 0, 1, 0)).toBeCloseTo(0.71, 2);
    expect(text).toContain('At 6 M, the closest stable orbit of a hole without spin, that is 71 percent');
    const fast = kerrHole(1, 0.998);
    const isco = circularOrbitState(iscoRadius(fast, 1), fast, 1);
    const rate = clockRate(isco.pos[0], isco.pos[1], 0, isco.vel[0], isco.vel[1], 0, 1, fast.a);
    expect(rate).toBeLessThan(0.2);
    expect(1 / rate).toBeGreaterThan(5);
    expect(text).toContain('less than a fifth of the far rate');
    // Tides at the horizon of a hole without spin: 2M / (2M)^3 = 1 / (4 M^2).
    const atHorizon = (mass: number): number => tideInG(1 / (4 * mass * mass), BODY_LENGTH_M);
    expect(atHorizon(10) / 1e6).toBeCloseTo(21, 0);
    expect(text).toContain('about 21 million g between head and feet');
    expect(atHorizon(6.5e9) * 2e10).toBeCloseTo(1, 1);
    expect(text).toContain('about a twenty-billionth of a g at the horizon');
    // Where the stretch 2M/r^3 over 2 m reaches the person mark, for ten solar masses.
    const perLength = (PERSON_LIMIT_G * G0_M_S2 / BODY_LENGTH_M) * SIM_TIME_S * SIM_TIME_S;
    const r = Math.cbrt((2 * 10) / perLength);
    expect((r * SIM_LENGTH_M) / 1e3 / 3800).toBeCloseTo(1, 1);
    expect((20 * SIM_LENGTH_M) / 1e3).toBeCloseTo(30, 0);
    expect(r / 20).toBeGreaterThan(100);
    expect(text).toContain('some 3,800 km out, more than a hundred times the horizon\'s radius of 30 km');
    expect(PERSON_LIMIT_G).toBe(10);
    expect(steelLimitG(BODY_LENGTH_M) / 20800).toBeCloseTo(1, 2);
    expect(text).toContain('at about 20,800 g');
    // The fall from the horizon to the centre: (4/3) M.
    expect((4 / 3) * 10 * SIM_TIME_S * 1e6).toBeCloseTo(66, 0);
    expect(text).toContain('66 millionths of a second for ten solar masses');
    expect(((4 / 3) * 6.5e9 * SIM_TIME_S) / 3600).toBeCloseTo(12, 0);
    expect(text).toContain('about 12 hours for M87*');
    // Where the ride ends.
    expect(END_RADIUS_M).toBe(0.05);
    expect((END_RADIUS_M / 2) ** 1.5).toBeLessThan(0.005);
    expect(text).toContain('at a twentieth of M, where less than half a percent of the fall remains');
    expect(1 + END_INNER_MARGIN).toBe(1.02);
    expect(text).toContain('1.02 times the radius of the inner horizon');
  });

  it('convert accelerations both ways', () => {
    // One g in sim units: 9.80665 m/s^2 times one sim length over c^2.
    expect(accelInG(accelFromG(3.5))).toBeCloseTo(3.5, 12);
    expect(accelFromG(1)).toBeCloseTo((9.80665 * SIM_LENGTH_M) / 299792458 ** 2, 25);
    // A tide of 1 / s^2 over 2 m is 2 m/s^2.
    expect(tideInG(SIM_TIME_S * SIM_TIME_S, 2)).toBeCloseTo(2 / 9.80665, 12);
  });
});
