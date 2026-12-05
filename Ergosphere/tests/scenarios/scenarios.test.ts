// Every scenario of plan T10 as the catalog will meet it: it is in the registry, it builds the
// same valid scene every time, nothing in it starts inside anything else, and its texts are fit
// to show.
import { describe, expect, it } from 'vitest';
import { quatRotate } from '../../src/contracts/math';
import { validateScene, type Body, type Scene } from '../../src/contracts/scene';
import { SIM_LENGTH_M, SIM_TIME_S } from '../../src/contracts/units';
import { KNOWN_HOLES } from '../../src/data/blackholes';
import { orbitalPeriod } from '../../src/physics/orbits';
import { scenarios as registered } from '../../src/registry/scenarios';
import { OWN_DISK, OWN_HOLE_MASS, OWN_VIEW_DEG, buildYourOwn, scenarios } from '../../src/scenarios/scenarios';
import { DEG } from '../../src/scenarios/helpers';
import { FIELD_REACH, SKY_FIELDS } from '../../src/scenarios/sky';

/** The catalog sections the scenario contract names (src/contracts/scenario.ts). */
const GROUPS = ['known', 'solar-system', 'orbits', 'ship', 'disruption', 'merger', 'build'];

/** How far out a body reaches: its radius, or for a hole the horizon of a hole without spin, 2 M, which no spinning hole's horizon exceeds. */
function reach(b: Body): number {
  if (b.kind === 'blackhole') return 2 * b.mass;
  return 'radius' in b ? b.radius : 0;
}

describe('the scenarios of plan T10', () => {
  it('are the twenty-seven known holes and fifteen set pieces, each with its own id', () => {
    expect(scenarios.length).toBe(KNOWN_HOLES.length + 15);
    expect(new Set(scenarios.map((s) => s.id)).size).toBe(scenarios.length);
    expect(scenarios.filter((s) => s.group === 'known').length).toBe(27);
    expect(scenarios.map((s) => s.id)).toEqual(expect.arrayContaining(['build-your-own', 'solar-system', 'sun-black-hole', 'intruder', 'jupiter-black-hole', 'kuiper-black-hole', 's-stars', 'precessing-orbit']));
    // T10 Rev 5 (backlog C5): the moons and the other planetary systems.
    expect(scenarios.map((s) => s.id)).toEqual(expect.arrayContaining(['solar-system-moons', 'jupiter-moons-black-hole', 'trappist-1', 'trappist-1-black-hole', 'wasp-12', 'kepler-16', 'kepler-16-black-hole']));
  });

  it('are all found by the registry, with no id that another plan also uses', () => {
    // `collect` throws on a repeated id, so reaching this line at all means the ids are unique build-wide.
    const ids = new Set(registered.map((s) => s.id));
    for (const s of scenarios) expect(ids.has(s.id), s.id).toBe(true);
  });

  it('each build a scene that the validator passes unchanged, with no repairs', () => {
    for (const def of scenarios) {
      const scene = def.build();
      const checked = validateScene(scene);
      expect(checked.repairs, def.id).toEqual([]);
      expect(checked.usable, def.id).toBe(true);
      expect(checked.scene, def.id).toEqual(scene);
      // Plain JSON: nothing is lost by writing it out and reading it back.
      expect(JSON.parse(JSON.stringify(scene)), def.id).toEqual(scene);
    }
  });

  it('each build the same scene every time', () => {
    for (const def of scenarios) expect(def.build(), def.id).toEqual(def.build());
  });

  it('each have bodies with their own ids, a focus and a camera on a body, and nothing inside anything else', () => {
    for (const def of scenarios) {
      const scene: Scene = def.build();
      const ids = scene.bodies.map((b) => b.id);
      expect(new Set(ids).size, def.id).toBe(ids.length);
      expect(ids, def.id).toContain(scene.focus);
      expect(scene.camera, def.id).not.toBeNull();
      expect(ids, def.id).toContain(scene.camera!.target);
      expect(scene.camera!.rig, def.id).toBe('orbit');
      expect(scene.t, def.id).toBe(0);
      for (let i = 0; i < scene.bodies.length; i++) {
        const a = scene.bodies[i]!;
        expect(a.mass, `${def.id} ${a.id}`).toBeGreaterThan(0);
        expect(Math.hypot(...a.vel), `${def.id} ${a.id}`).toBeLessThan(0.5);
        for (let j = i + 1; j < scene.bodies.length; j++) {
          const b = scene.bodies[j]!;
          const d = Math.hypot(a.pos[0] - b.pos[0], a.pos[1] - b.pos[1], a.pos[2] - b.pos[2]);
          expect(d, `${def.id}: ${a.id} and ${b.id}`).toBeGreaterThan(1.5 * (reach(a) + reach(b)));
        }
      }
    }
  });

  it('each start with the camera outside the body it looks at and looking at it', () => {
    for (const def of scenarios) {
      const scene = def.build();
      const camera = scene.camera!;
      const target = scene.bodies.find((b) => b.id === camera.target)!;
      expect(camera.distance, def.id).toBeGreaterThan(3 * reach(target));
      // The orientation is a rotation: unit length, and the camera's three axes stay at right angles.
      expect(Math.hypot(...camera.orientation), def.id).toBeCloseTo(1, 12);
      const right = quatRotate(camera.orientation, [1, 0, 0]);
      const up = quatRotate(camera.orientation, [0, 1, 0]);
      const back = quatRotate(camera.orientation, [0, 0, 1]);
      expect(right[0] * up[0] + right[1] * up[1] + right[2] * up[2], def.id).toBeCloseTo(0, 12);
      expect(right[0] * back[0] + right[1] * back[1] + right[2] * back[2], def.id).toBeCloseTo(0, 12);
      // "Up" on the screen never points below the scene's x-y plane, and "right" lies in that plane.
      expect(up[2], def.id).toBeGreaterThan(-1e-12);
      expect(right[2], def.id).toBeCloseTo(0, 12);
    }
  });

  it('each have texts fit to show, a catalog section of the contract and a warp on the time bar\'s ladder', () => {
    for (const def of scenarios) {
      for (const text of [def.title, def.caption, def.blurb]) {
        expect(text.trim(), def.id).toBe(text);
        expect(text, def.id).not.toMatch(/[<>\n\t]|\*\*|undefined|NaN|\s{2}/);
      }
      expect(def.title.length, def.id).toBeGreaterThan(3);
      expect(def.title.length, def.id).toBeLessThanOrEqual(48);
      // Sentence case: a capital first, and the caption and blurb end as sentences.
      expect(def.title[0], def.id).toMatch(/[A-Z]/);
      expect(def.caption.length, def.id).toBeLessThanOrEqual(120);
      expect(def.caption, def.id).toMatch(/\.$/);
      expect(def.blurb.length, def.id).toBeGreaterThan(150);
      expect(def.blurb.length, def.id).toBeLessThanOrEqual(1500);
      expect(def.blurb, def.id).toMatch(/\.$/);
      expect(GROUPS, def.id).toContain(def.group);
      // Nothing here needs a plug-in system of the worker, except the two tidal disruption
      // events, which need the fluid's (T10 Rev 3).
      expect(def.needs, def.id).toEqual(def.knownHole === 'asassn-14li' || def.knownHole === 'at2018hyz' ? ['tde'] : []);
      expect(def.warp, def.id).toBeGreaterThanOrEqual(1e-6);
      expect(def.warp, def.id).toBeLessThanOrEqual(1e9);
      expect(['1', '2', '5'], def.id).toContain(def.warp.toExponential().charAt(0));
      expect(def.warp.toExponential().length, def.id).toBeLessThanOrEqual(5);
    }
  });

  it('are in a steady order: build first, then the known holes in the table\'s order, then the set pieces', () => {
    const sorted = [...scenarios].sort((a, b) => a.order - b.order);
    expect(sorted[0]!.id).toBe('build-your-own');
    expect(sorted.slice(1, 1 + KNOWN_HOLES.length).map((s) => s.knownHole)).toEqual(KNOWN_HOLES.map((h) => h.id));
    expect(new Set(scenarios.map((s) => s.order)).size).toBe(scenarios.length);
  });
});

