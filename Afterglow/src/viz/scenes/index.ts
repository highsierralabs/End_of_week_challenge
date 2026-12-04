// The list of visualizer scenes, in the order the studio offers them. Each entry makes a fresh
// scene object; `sources` lists its shader sources so tests can check them without a GPU.
//
// Before changing: ids are stored in songs and links as the chosen scene, so never rename one.

import { type VizScene } from '../../contracts';
import { POST_SOURCES } from '../post';
import { HORIZON_SOURCES, createHorizon } from './horizon';
import { LATTICE_SOURCES, createLattice } from './lattice';
import { SCOPE_SOURCES, createScope } from './scope';
import { TUNNEL_SOURCES, createTunnel } from './tunnel';

export interface SceneEntry {
  readonly id: string;
  readonly label: string;
  create(): VizScene;
  readonly sources: readonly string[];
}

export const SCENES: readonly SceneEntry[] = Object.freeze([
  { id: 'horizon', label: 'Horizon', create: createHorizon, sources: HORIZON_SOURCES },
  { id: 'scope', label: 'Scope', create: createScope, sources: SCOPE_SOURCES },
  { id: 'lattice', label: 'Lattice', create: createLattice, sources: LATTICE_SOURCES },
  { id: 'tunnel', label: 'Tunnel', create: createTunnel, sources: TUNNEL_SOURCES },
]);

/** Every shader source the visualizer compiles, scenes and post pass together. */
export const ALL_SOURCES: readonly string[] = [...POST_SOURCES, ...SCENES.flatMap((s) => s.sources)];
