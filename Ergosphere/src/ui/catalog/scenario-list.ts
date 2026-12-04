// The list of ready-made scenes in the catalog (plan T18): the registered scenarios, less the
// ones a hole's card already opens and the one behind "Build your own", grouped under plain
// headings and filtered by the search. Pure.
//
// The one thing to know before changing anything: this file must not be called scenarios.ts.
// The registry loads every file of that name as a list of scenarios (src/registry/scenarios.ts)
// and would throw on this one. The catalog works with no scenario at all: every function here
// returns an empty list for an empty one, and the list fills by itself as plans add scenarios.
import { type ScenarioDef } from '../../contracts/scenario';
import { matchesNames } from './cards';
import { scenarioForHole } from './open';

export interface ScenarioGroup {
  readonly id: string;
  readonly title: string;
  readonly scenarios: readonly ScenarioDef[];
}

/** The groups of the scenario contract in the order a visitor meets them, with their headings. */
const GROUP_TITLES: readonly (readonly [string, string])[] = [
  ['known', 'More known black holes'],
  ['solar-system', 'The solar system'],
  ['orbits', 'Orbits'],
  ['ship', 'Fly a ship'],
  ['disruption', 'Stars torn apart'],
  ['merger', 'Merging pairs'],
  ['build', 'Start from scratch'],
];

/** A heading for a group the contract does not name: its id with a capital. */
function titleOf(group: string): string {
  const known = GROUP_TITLES.find(([id]) => id === group);
  if (known) return known[1];
  const words = group.replace(/[-_]+/g, ' ').trim();
  return words ? words[0]!.toUpperCase() + words.slice(1) : 'Other scenes';
}

/**
 * The scenarios to list, grouped. `available` is already filtered by `needs`. Left out: the
 * scenario each known hole's card opens, and the first 'build' scenario, which the button at
 * the top of the catalog opens.
 */
export function groupScenarios(available: readonly ScenarioDef[], holeIds: readonly string[], query = ''): ScenarioGroup[] {
  const onCards = new Set(holeIds.map((id) => scenarioForHole(id, available)?.id).filter((id): id is string => id !== undefined));
  const own = available.find((s) => s.group === 'build')?.id;
  const listed = available.filter((s) => !onCards.has(s.id) && s.id !== own && matchesNames([s.title], query));
  const order = [...GROUP_TITLES.map(([id]) => id), ...listed.map((s) => s.group)].filter((g, i, all) => all.indexOf(g) === i);
  return order
    .map((id) => ({ id, title: titleOf(id), scenarios: listed.filter((s) => s.group === id) }))
    .filter((g) => g.scenarios.length > 0);
}
