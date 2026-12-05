// The ship's scenes (plan T19): each builds the same valid scene every time, opens in the
// ship's view with a piloted probe, and does what its text says, recomputed here with the
// ship's own physics.
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../src/contracts/math';
import { validateScene, type BlackHoleBody, type ProbeBody, type Scene } from '../../src/contracts/scene';
import { SIM_LENGTH_M, SIM_TIME_S } from '../../src/contracts/units';
import { circularOrbit, horizonRadius, iscoRadius, kerrHole, ksRadius, tetradFor, type KerrHole } from '../../src/physics/kerr/index';
import { clockRate, sliceSpeed } from '../../src/physics/probe/frame';
import { orbitFacts, timeToRadius } from '../../src/physics/probe/orbit';
import { tides } from '../../src/physics/probe/tidal';
import { BODY_LENGTH_M, steelLimitG, tideInG } from '../../src/physics/probe/units';
import { scenarios as registered } from '../../src/registry/scenarios';
import { CLOCK_ORBIT_MARGIN, CLOCK_SPIN, FALL_FROM_M, LOW_ORBIT_M, SHIP_ID, STELLAR_MASS, scenarios } from '../../src/ship/scenarios';
import { endRadius } from '../../src/sim/systems/probe/system';

const byId = (id: string) => scenarios.find((s) => s.id === id)!;
const parts = (scene: Scene): { hole: BlackHoleBody; ship: ProbeBody; kerr: KerrHole } => {
  const hole = scene.bodies.find((b): b is BlackHoleBody => b.kind === 'blackhole')!;
  const ship = scene.bodies.find((b): b is ProbeBody => b.kind === 'probe')!;
  return { hole, ship, kerr: kerrHole(hole.mass, hole.chi[2]) };
};
/** The tide between the ends of a 2 m body, in g, for a ship at x moving at v. */
function tideG(x: Vec3, v: Vec3, kerr: KerrHole): number {
  const frame = tetradFor(x, [1, v[0], v[1], v[2]], { right: [1, 0, 0], up: [0, 0, 1], forward: [0, 1, 0] }, [{ mass: kerr.mass, chi: [0, 0, kerr.a / kerr.mass], pos: [0, 0, 0], vel: [0, 0, 0] }]);
  return tideInG(tides(x, frame.tetrad, kerr).stretch, BODY_LENGTH_M);
}
const seconds = (simTime: number): number => simTime * SIM_TIME_S;
const km = (simLength: number): number => (simLength * SIM_LENGTH_M) / 1e3;

