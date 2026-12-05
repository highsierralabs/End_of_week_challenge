// Tests of opening from the catalog (plan T18): the plain scene of a known hole holds exactly
// the data's mass and spin and is a valid scene; a scenario is used when one is available and
// only then; scenarios whose systems are missing are hidden; the scene list works when empty.
import { describe, expect, it } from 'vitest';
import { SPIN_MAX } from '../../../src/contracts/physics';
import { type ScenarioDef } from '../../../src/contracts/scenario';
import { type Scene, emptyScene, validateScene } from '../../../src/contracts/scene';
import { KNOWN_HOLES } from '../../../src/data/blackholes';
import { inSimUnits } from '../../../src/data/types';
import { OWN_HOLE_MASS, type OpenServices, availableScenarios, blankScene, fallbackCaption, openHole, openOwn, sceneOfHole, scenarioForHole } from '../../../src/ui/catalog/open';
import { groupScenarios } from '../../../src/ui/catalog/scenario-list';

function scenario(id: string, group: string, extra: Partial<ScenarioDef> = {}): ScenarioDef {
  return { id, title: `Title of ${id}`, caption: 'A line.', blurb: 'A paragraph.', group, order: 0, needs: [], warp: 1, build: () => emptyScene(id), ...extra };
}

/** Services that write down what they were asked to do. */
function recorder(present: readonly string[] = []) {
  const log: { opened: string[]; loaded: Scene[]; captions: string[] } = { opened: [], loaded: [], captions: [] };
  const app: OpenServices = {
    openScenario: (id) => { log.opened.push(id); },
    loadScene: (scene) => { log.loaded.push(scene); },
    caption: (text) => { log.captions.push(text); },
    has: (id) => present.includes(id),
  };
  return { app, log };
}

describe('the plain scene of a known hole', () => {
  it.each(KNOWN_HOLES.map((h) => [h.name, h] as const))('%s: a valid scene with the data’s mass and spin and nothing more', (_name, hole) => {
    const scene = sceneOfHole(hole);
    const checked = validateScene(scene);
    expect(checked.usable).toBe(true);
    expect(checked.repairs).toEqual([]);
    expect(checked.scene).toEqual(scene);
    expect(scene.bodies).toHaveLength(1);
    const body = scene.bodies[0]!;
    expect(body.kind).toBe('blackhole');
    expect(body.mass).toBe(inSimUnits(hole.mass));
    expect(scene.focus).toBe(body.id);
    if (body.kind !== 'blackhole') return;
    expect(body.disk).toBeNull();
    // A spin nobody measured is not made up: the hole starts with none.
    expect(body.chi).toEqual([0, 0, hole.spin ? Math.min(hole.spin.value, SPIN_MAX) : 0]);
  });

  it('says in the caption what was done about the spin', () => {
    const byId = (id: string) => KNOWN_HOLES.find((h) => h.id === id)!;
    expect(fallbackCaption(byId('sgr-a-star'))).toMatch(/spin is not measured, so it starts with none/);
    expect(fallbackCaption(byId('grs-1915-105'))).toMatch(/measured mass and spin/);
    // Cygnus X-1's lower limit is above the simulation's cap.
    expect(byId('cygnus-x-1').spin!.value).toBeGreaterThan(SPIN_MAX);
    expect(fallbackCaption(byId('cygnus-x-1'))).toContain(String(SPIN_MAX));
  });

  it('builds a valid blank scene for "Build your own"', () => {
    const checked = validateScene(blankScene());
    expect(checked.repairs).toEqual([]);
    expect(checked.scene.bodies[0]!.mass).toBe(OWN_HOLE_MASS);
  });
});

