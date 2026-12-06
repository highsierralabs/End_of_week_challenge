// The quality ladder (plan T04, follow-up 5): what each level of the frame-time governor changes.
// Level 0 is the picture as it was before there was a governor, on the build the page asked for
// (high on a desktop, low on a phone); every later level gives up a little more. Pure data.
export interface LevelParams {
  /** a word for the level, for people reading the numbers */
  name: string;
  /** the share of the device's pixel ratio the canvas is drawn at (the browser scales it up) */
  ratio: number;
  /** the scene drawn with multisampling (only where the build has it: the high build) */
  msaa: boolean;
  /** the bloom's size relative to the build's own: 1, 0.5, 0.25, or 0 for none */
  bloom: number;
  /** the 3D picture's march step as a multiple of the build's: 2 takes half the steps */
  steps: number;
  /** the share of falling streaks drawn */
  muons: number;
  /** taps of the structure's soft shadow on the sand, 12 as built */
  shadowTaps: number;
  /** ripples and fine grain on the sand */
  sandDetail: boolean;
  /** buffers of 8 bits a channel in place of half-float: lighter, but the sun and the glows clip at white */
  cheapFilm: boolean;
}

export const LEVELS: readonly LevelParams[] = [
  // as it was before there was a governor
  { name: 'full', ratio: 1, msaa: true, bloom: 1, steps: 1, muons: 1, shadowTaps: 12, sandDetail: true, cheapFilm: false },
  // the invisible savings: a bloom at half the size, half the steps in the 3D picture
  { name: 'light bloom', ratio: 1, msaa: true, bloom: 0.5, steps: 1.6, muons: 1, shadowTaps: 12, sandDetail: true, cheapFilm: false },
  // the biggest single saving, and the first the eye can find: edges are no longer smoothed by multisampling
  { name: 'no multisampling', ratio: 1, msaa: false, bloom: 0.5, steps: 1.6, muons: 1, shadowTaps: 12, sandDetail: true, cheapFilm: false },
  // fewer pixels, a smoother sand
  { name: 'scale 0.85', ratio: 0.85, msaa: false, bloom: 0.5, steps: 2, muons: 1, shadowTaps: 8, sandDetail: false, cheapFilm: false },
  // lighter buffers (the sun and the glows clip at white), a quarter-size bloom
  { name: 'scale 0.7', ratio: 0.7, msaa: false, bloom: 0.25, steps: 2.5, muons: 1, shadowTaps: 6, sandDetail: false, cheapFilm: true },
  // the floor: half the streaks, a hard shadow edge
  { name: 'scale 0.55', ratio: 0.55, msaa: false, bloom: 0.25, steps: 3, muons: 0.5, shadowTaps: 3, sandDetail: false, cheapFilm: true },
];

export const LEVEL_COUNT = LEVELS.length;
export const PHONE_START = 1;

/** what a frame costs at each level relative to level 0, measured on a software renderer at 1920x1080 (1028, 937, 455, 285, 168, 117 ms): the governor uses it to see how far to step down */
export const LEVEL_COST: readonly number[] = [1, 0.91, 0.44, 0.28, 0.16, 0.11];
