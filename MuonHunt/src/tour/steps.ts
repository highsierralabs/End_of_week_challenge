// The script of the guided tour: what is said, where the camera goes, and what the real game is
// asked to show at each stop. Plain data; src/tour/logic.ts and controller.ts act on it.
//
// Every number in a caption comes from the game's own model and is checked by tests/tour/claims.test.ts:
//   - about 0.86 muons per square centimeter per minute above 1 GeV/c at the block's altitude
//     (1539 m), from src/physics horizontalFlux, so "about one a minute";
//   - 40 m x 40 m roof: 1600 m2 x 143 muons per m2 per second, "more than 200,000 a second";
//   - 1 in 15 of the muons a telescope can count survive 30 m of limestone straight up, and about
//     1 in 150 survive 100 m (src/pages/skydata survivalAt at 1539 m, limestone 2.2 g/cm3);
//   - the room of level 1 is 18 m up, and level 1's goal says so.
import type { ImageMode, Vec3 } from '../contracts';

/** The level the tour runs on, the pad its telescope stands on, and the height the old drawings
 *  give for the room (the goal text of that level). */
export const TOUR_LEVEL = 'test-block';
export const TOUR_PAD = 'trench-mid';
export const TOUR_ROOM_HEIGHT_M = 18;
export const TOUR_MARKER_RADIUS_M = 2;

/** `patch` is the place where the strongest line of sight of the radiograph crosses the height of
 *  the old drawings, and `beam` the middle of the line between the telescope and the patch: both are
 *  found while the tour runs, from the real counts. */
export interface TourPose {
  target: Vec3 | 'patch' | 'beam';
  distance: number;
  /** degrees from +x towards +z, as in SiteDef.view */
  azimuthDeg: number;
  elevationDeg: number;
}

/** How the camera keeps moving after it has arrived, so no frame is ever still. */
export interface Drift {
  azimuthDegPerS: number;
  elevationDegPerS: number;
  /** fraction of the distance per second; negative moves closer */
  dollyPerS: number;
}

export interface Shot {
  /** where the camera is when the stop begins its hold (on a wide screen) */
  pose: TourPose;
  drift: Drift;
  /** seconds the camera takes to get there from wherever it is */
  travelS: number;
  /** changes for a narrow, tall window, where the scene is stood back from further anyway */
  compact?: Partial<TourPose>;
  /** only the first stop: where the camera starts, if not where the last one left it */
  from?: Partial<TourPose>;
}

/** What the real game should be showing. Every field is absolute: a stop does not depend on the
 *  stop before it, so the visitor can step back and forth. */
export interface Want {
  /** the telescope stands on its pad */
  telescope: boolean;
  /** days the telescope has counted (0 = none yet) */
  days: number;
  imageMode: ImageMode;
  /** the sight lines are drawn in the 3D view */
  beams: boolean;
  /** the marker stands on the patch */
  marker: boolean;
  /** the stone is open on the hidden room */
  open: boolean;
}

/** A change made a little way into a stop. */
export interface Beat {
  atS: number;
  want: Partial<Want>;
}

export interface TourStep {
  id: string;
  title: string;
  /** two sentences at most */
  text: string;
  shot: Shot;
  want: Want;
  beats?: readonly Beat[];
  /** seconds the stop lasts when left to play (reading time plus time to watch) */
  holdS: number;
  /** which part of the interface is shown over the scene */
  spot: 'none' | 'radiograph';
  /** a live line under the words */
  chip?: 'counts' | 'marker';
}

const NBSP = String.fromCharCode(160);

/** "1 in 15" and "30 m" are kept from breaking across two lines */
const nb = (text: string): string => text.replace(/(\d+) (in|m) (\d+)/g, `$1${NBSP}$2${NBSP}$3`).replace(/(\d+) m\b/g, `$1${NBSP}m`);

export const NONE: Want = { telescope: false, days: 0, imageMode: 'sigma', beams: false, marker: false, open: false };

const still = (az: number, dolly = -0.006, el = 0): Drift => ({ azimuthDegPerS: az, elevationDegPerS: el, dollyPerS: dolly });

