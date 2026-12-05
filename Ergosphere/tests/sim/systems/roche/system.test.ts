// The Roche system inside the real simulation core (plan T34): where a planet is torn on a deep
// and on a shallow pass, that a pass outside the limit leaves it, that a rocky planet takes the
// rigid limit, that a limit inside a star's surface tears nothing, and what the event and the
// snapshot's payload say.
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../../../src/contracts/math';
import { emptyScene, type Body } from '../../../../src/contracts/scene';
import { OFF_POS, OFF_VEL, indexOfBody, vecOf, type SimEvent, type SimSnapshot } from '../../../../src/contracts/sim';
import { GM_EARTH_M3_S2, GM_JUPITER_M3_S2, GM_SUN_M3_S2, R_EARTH_M, R_JUPITER_M, R_SUN_M, SIM_LENGTH_M } from '../../../../src/contracts/units';
import { ROCHE_FLUID, ROCHE_RIGID, tidalRadius } from '../../../../src/physics/tidal/index';
import { SimCore } from '../../../../src/sim/core/core';
import { createWorld } from '../../../../src/sim/core/world';
import { createProbe, probePlanet } from '../../../../src/sim/systems/roche/detect';
import { ROCHE_SYSTEM_ID, type RocheExtra } from '../../../../src/sim/systems/roche/protocol';
import { systems, tornText } from '../../../../src/sim/systems/roche/system';

const M_JUP = GM_JUPITER_M3_S2 / GM_SUN_M3_S2;
const R_JUP = R_JUPITER_M / SIM_LENGTH_M;
const M_EARTH = GM_EARTH_M3_S2 / GM_SUN_M3_S2;
const R_EARTH = R_EARTH_M / SIM_LENGTH_M;
const HOLE = 10;

const hole: Body = { kind: 'blackhole', id: 'hole', name: 'Hole', mass: HOLE, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0], disk: null };

/** A planet on a parabolic Newtonian orbit about `mass` at the origin, at distance r0 on its way in, with closest approach q. */
function parabolic(mass: number, r0: number, q: number): { pos: Vec3; vel: Vec3 } {
  const v = Math.sqrt((2 * mass) / r0);
  const vt = Math.sqrt(2 * mass * q) / r0;
  const vr = -Math.sqrt(Math.max(0, v * v - vt * vt));
  return { pos: [r0, 0, 0], vel: [vr, vt, 0] };
}

function run(planet: Body): { snaps: SimSnapshot[]; events: SimEvent[]; core: SimCore } {
  const core = new SimCore({ systems });
  core.handle({ type: 'load', scene: { ...emptyScene('Test'), bodies: [hole, planet] } });
  const events: SimEvent[] = [];
  const snaps: SimSnapshot[] = [];
  const r0 = Math.hypot(...planet.pos);
  // Free-fall time from r0, in a hundred pieces; enough to pass the closest approach and leave.
  const dt = (Math.sqrt((r0 * r0 * r0) / HOLE)) / 100;
  let t = 0;
  for (let k = 0; k < 400; k++) {
    t += dt;
    const s = core.handle({ type: 'advance', until: t, budgetMs: Infinity }) as SimSnapshot;
    snaps.push(s);
    events.push(...s.events);
    const i = indexOfBody(s, planet.id);
    if (i < 0) break;
    const p = vecOf(s, i, OFF_POS);
    const v = vecOf(s, i, OFF_VEL);
    // Past the closest approach and back out beyond where it started: done.
    if (p[0] * v[0] + p[1] * v[1] + p[2] * v[2] > 0 && Math.hypot(...p) > r0) break;
  }
  return { snaps, events, core };
}

const jupiterAt = (q: number, rt: number): Body => {
  const s = parabolic(HOLE, 4 * ROCHE_FLUID * rt, q);
  return { kind: 'planet', id: 'jupiter', name: 'Jupiter', mass: M_JUP, radius: R_JUP, pos: s.pos, vel: s.vel, color: '#d8b48a' };
};
const extraOf = (s: SimSnapshot): RocheExtra => s.extras[ROCHE_SYSTEM_ID] as RocheExtra;

