// The scene the tour builds for itself (plan T29): a black hole alone, for the stops about the
// horizon and the disk, which the tour then feeds and spins up stop by stop. Everything else the
// tour shows is a registered scenario, opened as the catalog would open it.
//
// The one thing to know before changing anything: the builder is pure and its scene must pass
// `validateScene` with no repairs (tests/tour/scenes.test.ts), because the tour loads it through
// the same door as a share link. The number a caption quotes (a horizon of about 30 km) follows
// from HOLE_MASS and is checked by the tests, so change both together.
import { SPIN_MAX, type DiskSpec } from '../contracts/physics';
import { type BlackHoleBody, type Scene } from '../contracts/scene';
import { DEG, defaultView, sceneOf, viewFrom, warpFor } from '../scenarios/helpers';
import { DISK_OUTER_M, LIGHT_KELVIN, displayKelvinFor } from '../scenarios/known';
import { type TourSceneId } from './types';

/** The lone hole: ten solar masses, so its horizon is about 30 km in radius (2 M, M = 1.477 km). */
export const HOLE_MASS = 10;
export const HOLE_ID = 'tour-hole';

/**
 * The disk the tour feeds it: a tenth of the Eddington rate, out to 40 M as in the catalog's
 * scenes, coloured as the catalog colours a stellar hole's disk of the same spin (plan T10's
 * `displayKelvinFor`, a display choice; see the note `scenes-known-holes`). The display temperature
 * follows the spin, so the stops that spin the hole up give it `TOUR_DISK_FAST` (QA rev 2: with one
 * temperature for both, the fast-spinning disk read brown).
 */
export const TOUR_DISK: DiskSpec = { mdot: 0.1, outer: DISK_OUTER_M, displayKelvin: displayKelvinFor(LIGHT_KELVIN.stellar, 0) };
/** The same disk round the hole spun up to `SPIN_MAX`. */
export const TOUR_DISK_FAST: DiskSpec = { ...TOUR_DISK, displayKelvin: displayKelvinFor(LIGHT_KELVIN.stellar, SPIN_MAX) };

/** A black hole of ten solar masses, alone, no spin, no disk, first seen from far off. */
export function buildLoneHole(): Scene {
  const h: BlackHoleBody = { id: HOLE_ID, kind: 'blackhole', name: 'A black hole', mass: HOLE_MASS, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0], disk: null };
  return sceneOf('A black hole', [h], HOLE_ID, viewFrom({ target: HOLE_ID, distance: 150 * HOLE_MASS, polar: 78 * DEG }), defaultView([h]));
}

/** The warp of the lone hole's stops: one turn of the innermost stable orbit (2 pi 6^1.5 M) in about eight seconds, so the disk is seen to turn. */
export const HOLE_WARP = warpFor(2 * Math.PI * Math.pow(6, 1.5) * HOLE_MASS, 8);

export interface TourScene {
  readonly build: () => Scene;
  /** Simulation seconds per wall second it starts at. */
  readonly warp: number;
  /** Id of the body whose spin and disk a stop's `hole` sets. */
  readonly holeId: string;
}

export const TOUR_SCENES: Readonly<Record<TourSceneId, TourScene>> = {
  hole: { build: buildLoneHole, warp: HOLE_WARP, holeId: HOLE_ID },
};