const SCRIPT: readonly TourStep[] = [
  {
    id: 'sky',
    title: 'Rain from space',
    text: 'Cosmic rays from space hit the top of the air and spray out new particles. The muons among them keep going all the way down, and on into the ground.',
    shot: {
      pose: { target: [0, 48, 0], distance: 95, azimuthDeg: 15, elevationDeg: -20 },
      from: { target: [0, 52, 0], distance: 108, azimuthDeg: 6, elevationDeg: -30 },
      drift: still(1.0, -0.005, 1.5),
      travelS: 3.4,
      compact: { target: [0, 42, 0], distance: 85 },
    },
    want: NONE,
    holdS: 8,
    spot: 'none',
  },
  {
    id: 'rate',
    title: 'Falling through everything',
    text: "About one muon a minute goes through each square centimeter. Over this block's roof that is more than 200,000 a second; the picture draws only a few.",
    shot: {
      pose: { target: [0, 22, 0], distance: 125, azimuthDeg: 28, elevationDeg: 5 },
      drift: still(1.6, -0.008, 0.25),
      travelS: 3.6,
    },
    want: NONE,
    holdS: 9,
    spot: 'none',
  },
  {
    id: 'rock',
    title: 'Rock stops some',
    text: 'The more rock in the way, the fewer muons get through. Straight up, 30 m of this stone lets about 1 in 15 pass, and 100 m about 1 in 150.',
    shot: {
      pose: { target: [0, 15, 0], distance: 84, azimuthDeg: 70, elevationDeg: 9 },
      drift: still(1.9, -0.012, 0.3),
      travelS: 3.6,
    },
    want: NONE,
    holdS: 9,
    spot: 'none',
  },
  {
    id: 'block',
    title: 'The test block',
    text: 'This limestone block is 40 m wide and 30 m high, with a trench under it. Somewhere inside is a hidden room, and the muons will tell us where.',
    shot: {
      pose: { target: [0, 15, 0], distance: 95, azimuthDeg: 125, elevationDeg: 24 },
      drift: still(2.2, -0.008),
      travelS: 3.6,
    },
    want: NONE,
    holdS: 8,
    spot: 'none',
  },
  {
    id: 'telescope',
    title: 'A muon telescope',
    text: 'In the trench stands a telescope: two flat plates. A muon that crosses both leaves a direction, and the telescope notes it.',
    shot: {
      pose: { target: [0, 1.6, 0], distance: 17, azimuthDeg: 70, elevationDeg: 14 },
      drift: still(2.0, -0.012),
      travelS: 4.2,
      compact: { distance: 12 },
    },
    want: NONE,
    beats: [{ atS: 1.9, want: { telescope: true } }],
    holdS: 8,
    spot: 'none',
  },
  {
    id: 'day',
    title: 'Count for a day',
    text: 'Each muon lights one square, by the direction it came from. The picture fills in as they arrive.',
    shot: {
      pose: { target: [0, 11, 0], distance: 82, azimuthDeg: 76, elevationDeg: 16 },
      drift: still(2.2, -0.009),
      travelS: 4.0,
    },
    want: { ...NONE, telescope: true, imageMode: 'counts' },
    beats: [{ atS: 1.6, want: { days: 1 } }],
    holdS: 8.5,
    spot: 'radiograph',
    chip: 'counts',
  },
  {
    id: 'week',
    title: 'Count for a week',
    text: 'Now compare with what solid stone would give. After a week, one patch stands far above ordinary chance.',
    shot: {
      pose: { target: [0, 12, 0], distance: 88, azimuthDeg: 40, elevationDeg: 16 },
      drift: still(2.4, -0.009),
      travelS: 3.8,
    },
    want: { ...NONE, telescope: true, days: 1, imageMode: 'counts' },
    beats: [{ atS: 0.9, want: { days: 7, imageMode: 'sigma' } }],
    holdS: 9.5,
    spot: 'radiograph',
    chip: 'counts',
  },
  {
    id: 'cyan',
    title: 'What cyan means',
    text: 'Cyan means more muons than solid stone would give, so less rock that way: something emptier. Magenta would mean fewer muons, so something denser.',
    shot: {
      pose: { target: [0, 13, 0], distance: 100, azimuthDeg: 105, elevationDeg: 18 },
      drift: still(2.6, -0.012),
      travelS: 3.8,
    },
    want: { ...NONE, telescope: true, days: 7, imageMode: 'sigma' },
    holdS: 9,
    spot: 'radiograph',
    chip: 'counts',
  },
  {
    id: 'line',
    title: 'A line of sight',
    text: 'The patch is a direction: a line of sight from the telescope to something hollow. A second telescope elsewhere would cross that line, and where they cross is the distance.',
    shot: {
      pose: { target: 'beam', distance: 66, azimuthDeg: 62, elevationDeg: 12 },
      drift: still(2.0, -0.01, 0.2),
      travelS: 4.0,
    },
    want: { ...NONE, telescope: true, days: 7, imageMode: 'sigma', beams: true },
    holdS: 10,
    spot: 'radiograph',
  },
  {
    id: 'dig',
    title: 'Mark it, then dig',
    text: 'Put the marker on the line, 18 m up as the old drawings say, then dig. The stone opens on a room, where the muons pointed.',
    shot: {
      pose: { target: 'patch', distance: 36, azimuthDeg: 150, elevationDeg: 22 },
      drift: still(2.2, -0.008),
      travelS: 4.0,
    },
    want: { ...NONE, telescope: true, days: 7, imageMode: 'sigma', beams: true, marker: true },
    beats: [{ atS: 4.8, want: { open: true } }],
    holdS: 11,
    spot: 'radiograph',
    chip: 'marker',
  },
  {
    id: 'turn',
    title: 'Your turn',
    text: 'The level is fresh again: place the telescope, count, and find the room yourself. The block and its room are invented for the game.',
    shot: {
      // the level's own opening view: the camera pulls back to where play starts
      pose: { target: [0, 13, 0], distance: 95, azimuthDeg: 55, elevationDeg: 22 },
      drift: still(0.8, 0),
      travelS: 4.0,
    },
    want: NONE,
    holdS: 0,
    spot: 'none',
  },
];

export const STEPS: readonly TourStep[] = SCRIPT.map((s) => ({ ...s, text: nb(s.text) }));

/** The want a stop settles on once its beats have all happened. */
export function finalWant(step: TourStep): Want {
  let want = { ...step.want };
  for (const beat of step.beats ?? []) want = { ...want, ...beat.want };
  return want;
}

/** Seconds of the whole tour when left to play, not counting the opening and closing fades. */
export function totalSeconds(steps: readonly TourStep[] = STEPS): number {
  return steps.reduce((sum, s) => sum + s.holdS, 0);
}
