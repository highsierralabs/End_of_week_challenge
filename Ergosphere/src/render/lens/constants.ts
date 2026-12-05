// The numbers the lens pass is tuned by (plan T04): how far from the holes rays are marched,
// how long a step is, where a ray counts as lost to a hole, and how bright the disk is drawn.
//
// The one thing to know before changing anything: these are read three times, by the shader
// (lens.glsl.ts interpolates them into its text), by the Float64 mirror of the shader's ray
// logic (march.ts) and by the uniform set-up (setup.ts). The tests compare the mirror with the
// Kerr module's reference tracer, so a change here is checked there; the plan's decision log
// says how each value was chosen and what it was measured to give.

export const LENS = {
  /**
   * Rays are marched inside a sphere of this many total hole masses (plus the spread of the
   * holes) about the holes' centre. Outside it a ray's path is a straight line in Kerr-Schild
   * coordinates to about 1e-4 radians, so the camera's ray is carried to the sphere in one go
   * and a leaving ray is finished in closed form.
   */
  zoneM: 150,
  /**
   * Step length in units of the nearest hole's mass while a ray traced backwards approaches the
   * hole: `stepK * (r / M)^stepPower`.
   */
  stepK: 0.2,
  stepPower: 1,
  /** The same while it moves away, where its path in these coordinates is nearly straight. */
  stepKOut: 0.2,
  stepPowerOut: 1.3,
  /** No step is longer than this fraction of the distance to the nearest hole. */
  stepFarMax: 0.5,
  /** Steps of a ray that started below the capture radius and has not yet risen above it are this fraction of the usual length. */
  stepInside: 0.3,
  /** No step is shorter than this many M, so a ray inside a horizon cannot stall at the ring. */
  stepMinM: 0.02,
  /**
   * The capture radius is this fraction of the way from the horizon to the smallest photon
   * orbit. A ray from outside is lost once it is inside it, and any ray moving inwards below
   * it is lost: no ray that dips below that orbit comes out again.
   */
  captureFraction: 0.9,
  /** A momentum that has grown by this factor belongs to a ray creeping along a horizon. */
  momentumCap: 1e4,
  /**
   * Third coefficient of the weak-field bending series, alpha = 4u + (15 pi/4) u^2 + (128/3) u^3
   * with u = M/b (Keeton and Petters 2005, arXiv:gr-qc/0511019, eqs 24 and 25, as quoted beside
   * the Kerr module's `weakDeflection`, which stops at the second term).
   */
  bendThird: 128 / 3,
  /** The shortcut's result is blended into marched rays over the last fraction of the far limit. */
  blendBand: 0.25,
  /** A hole whose shadow is narrower than this many lens pixels is not marched. */
  skipPixels: 0.5,
  /** Scene radiance of the hottest ring of the brightest disk, seen without any shift. */
  peakRadiance: 4,
  /** The disk's outer edge fades over this fraction of its outer radius. */
  diskEdgeFade: 0.03,
  /**
   * Every ray that passes within this many outer radii of a disk's hole is marched, and the
   * march zone reaches this far, so that no ray meets a disk on a straight piece of its path.
   */
  diskReach: 1.15,
  /** Constant bound of the shader's step loop; the budget's step cap is a uniform below it. */
  maxStepsBound: 400,
  /**
   * A ray whose straight line passes within this many total hole masses of a nearby body's
   * surface is marched. Light at the far limit is pulled about 2 M sideways on its way in.
   */
  spherePadM: 4,
  /** The disk's decorative pattern starts over after this many M of the hole's time. */
  patternPeriodM: 400,
} as const;

/** The debug pictures the lens shader can draw in place of the image (dev page, plan T04). */
export const LENS_DEBUG_VIEWS = ['off', 'steps', 'redshift', 'distance', 'branch', 'nan', 'direction', 'grid'] as const;
export type LensDebugView = (typeof LENS_DEBUG_VIEWS)[number];

/** What became of a ray, as the shader's `direction` debug view and the mirror both number it. */
export const LENS_OUTCOME = { sky: 0, captured: 1, disk: 2, sphere: 3, exhausted: 4 } as const;
export type LensOutcome = keyof typeof LENS_OUTCOME;