describe('build your own', () => {
  it('is one hole of ten solar masses with no spin and a thin disk, slowed so that a close orbit can be followed', () => {
    const scene = buildYourOwn();
    // A disk since the QA rev (2026-12-05): alone on the sky the hole showed a first-time visitor only black.
    expect(scene.bodies).toEqual([{ id: 'hole', kind: 'blackhole', name: 'Black hole', mass: 10, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0], disk: OWN_DISK }]);
    // QA rev 2: a stellar hole's colours for its spin of 0 (known.ts's displayKelvinFor; 9,100 K).
    expect(OWN_DISK).toEqual({ mdot: 0.1, outer: 40, displayKelvin: 9100 });
    // Framed as the known holes with a disk are, three disk radii out, 75 degrees off the axis,
    // looking through the star clouds of Sagittarius as the blurb says.
    expect(scene.camera!.distance).toBe(3 * 40 * OWN_HOLE_MASS);
    const back = quatRotate(scene.camera!.orientation, [0, 0, 1]);
    expect(Math.acos(back[2]) / DEG).toBeCloseTo(OWN_VIEW_DEG, 9);
    const sgr = SKY_FIELDS[0]!;
    const off = Math.acos(-(back[0] * sgr.sim[0] + back[1] * sgr.sim[1] + back[2] * sgr.sim[2])) / DEG;
    expect(off).toBeLessThan(FIELD_REACH / DEG);
    expect(scenarios.find((s) => s.id === 'build-your-own')!.blurb).toContain('through the star clouds of Sagittarius');
    expect(OWN_HOLE_MASS).toBe(10);
    // The blurb's numbers. An orbit ten gravitational radii out (Kepler's third law, close
    // enough for "about") takes about a hundredth of a second; the hole is about 59 km across.
    const period = orbitalPeriod(10 * OWN_HOLE_MASS, OWN_HOLE_MASS) * SIM_TIME_S;
    expect(period).toBeGreaterThan(0.009);
    expect(period).toBeLessThan(0.011);
    expect(scenarios.find((s) => s.id === 'build-your-own')!.warp).toBe(1e-3);
    expect((4 * OWN_HOLE_MASS * SIM_LENGTH_M) / 1e3).toBeCloseTo(59.07, 1);
  });
});