describe('a Jupiter past a hole of ten solar masses', () => {
  const rt = tidalRadius(HOLE, M_JUP, R_JUP);

  it('on a deep pass (closest approach half the tidal radius) is torn as it reaches the tidal radius', () => {
    const { snaps, events } = run(jupiterAt(0.5 * rt, rt));
    const last = snaps[snaps.length - 1]!;
    expect(indexOfBody(last, 'jupiter')).toBe(-1);
    const d = extraOf(last).disruptions;
    expect(d.length).toBe(1);
    const torn = d[0]!;
    // Torn within a step of the tidal radius (Stone, Sari and Loeb 2013, section 2: the energies are fixed there).
    expect(torn.distance / rt).toBeGreaterThan(0.93);
    expect(torn.distance / rt).toBeLessThanOrEqual(1);
    expect(torn.rocheLimit / rt).toBeCloseTo(ROCHE_FLUID, 10);
    expect(torn.rigidity).toBe('fluid');
    expect(torn.primaryId).toBe('hole');
    expect(torn.primaryKind).toBe('blackhole');
    expect(torn.mass).toBe(M_JUP);
    expect(torn.radius).toBe(R_JUP);
    expect(torn.color).toBe('#d8b48a');
    expect(Math.hypot(torn.pos[0] - torn.primaryPos[0], torn.pos[1] - torn.primaryPos[1], torn.pos[2] - torn.primaryPos[2])).toBeCloseTo(torn.distance, 6);
    // One torn event naming the planet, its primary and its mass; one notice, saying what happened in plain words; no capture.
    const torns = events.filter((e) => e.type === 'torn');
    expect(torns).toEqual([{ type: 'torn', t: torn.t, bodyId: 'jupiter', byId: 'hole', mass: M_JUP }]);
    const notices = events.filter((e) => e.type === 'notice');
    expect(notices.length).toBe(1);
    expect(notices[0]!.type === 'notice' && notices[0]!.reason).toBe(tornText(torn));
    expect(tornText(torn)).toBe('Jupiter passed inside its Roche limit and was torn apart by the tide of Hole: its gas is pulled into a stream of debris.');
    // Rev 2 (visitor QA 3): any name reads well. Before: "inside its Roche limit of the black hole
    // Black hole passing Jupiter and was torn apart".
    const by = (primaryName: string, primaryKind: 'blackhole' | 'star' | 'planet'): string => tornText({ ...torn, primaryName, primaryKind });
    expect(by('Black hole', 'blackhole')).toBe('Jupiter passed inside its Roche limit and was torn apart by the tide of the black hole: its gas is pulled into a stream of debris.');
    expect(by('Sagittarius A*', 'blackhole')).toContain('by the tide of Sagittarius A*:');
    expect(by('Sun', 'star')).toContain('by the tide of the Sun:');
    expect(by('Star 2', 'star')).toContain('by the tide of the star 2:');
    expect(by('The companion of Cygnus X-1', 'star')).toContain('by the tide of the companion of Cygnus X-1:');
    expect(by('  ', 'planet')).toContain('by the tide of the planet:');
    expect(events.some((e) => e.type === 'capture')).toBe(false);
    // The payload is in every later snapshot, unchanged.
    expect(extraOf(snaps[snaps.length - 1]!).disruptions[0]).toBe(torn);
  });

  it('on a shallow pass inside the fluid limit (1.5 tidal radii) is torn at its closest approach', () => {
    const q = 1.5 * rt;
    const { snaps } = run(jupiterAt(q, rt));
    const torn = extraOf(snaps[snaps.length - 1]!).disruptions[0]!;
    expect(torn).toBeDefined();
    expect(torn.distance / q).toBeGreaterThan(0.995);
    expect(torn.distance / q).toBeLessThan(1.01);
  });

  it('on a pass outside the fluid limit (3 tidal radii) flies on whole', () => {
    const { snaps, events } = run(jupiterAt(3 * rt, rt));
    const last = snaps[snaps.length - 1]!;
    expect(indexOfBody(last, 'jupiter')).toBeGreaterThanOrEqual(0);
    expect(extraOf(last).disruptions.length).toBe(0);
    expect(events.length).toBe(0);
  });

  it('is forgotten when another scene is loaded', () => {
    const { snaps, core } = run(jupiterAt(0.5 * rt, rt));
    const before = extraOf(snaps[snaps.length - 1]!);
    expect(before.disruptions.length).toBe(1);
    const fresh = core.handle({ type: 'load', scene: { ...emptyScene('Again'), bodies: [hole] } }) as SimSnapshot;
    expect(extraOf(fresh).scene).toBeGreaterThan(before.scene);
    expect(extraOf(fresh).disruptions.length).toBe(0);
  });
});

describe('a rocky planet', () => {
  const rt = tidalRadius(HOLE, M_EARTH, R_EARTH);
  const earthAt = (q: number): Body => {
    const s = parabolic(HOLE, 4 * ROCHE_FLUID * rt, q);
    return { kind: 'planet', id: 'earth', name: 'Earth', mass: M_EARTH, radius: R_EARTH, pos: s.pos, vel: s.vel };
  };

  it('is torn inside the rigid limit (2^(1/3) tidal radii)...', () => {
    const { snaps } = run(earthAt(1.15 * rt));
    const torn = extraOf(snaps[snaps.length - 1]!).disruptions[0]!;
    expect(torn.rigidity).toBe('rigid');
    expect(torn.rocheLimit / rt).toBeCloseTo(ROCHE_RIGID, 10);
    expect(tornText(torn)).toContain('its rock is pulled into a stream');
  });

  it('...and survives outside it, where a gas giant would have been torn', () => {
    const { snaps } = run(earthAt(1.5 * rt));
    expect(indexOfBody(snaps[snaps.length - 1]!, 'earth')).toBeGreaterThanOrEqual(0);
  });
});

