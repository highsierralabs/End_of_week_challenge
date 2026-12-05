// Opening something from the catalog (plan T18): which scenario stands for a known hole, the
// plain scene used when no scenario does, and the blank scene behind "Build your own".
//
// The one thing to know before changing anything: the scenarios (plan T10) are the proper way
// to open a hole: they add its disk, its companion and a camera. The scenes built here are the
// fallback for a build that has no such scenario yet, and they add nothing the data does not
// give: the hole alone, at its measured mass, with its measured spin or none. The caption says
// which was done, so a placeholder spin is never passed off as a measurement.
import { SPIN_MAX } from '../../contracts/physics';
import { type ScenarioDef } from '../../contracts/scenario';
import { type Scene, emptyScene } from '../../contracts/scene';
import { type AppServices } from '../../contracts/ui';
import { type KnownHole, inSimUnits } from '../../data/types';
import { nameInSentence } from './cards';

/** The part of the services opening needs; the tests hand in a recorder. */
export type OpenServices = Pick<AppServices, 'openScenario' | 'loadScene' | 'caption' | 'has'>;

/** The scenarios whose worker systems are all present: the catalog hides the rest. */
export function availableScenarios(scenarios: readonly ScenarioDef[], has: (featureId: string) => boolean): ScenarioDef[] {
  return scenarios.filter((s) => s.needs.every((id) => has(id)));
}

/**
 * The scenario that shows this hole: Rev 3, first a 'merger' scenario that names it (a catalogued
 * merger opens on the merger itself, not on its remnant alone), else the first of the 'known'
 * group that names it. Null when there is none.
 */
export function scenarioForHole(holeId: string, available: readonly ScenarioDef[]): ScenarioDef | null {
  return available.find((s) => s.group === 'merger' && s.knownHole === holeId) ?? available.find((s) => s.group === 'known' && s.knownHole === holeId) ?? null;
}

/**
 * The hole alone, from the data: its measured mass, and its measured spin along +z, held to the
 * simulation's cap. A hole whose spin is not measured gets none. No disk, no companion.
 */
export function sceneOfHole(hole: KnownHole): Scene {
  const chi = hole.spin ? Math.min(Math.max(hole.spin.value, 0), SPIN_MAX) : 0;
  return {
    ...emptyScene(hole.name),
    bodies: [{ id: hole.id, kind: 'blackhole', name: hole.name, mass: inSimUnits(hole.mass), pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, chi], disk: null }],
    focus: hole.id,
  };
}

/** Mass of the hole "Build your own" starts from, in solar masses: the value plan T10 names for its blank scene. */
export const OWN_HOLE_MASS = 10;

/** One hole of `OWN_HOLE_MASS` with no spin and no disk, for a visitor to change. */
export function blankScene(): Scene {
  return {
    ...emptyScene('Your own black hole'),
    bodies: [{ id: 'hole', kind: 'blackhole', name: 'Black hole', mass: OWN_HOLE_MASS, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0], disk: null }],
    focus: 'hole',
  };
}

/** What the visitor is told after a hole was opened from the plain scene. */
export function fallbackCaption(hole: KnownHole): string {
  if (!hole.spin) return `Opened ${nameInSentence(hole.name)}: the hole alone. Its spin is not measured, so it starts with none.`;
  if (hole.spin.value > SPIN_MAX) return `Opened ${nameInSentence(hole.name)}: the hole alone, with its measured mass. Its spin is held at ${SPIN_MAX}, the most the simulation allows.`;
  return `Opened ${nameInSentence(hole.name)}: the hole alone, with its measured mass and spin.`;
}

/** Open a known hole: by its scenario when one is available, else as the plain scene. Says which was used. */
export function openHole(app: OpenServices, hole: KnownHole, scenarios: readonly ScenarioDef[]): 'scenario' | 'scene' {
  const scenario = scenarioForHole(hole.id, availableScenarios(scenarios, (id) => app.has(id)));
  if (scenario) {
    app.openScenario(scenario.id);
    app.caption(`Opened ${scenario.title}.`);
    return 'scenario';
  }
  app.loadScene(sceneOfHole(hole));
  app.caption(fallbackCaption(hole));
  return 'scene';
}

/** Open a scenario from the list. */
export function openScenario(app: OpenServices, scenario: ScenarioDef): void {
  app.openScenario(scenario.id);
  app.caption(`Opened ${scenario.title}.`);
}

/** "Build your own": the first available scenario of the 'build' group, else the blank scene. */
export function openOwn(app: OpenServices, scenarios: readonly ScenarioDef[]): 'scenario' | 'scene' {
  const scenario = availableScenarios(scenarios, (id) => app.has(id)).find((s) => s.group === 'build') ?? null;
  if (scenario) {
    openScenario(app, scenario);
    return 'scenario';
  }
  app.loadScene(blankScene());
  app.caption(`Started a scene with one black hole of ${OWN_HOLE_MASS} solar masses. Change anything.`);
  return 'scene';
}
