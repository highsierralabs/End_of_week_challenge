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
