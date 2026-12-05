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
  /**
   * True colour: scene radiance of the hottest ring of the brightest disk, seen without any
   * shift. The visible light of a disk this hot goes about as g T, so a disk spans only a few
   * times in brightness; at 0.5 (its bluest channel near the post pass's shoulder at 0.76) that
   * span shows. It was 4 until Rev 2, which drew a true-colour disk as one flat blue-white plate.
   */
  peakRadiance: 0.5,
  /**
   * The display view: scene radiance of a disk's brightest ring as seen from far away along its
   * axis, where the light is shifted by the gas's clock alone (g = 1/u^t, no Doppler). Each
   * disk's brightness scale is this over the largest flux g^4 of that view (`diskDisplayScale`).
   * The post pass's tone curve is linear to 0.76, then a shoulder. Measured at spin 0.5 from
   * 120 M: the beamed inner edge of the approaching side reaches 4.4 at 70 degrees and 5.3 at 85,
   * past the shoulder and near white, while the outer edge at 40 M is about a twentieth of the
   * face-on peak, on the linear part. Until Rev 2 the unshifted peak was drawn at 4 whatever the
   * spin: everything inside about 20 M sat on the shoulder (a flat saucer), and a disk round a
   * hole of spin 0.998, whose hottest ring is deep in the hole's pull, came out 16 times dimmer
   * face-on than one round a hole of spin 0.5.
   */
  faceOnRadiance: 0.5,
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
  /**
   * The disk's fine structure (plan T03 Rev 2) fades out where it is finer than a pixel. A ray
   * that crossed a hole's equatorial plane before it met the disk draws a demagnified image (the
   * one under the shadow, the thin rings near the photon ring): its pixel covers about this many
   * times more disk per earlier crossing, e^pi, the demagnification from one image to the next
   * for a hole without spin (the Lyapunov exponent gamma = pi of the photon orbit; Johnson et al.
   * 2020, Science Advances 6, eaaz1310; quoted from memory, not re-read for this). Only used to
   * fade texture, so a factor of two either way changes nothing that matters.
   */
  imageDemagnification: Math.exp(Math.PI),
  /**
   * Rev 9: a ray lost to a hole writes as its hit distance the near side of a sphere of this many
   * of the hole's masses about it, the radius of the shadow of a hole without spin, sqrt(27) M
   * (Bardeen 1973; the Kerr module's tests pin it). Trails and diagrams are drawn flat and tested
   * against that distance, so what lies within the sphere is hidden over the whole round shadow.
   * Until Rev 9 the distance was where the march gave up, about the hole's centre: everything in
   * front of the plane through the centre showed over the shadow, and the cut ends of the trails
   * and grid lines outlined a half disc with stair-steps (visitor QA, GW150914).
   */
  shadowSphereM: Math.sqrt(27),
  /** Rev 9: the most rays a lens pixel near the photon ring takes (the shader's constant bound). */
  ringSamplesBound: 4,
  /**
   * Rev 9: a ray that swept more than this angle round a hole (radians) without being lost passed
   * close to the photon orbit: straight past is pi, and the thin rings near the shadow's edge are
   * light bent by another half turn and more. Its pixel takes `ringSamplesBound` rays.
   */
  ringSweep: 1.25 * Math.PI,
} as const;

/**
 * Rev 9: rays per lens pixel near the photon ring, by tier. The phone's lens pixel is the
 * coarsest (its ring was drawn as dots, visitor QA); every tier gets the four because the pixels
 * that take them are a thin band round the shadow.
 */
export const LENS_RING_SAMPLES: Readonly<Record<string, number>> = { phone: 4, laptop: 4, desktop: 4, ultra: 4 };

/**
 * The debug pictures the lens shader can draw in place of the image (dev page, plan T04).
 * `splats` (Rev 7) is the ordinary picture with the gas volume switched off, so that the gas is
 * drawn as first-image splats alone, for comparing the two at one moment.
 */
export const LENS_DEBUG_VIEWS = ['off', 'steps', 'redshift', 'distance', 'branch', 'nan', 'direction', 'grid', 'splats'] as const;
export type LensDebugView = (typeof LENS_DEBUG_VIEWS)[number];

/** What became of a ray, as the shader's `direction` debug view and the mirror both number it. */
export const LENS_OUTCOME = { sky: 0, captured: 1, disk: 2, sphere: 3, exhausted: 4 } as const;
export type LensOutcome = keyof typeof LENS_OUTCOME;