describe('the heavy body', () => {
  it('must be at least ten times heavier, and a star whose surface is outside the limit tears nothing', () => {
    const w = createWorld();
    const rsun = R_SUN_M / SIM_LENGTH_M;
    w.addBody({ kind: 'star', id: 'sun', name: 'Sun', mass: 1, radius: rsun, pos: [0, 0, 0], vel: [0, 0, 0], teff: 5772, polytrope: 3 });
    // The Earth's rigid limit at the Sun is about 0.8 solar radii: inside the Sun.
    w.addBody({ kind: 'planet', id: 'earth', name: 'Earth', mass: M_EARTH, radius: R_EARTH, pos: [0.5 * rsun, 0, 0], vel: [0, 0, 0] });
    // Jupiter's fluid limit at the Sun is about 2.5 solar radii: outside it.
    w.addBody({ kind: 'planet', id: 'jupiter', name: 'Jupiter', mass: M_JUP, radius: R_JUP, pos: [0, 2 * rsun, 0], vel: [0, 0, 0] });
    const probe = createProbe();
    expect(probePlanet(w, 1, probe).primary).toBe(-1);
    expect(probePlanet(w, 2, probe).primary).toBe(0);
    // At rest, so at its closest approach: torn now.
    expect(probe.tear).toBe(true);
    // A moon of a third of its planet's mass is not torn by it, however close.
    const v = createWorld();
    v.addBody({ kind: 'planet', id: 'a', name: 'A', mass: 3 * M_EARTH, radius: R_EARTH, pos: [0, 0, 0], vel: [0, 0, 0] });
    v.addBody({ kind: 'planet', id: 'b', name: 'B', mass: M_EARTH, radius: R_EARTH, pos: [3 * R_EARTH, 0, 0], vel: [0, 0, 0] });
    expect(probePlanet(v, 1, probe).primary).toBe(-1);
  });

  it('tears a planet whose limit is outside the contact distance, even when inside 1.2 times it (review 2026-12-05)', () => {
    // The independent review's case: a rigid planet, a primary a thousand times heavier, the sum of
    // the radii 1,145.38 (in hundredths of the planet's radius), the rigid limit 1,259.92
    // (2^(1/3) R (M/m)^(1/3), Chandrasekhar 1963, through T21's planetRocheLimit), the planet at
    // rest at 1,202.65: inside the limit and outside the contact, so it must be torn. Before the
    // fix the eligibility floor was 1.2 times the contact (1,374.46), above the limit, and the
    // probe returned primary -1.
    const w = createWorld();
    const big = 1000 * M_EARTH;
    const rBig = 10.4538 * R_EARTH;
    w.addBody({ kind: 'planet', id: 'big', name: 'Big', mass: big, radius: rBig, pos: [0, 0, 0], vel: [0, 0, 0] });
    w.addBody({ kind: 'planet', id: 'earth', name: 'Earth', mass: M_EARTH, radius: R_EARTH, pos: [12.0265 * R_EARTH, 0, 0], vel: [0, 0, 0] });
    const probe = probePlanet(w, 1, createProbe());
    expect(probe.primary).toBe(0);
    expect(probe.limit / R_EARTH).toBeCloseTo(ROCHE_RIGID * 10, 6);
    expect(probe.limit).toBeGreaterThan(rBig + R_EARTH);
    // At rest inside 1.2 times the contact: torn at once, before the bodies touch.
    expect(probe.tear).toBe(true);
    // Just outside the contact the planet is still torn; at the contact or inside it the limit no longer matters.
    w.pos[3] = 1.001 * (rBig + R_EARTH);
    expect(probePlanet(w, 1, probe).primary).toBe(0);
  });

  it('does not tear a planet whose limit is inside the contact distance', () => {
    // Same pair with the primary's radius grown so the contact (13 R) is outside the limit (12.6 R).
    const w = createWorld();
    w.addBody({ kind: 'planet', id: 'big', name: 'Big', mass: 1000 * M_EARTH, radius: 12 * R_EARTH, pos: [0, 0, 0], vel: [0, 0, 0] });
    w.addBody({ kind: 'planet', id: 'earth', name: 'Earth', mass: M_EARTH, radius: R_EARTH, pos: [12.5 * R_EARTH, 0, 0], vel: [0, 0, 0] });
    expect(probePlanet(w, 1, createProbe()).primary).toBe(-1);
  });

  it('when it is a hole past the planet\'s "Hills mass" swallows it whole instead', () => {
    // A hole of 1e9 solar masses: Jupiter's fluid limit is inside the horizon.
    const w = createWorld();
    const big = 1e9;
    expect(ROCHE_FLUID * tidalRadius(big, M_JUP, R_JUP)).toBeLessThan(2 * big);
    w.addBody({ ...hole, mass: big });
    w.addBody({ kind: 'planet', id: 'jupiter', name: 'Jupiter', mass: M_JUP, radius: R_JUP, pos: [3 * big, 0, 0], vel: [0, 0, 0] });
    expect(probePlanet(w, 1, createProbe()).primary).toBe(-1);
  });
});