describe('the ship\'s scenarios', () => {
  it('are five, in the ship group, found by the registry, each needing the probe system', () => {
    expect(scenarios.map((s) => s.id)).toEqual(['ship-low-orbit', 'ship-clock-orbit', 'ship-swing', 'ship-fall-giant', 'ship-fall-small']);
    for (const def of scenarios) {
      expect(registered.find((r) => r.id === def.id)).toBe(def);
      expect(def.group).toBe('ship');
      expect(def.needs).toEqual(['probe']);
      for (const text of [def.title, def.caption, def.blurb]) {
        expect(text.trim()).toBe(text);
        expect(text).not.toMatch(/[<>\n\t]|\*\*|undefined|NaN|\s{2}/);
      }
      expect(def.title.length).toBeLessThanOrEqual(48);
      expect(def.caption.length).toBeLessThanOrEqual(120);
      expect(def.caption).toMatch(/\.$/);
      expect(def.blurb.length).toBeGreaterThan(150);
      expect(def.blurb.length).toBeLessThanOrEqual(1500);
      // The time bar's 1, 2, 5 ladder.
      expect(['1', '2', '5']).toContain(def.warp.toExponential().charAt(0));
      expect(def.warp.toExponential().length).toBeLessThanOrEqual(5);
    }
  });

  it('build the same valid scene every time, opening in the seat of a piloted probe that is outside the horizon and slower than light', () => {
    for (const def of scenarios) {
      const scene = def.build();
      expect(def.build()).toEqual(scene);
      const checked = validateScene(JSON.parse(JSON.stringify(scene)));
      expect(checked.repairs, def.id).toEqual([]);
      expect(checked.scene, def.id).toEqual(scene);
      const { ship, hole, kerr } = parts(scene);
      expect(ship.id).toBe(SHIP_ID);
      expect(ship.piloted).toBe(true);
      expect(ship.mass).toBe(0);
      expect(scene.focus).toBe(SHIP_ID);
      expect(scene.camera?.rig).toBe('ship');
      expect(scene.camera?.target).toBe(SHIP_ID);
      expect(hole.pos).toEqual([0, 0, 0]);
      expect(ksRadius(ship.pos, kerr.a)).toBeGreaterThan(1.5 * horizonRadius(kerr));
      expect(clockRate(ship.pos[0], ship.pos[1], ship.pos[2], ship.vel[0], ship.vel[1], ship.vel[2], kerr.mass, kerr.a)).toBeGreaterThan(0.3);
    }
  });

  it('low orbit: 150 km out, round every 10 ms, about 200,000 g of tide, a clock at 84 percent', () => {
    const def = byId('ship-low-orbit');
    const { ship, kerr } = parts(def.build());
    expect(kerr.mass).toBe(STELLAR_MASS);
    const r = ksRadius(ship.pos, 0);
    expect(r / kerr.mass).toBeCloseTo(LOW_ORBIT_M, 12);
    expect(km(r)).toBeCloseTo(150, -1);
    const facts = orbitFacts(ship.pos, ship.vel, kerr);
    expect(facts.kind).toBe('bound');
    expect(facts.apoapsis! / facts.periapsis!).toBeCloseTo(1, 5);
    const period = (2 * Math.PI) / circularOrbit(r, kerr, 1).omega;
    expect(seconds(period) * 1e3).toBeCloseTo(10, 0);
    expect(def.warp).toBe(1e-3);
    const tide = tideG(ship.pos, ship.vel, kerr);
    expect(tide / 2e5).toBeCloseTo(1, 1);
    expect(tide / steelLimitG(BODY_LENGTH_M)).toBeCloseTo(10, 0);
    expect(clockRate(ship.pos[0], ship.pos[1], 0, ship.vel[0], ship.vel[1], 0, kerr.mass, 0)).toBeCloseTo(0.84, 2);
    console.log(`low orbit: ${km(r).toFixed(1)} km, period ${(seconds(period) * 1e3).toFixed(2)} ms, tide ${tide.toFixed(0)} g`);
  });

  it('clock orbit: 2.37 M, round every 10 minutes, a clock at 38 percent, gentle tides', () => {
    const def = byId('ship-clock-orbit');
    const { ship, kerr, hole } = parts(def.build());
    expect(hole.mass / 1e6).toBeCloseTo(4.3, 1);
    expect(hole.chi[2]).toBe(CLOCK_SPIN);
    const r = ksRadius(ship.pos, kerr.a);
    expect(r / (CLOCK_ORBIT_MARGIN * iscoRadius(kerr, 1))).toBeCloseTo(1, 12);
    expect(r / kerr.mass).toBeCloseTo(2.37, 2);
    const orbit = circularOrbit(r, kerr, 1);
    expect(seconds((2 * Math.PI) / orbit.omega) / 60).toBeCloseTo(10, 0);
    const rate = clockRate(ship.pos[0], ship.pos[1], 0, ship.vel[0], ship.vel[1], 0, kerr.mass, kerr.a);
    expect(rate).toBeCloseTo(1 / orbit.ut, 12);
    expect(rate).toBeCloseTo(0.38, 2);
    expect(orbitFacts(ship.pos, ship.vel, kerr).kind).toBe('bound');
    const speed = sliceSpeed(ship.pos[0], ship.pos[1], 0, ship.vel[0], ship.vel[1], 0, kerr.mass, kerr.a);
    const tide = tideG(ship.pos, ship.vel, kerr);
    console.log(`clock orbit: speed against the slice observer ${speed.toFixed(4)}, coordinate speed ${Math.hypot(...ship.vel).toFixed(4)}, tide ${tide.toExponential(3)} g, warp ${def.warp}`);
    expect(tide * 1e4).toBeCloseTo(1, 0);
    expect(def.blurb).toContain('a ten-thousandth of a g');
    expect(def.warp).toBe(50);
  });

  it('swing: from 350 M at a fifth of light speed, passing at about 11 M some nine hours on, and leaving', () => {
    const def = byId('ship-swing');
    const { ship, kerr } = parts(def.build());
    const r = ksRadius(ship.pos, kerr.a);
    expect(r / kerr.mass / 350).toBeCloseTo(1, 1);
    const facts = orbitFacts(ship.pos, ship.vel, kerr);
    expect(facts.kind).toBe('unbound');
    expect(facts.periapsis! / kerr.mass).toBeCloseTo(11, 0);
    expect(facts.energy).toBeGreaterThan(1);
    // Speed far away from the energy: E = 1 / sqrt(1 - v^2).
    expect(Math.sqrt(1 - 1 / facts.energy ** 2)).toBeCloseTo(0.2, 2);
    const toClosest = timeToRadius(ship.pos, ship.vel, kerr, facts.periapsis! * 1.001)!;
    expect(seconds(toClosest.coordinate) / 3600).toBeCloseTo(9, 0);
    console.log(`swing: start ${(r / kerr.mass).toFixed(1)} M, closest ${(facts.periapsis! / kerr.mass).toFixed(2)} M after ${(seconds(toClosest.coordinate) / 3600).toFixed(2)} h, warp ${def.warp}`);
  });

  it('the two falls: the same path in units of M, 12.5 days against 1.7 ms to the horizon, and tides a factor of 4e17 apart', () => {
    const giant = parts(byId('ship-fall-giant').build());
    const small = parts(byId('ship-fall-small').build());
    for (const { ship, kerr } of [giant, small]) {
      expect(ship.pos).toEqual([FALL_FROM_M * kerr.mass, 0, 0]);
      expect(ship.vel).toEqual([0, 0, 0]);
      expect(orbitFacts(ship.pos, ship.vel, kerr).kind).toBe('plunging');
    }
    expect(small.kerr.mass).toBe(STELLAR_MASS);
    expect(giant.kerr.mass / 1e9).toBeCloseTo(6.5, 6);
    expect(giant.kerr.mass / small.kerr.mass / 1e6).toBeCloseTo(650, 6);
    const fall = ({ ship, kerr }: typeof giant) => {
      const toHorizon = timeToRadius(ship.pos, ship.vel, kerr, horizonRadius(kerr))!;
      const toEnd = timeToRadius(ship.pos, ship.vel, kerr, endRadius(kerr))!;
      return { toHorizon, inside: toEnd.proper - toHorizon.proper };
    };
    const g = fall(giant);
    const s = fall(small);
    // The same number of M: 33.7 to the horizon on the ship's clock (the cycloid of a fall from rest at 10 M), about 39 on the far clock.
    expect(g.toHorizon.proper / giant.kerr.mass).toBeCloseTo(s.toHorizon.proper / small.kerr.mass, 6);
    expect(g.toHorizon.proper / giant.kerr.mass).toBeCloseTo(33.7, 1);
    expect(g.toHorizon.coordinate / giant.kerr.mass).toBeCloseTo(39, 0);
    expect(seconds(g.toHorizon.proper) / 86400).toBeCloseTo(12.5, 1);
    expect(seconds(g.inside) / 3600).toBeCloseTo(12.6, 1);
    expect(seconds(s.toHorizon.proper) * 1e3).toBeCloseTo(1.7, 1);
    expect(seconds(s.toHorizon.proper + s.inside) * 1e3).toBeLessThan(2);
    // Tides: at the start, and at the horizon 1 / (4 M^2).
    expect(tideG(small.ship.pos, small.ship.vel, small.kerr) / 1.7e5).toBeCloseTo(1, 1);
    expect(tideInG(1 / (4 * small.kerr.mass ** 2), BODY_LENGTH_M) / 1e6).toBeCloseTo(21, 0);
    expect(tideInG(1 / (4 * giant.kerr.mass ** 2), BODY_LENGTH_M) * 2e10).toBeCloseTo(1, 1);
    expect(km(small.ship.pos[0])).toBeCloseTo(150, -1);
    expect(byId('ship-fall-small').warp).toBe(5e-5);
    expect(byId('ship-fall-giant').warp).toBe(2e4);
  });
});