describe('opening', () => {
  const sgr = KNOWN_HOLES.find((h) => h.id === 'sgr-a-star')!;

  it('loads the plain scene when there is no scenario at all', () => {
    const { app, log } = recorder();
    expect(openHole(app, sgr, [])).toBe('scene');
    expect(log.opened).toEqual([]);
    expect(log.loaded).toEqual([sceneOfHole(sgr)]);
    expect(log.captions).toHaveLength(1);
    expect(log.captions[0]).toContain('Sagittarius A*');
  });

  it('opens the hole’s scenario once one is registered', () => {
    const { app, log } = recorder();
    const list = [scenario('s-stars', 'orbits', { knownHole: 'sgr-a-star' }), scenario('known-sgr', 'known', { knownHole: 'sgr-a-star' })];
    expect(openHole(app, sgr, list)).toBe('scenario');
    expect(log.opened).toEqual(['known-sgr']);
    expect(log.loaded).toEqual([]);
  });

  it('falls back to the plain scene while the scenario’s systems are missing', () => {
    const list = [scenario('known-sgr', 'known', { knownHole: 'sgr-a-star', needs: ['probe'] })];
    const without = recorder();
    expect(openHole(without.app, sgr, list)).toBe('scene');
    const withProbe = recorder(['probe']);
    expect(openHole(withProbe.app, sgr, list)).toBe('scenario');
  });

  it('opens "Build your own" from a scenario of the build group, else from the blank scene', () => {
    const none = recorder();
    expect(openOwn(none.app, [])).toBe('scene');
    expect(none.log.loaded).toEqual([blankScene()]);
    expect(none.log.captions[0]).toContain(String(OWN_HOLE_MASS));
    const some = recorder();
    expect(openOwn(some.app, [scenario('blank', 'build')])).toBe('scenario');
    expect(some.log.opened).toEqual(['blank']);
  });
});

describe('the list of scenes', () => {
  const ids = KNOWN_HOLES.map((h) => h.id);

  it('is empty, without error, when no scenario exists', () => {
    expect(availableScenarios([], () => true)).toEqual([]);
    expect(groupScenarios([], ids)).toEqual([]);
    expect(scenarioForHole('sgr-a-star', [])).toBeNull();
  });

  it('opens a catalogued merger on the merger, before a scene of its remnant (Rev 3)', () => {
    const list = [scenario('gw-remnant', 'known', { knownHole: 'gw150914' }), scenario('gw150914', 'merger', { knownHole: 'gw150914' })];
    expect(scenarioForHole('gw150914', list)?.id).toBe('gw150914');
    expect(scenarioForHole('gw150914', [list[0]!])?.id).toBe('gw-remnant');
  });

  it('hides a scenario until every system it needs is present', () => {
    const list = [scenario('a', 'orbits'), scenario('b', 'disruption', { needs: ['tde'] }), scenario('c', 'merger', { needs: ['merger', 'gw'] })];
    expect(availableScenarios(list, () => false).map((s) => s.id)).toEqual(['a']);
    expect(availableScenarios(list, (id) => id === 'tde' || id === 'merger').map((s) => s.id)).toEqual(['a', 'b']);
    expect(availableScenarios(list, () => true).map((s) => s.id)).toEqual(['a', 'b', 'c']);
  });

  it('groups what is left under plain headings, in the contract’s order', () => {
    const list = [
      scenario('known-sgr', 'known', { knownHole: 'sgr-a-star' }),
      scenario('known-other', 'known', { knownHole: 'not-in-the-data' }),
      scenario('blank', 'build'),
      scenario('blank-two', 'build'),
      scenario('intruder', 'solar-system'),
      scenario('s-stars', 'orbits', { knownHole: 'sgr-a-star' }),
      scenario('odd', 'my-new_group'),
    ];
    const groups = groupScenarios(list, ids);
    expect(groups.map((g) => [g.title, g.scenarios.map((s) => s.id)])).toEqual([
      ['More known black holes', ['known-other']],
      ['The solar system', ['intruder']],
      ['Orbits', ['s-stars']],
      ['Start from scratch', ['blank-two']],
      ['My new group', ['odd']],
    ]);
  });

  it('filters scenes by the same search as the holes', () => {
    const list = [scenario('intruder', 'solar-system', { title: 'An intruder' }), scenario('s-stars', 'orbits', { title: 'The S stars' })];
    expect(groupScenarios(list, ids, 's stars').flatMap((g) => g.scenarios.map((s) => s.id))).toEqual(['s-stars']);
    expect(groupScenarios(list, ids, 'zzz')).toEqual([]);
  });
});
