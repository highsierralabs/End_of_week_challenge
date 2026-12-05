// What a visit starts with (plan T14): which scene opens when there is no link and no last
// session, and how far back the camera stands when a ready-made scene opens in a tall window.
// Pure.
//
// The one thing to know before changing anything: a scenario's camera (plan T10) is composed
// for a wide picture, and the field of view is fixed top to bottom, so in a tall window the
// sides of that picture are simply cut off: on a phone held upright a disk fills the width and
// its ends are lost. Standing farther back by the factor below gives the same width of scene.
// It is applied only when a scenario opens, never to a pose a visitor chose (a link, a file,
// the last session), which must come back exactly as it was left.
import { type Vec3 } from '../contracts/math';
import { type CameraPose, type Scene } from '../contracts/scene';
import { FOV_DEFAULT, cleanPose } from '../camera/pose';
import { quatLooking } from '../camera/quat';

/** The picture shape scenarios are composed for, width over height. */
export const COMPOSED_ASPECT = 1.5;
/** The most the camera is moved back by, however narrow the window. */
export const MAX_PULL_BACK = 2.4;

/** The factor to multiply a scenario's camera distance by in a window of this shape (width over height). */
export function pullBackFor(aspect: number): number {
  if (!Number.isFinite(aspect) || aspect <= 0 || aspect >= COMPOSED_ASPECT) return 1;
  return Math.min(MAX_PULL_BACK, COMPOSED_ASPECT / aspect);
}

/**
 * The scene a first visit opens. TON 618 is drawn with a disk whose accretion rate is published
 * (plan T09's table), around a hole given the catalog's stand-in spin of one half, seen from 70
 * degrees off the spin axis: the shadow, the far side of the disk lifted over it by the bent
 * light, and the brighter approaching side are all in the first picture. Chosen by looking at
 * every known hole's opening view on 2026-12-04 (plan T14's decision log).
 */
export const FIRST_SCENARIO = 'known-ton-618';
/** Tried in turn when `FIRST_SCENARIO` is not in the build. */
const FALLBACK_SCENARIOS = ['known-sgr-a-star', 'known-m87-star'];

/** The scenario a visit with no link and no last session opens, from those the build has; null when it has none. */
export function firstScenarioId(available: readonly { readonly id: string }[]): string | null {
  return [FIRST_SCENARIO, ...FALLBACK_SCENARIOS].find((s) => available.some((d) => d.id === s)) ?? available[0]?.id ?? null;
}

/**
 * The first visit's own view of the first scene (Rev 3, from the lens builder's look at TON 618):
 * 80 degrees from the spin axis and about 72 M out (0.6 of the scenario's 120 M), with the disk's
 * bright approaching side on the RIGHT of the picture, because on a wide window the catalog
 * covers the left. Which side approaches depends only on where the spin axis points in the
 * picture, not on the azimuth (measured 2026-12-05: the left third was twice as bright as the
 * right from four azimuths and both sides of the disk with the spin up). So the camera stands
 * 10 degrees from the disk's plane on the side away from the spin, with that side up: the
 * picture looks like the usual one from just above a disk, with the spin pointing down in it.
 */
export const FIRST_VIEW = {
  /** Angle from the spin axis, radians. */
  inclination: (80 * Math.PI) / 180,
  /** Distance in gravitational radii of the hole. */
  distanceM: 72,
  /** Around the axis, radians; the scenario's own azimuth (it looks from -y). */
  azimuth: -Math.PI / 2,
} as const;

/**
 * The camera of the first visit for `scene`: looking at its heaviest black hole as `FIRST_VIEW`
 * says. Null when the scene has no hole or the hole's spin does not point along +z or -z (the
 * view is defined against the scene's z axis), and then the scenario's own camera stands.
 */
export function firstViewPose(scene: Scene, fovY?: number): CameraPose | null {
  let hole: Extract<Scene['bodies'][number], { kind: 'blackhole' }> | null = null;
  for (const b of scene.bodies) if (b.kind === 'blackhole' && (!hole || b.mass > hole.mass)) hole = b;
  if (!hole || !(hole.mass > 0)) return null;
  const chi: Vec3 = hole.chi;
  const size = Math.hypot(chi[0], chi[1], chi[2]);
  if (size > 0 && Math.hypot(chi[0], chi[1]) > 1e-6 * size) return null;
  // The side of the disk away from the spin (with no spin, below the scene's xy plane).
  const away = size > 0 && chi[2] < 0 ? 1 : -1;
  const elevation = away * (Math.PI / 2 - FIRST_VIEW.inclination);
  const ce = Math.cos(elevation);
  const back: Vec3 = [ce * Math.cos(FIRST_VIEW.azimuth), ce * Math.sin(FIRST_VIEW.azimuth), Math.sin(elevation)];
  return cleanPose({
    rig: 'orbit',
    target: hole.id,
    offset: [0, 0, 0],
    distance: FIRST_VIEW.distanceM * hole.mass,
    orientation: quatLooking(back, [0, 0, away]),
    fovY: fovY ?? FOV_DEFAULT,
  });
}
