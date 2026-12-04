// The shape of a ready-made scene in the catalog. FROZEN: a change here is a contract change
// request recorded in plans/T00-foundation.md.
//
// The one thing to know before changing anything: a scenario is a function, not stored JSON, so
// it is built from the data and the orbit helpers as they are today. `build` must be pure: the
// same call gives the same scene, and it must pass `validateScene` with no repairs.
import { type Scene } from './scene';

export interface ScenarioDef {
  readonly id: string;
  readonly title: string;
  /** One line under the title. */
  readonly caption: string;
  /** A paragraph in the visitor's words: what will happen and what to look for. */
  readonly blurb: string;
  /** Catalog section: 'known', 'solar-system', 'orbits', 'ship', 'disruption', 'merger', 'build'. */
  readonly group: string;
  readonly order: number;
  /** Ids of worker systems this needs ('tde', 'merger', 'probe', ...). The catalog hides it until all are present. */
  readonly needs: readonly string[];
  /** Simulation seconds per wall second to start at. */
  readonly warp: number;
  /** Id of the known black hole it shows, if it is one (data), so the catalog can show its sourced values. */
  readonly knownHole?: string;
  build(): Scene;
}
