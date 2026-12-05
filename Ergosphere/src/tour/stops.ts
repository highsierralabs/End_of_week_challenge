// The tour's content (plan T29): what a horizon is, why the disk looks lopsided, how a star is
// eaten, how a merger chirps, and a few stops on the way. Each stop is a caption over a state of
// the live app.
//
// The one thing to know before changing anything: every physical claim in a caption must be
// checkable in one of the notes the stop lists (tests/tour/stops.test.ts checks that the notes
// exist, and the plan's decision log says where each number is). A number that is not in a
// note does not go in a caption. Captions are plain, short and in sentence case, at most 320
// characters, and say "about" where a number is rounded.
import { dot, quatRotate, type Vec3 } from '../contracts/math';
import { SPIN_MAX } from '../contracts/physics';
import { mergerLive, tdeLive } from './live';
import { HOLE_ID, TOUR_DISK, TOUR_DISK_FAST } from './scenes';
import { type TourStop, type TryContext } from './types';

/** Ids of features the tour waits for that are not built yet, and the plan that will add each. */
export const PENDING_FEATURES: Readonly<Record<string, string>> = {
  gas: 'T23',
  'gw.grid': 'T26',
  'gw.slice': 'T26',
  waves: 'T27',
  audio: 'T28',
};

/** The direction the camera looks from (its back axis), scene axes. */
export function cameraBack(ctx: TryContext): Vec3 {
  return quatRotate(ctx.app.camera.pose().orientation, [0, 0, 1]);
}

/** True once the camera looks from a direction at least `degrees` away from where the stop left it. */
export function cameraTurned(degrees: number): (ctx: TryContext) => boolean {
  const limit = Math.cos((degrees * Math.PI) / 180);
  return (ctx) => ctx.back !== null && dot(cameraBack(ctx), ctx.back as Vec3) < limit;
}

/** True once the time warp is at least `factor` times what the stop set. */
export function warpRaised(factor: number): (ctx: TryContext) => boolean {
  return (ctx) => ctx.app.time.peek().warp >= ctx.warp * factor * (1 - 1e-9);
}

export const STOPS: readonly TourStop[] = [
  {
    id: 'alone',
    title: 'A black hole',
    caption: 'This is a black hole ten times the mass of the Sun, with nothing around it. All you see is its shadow, and the stars behind it pulled into arcs. A star exactly behind it would be smeared into a ring.',
    notes: ['lens-shadow', 'sky-lensed-stars', 'lens-bodies'],
    scene: { tour: 'hole' },
    overlays: { horizon: false, photonOrbit: false, isco: false, ergosphere: false, labels: false },
    // Brighter stars, so the shadow shows as the place where there are none.
    exposureTrim: 2,
    camera: [{ target: HOLE_ID, distanceM: 24, azimuthDeg: -60, elevationDeg: 9, seconds: 7 }],
  },
  {
    id: 'horizon',
    title: 'The horizon',
    caption: 'The outline is the horizon, about 30 km in radius. From inside it no path leads out, not even for light. The shadow is about 2.6 times as wide, because light that passes too close is bent in and lost.',
    notes: ['kerr-horizon-ergosphere', 'lens-shadow', 'ship-tides'],
    overlays: { horizon: true },
    camera: [{ target: HOLE_ID, distanceM: 22, azimuthDeg: -75, elevationDeg: 9, seconds: 3 }],
  },
  {
    id: 'disk',
    title: 'A disk of gas',
    caption: 'Now feed it gas. The disk is flat, yet it seems to arch over the shadow and under it. The arch is the far side of the disk: its light is bent over the top of the hole, and round the bottom, on its way to you.',
    notes: ['disk-over-the-top', 'lens-picture', 'disk-light'],
    hole: { disk: TOUR_DISK },
    overlays: { horizon: false },
    exposureTrim: 0,
    camera: [{ target: HOLE_ID, distanceM: 50, azimuthDeg: -90, elevationDeg: 8, seconds: 4 }],
  },
  {
    id: 'photon-ring',
    title: 'Light in orbit',
    caption: 'At one and a half times the horizon\'s radius, light itself can circle the hole, though not for long. Light that almost went round edges the shadow as a thin bright ring: a squeezed picture of the whole disk and sky.',
    notes: ['kerr-photon-orbit', 'lens-shadow'],
    overlays: { photonOrbit: true },
    camera: [{ target: HOLE_ID, distanceM: 26, azimuthDeg: -90, elevationDeg: 5, seconds: 4 }],
  },
  {
    id: 'bright-side',
    title: 'Why one side is brighter',
    caption: 'The gas at the inner edge moves at about half the speed of light. Where it comes towards you its light is beamed forward and made bluer. Go round to the far side: the bright side is still the one coming towards you.',
    notes: ['disk-brighter-side', 'lens-disk'],
    overlays: { photonOrbit: false },
    camera: [
      { target: HOLE_ID, distanceM: 50, azimuthDeg: 0, elevationDeg: 12, seconds: 4 },
      { target: HOLE_ID, distanceM: 50, azimuthDeg: 90, elevationDeg: 8, seconds: 4 },
    ],
    // Rev 4 (accessibility audit): the keyboard way too, the free camera's arrow keys (CAMERA_KEYS in src/camera/freecam.ts).
    tryIt: { prompt: 'Go round the hole yourself: drag the picture, or with the picture focused hold the left or right arrow key.', done: cameraTurned(40) },
  },
  {
    id: 'spin',
    title: 'Spin it up',
    caption: 'Spin the hole up to 0.998 of the fastest possible. The disk\'s inner edge moves in almost to the horizon, and the gas turns about 32 percent of its mass into light, not 5.7. Inside the outline, the ergosphere, nothing can stand still.',
    notes: ['disk-inner-edge', 'disk-light', 'kerr-horizon-ergosphere', 'kerr-isco'],
    // QA rev 2: the disk is coloured for the new spin (TOUR_DISK_FAST), as the catalog colours one.
    hole: { spin: SPIN_MAX, disk: TOUR_DISK_FAST },
    overlays: { ergosphere: true },
    camera: [{ target: HOLE_ID, distanceM: 34, azimuthDeg: 90, elevationDeg: 6, seconds: 3 }],
  },
  {
    id: 'lopsided-shadow',
    title: 'A lopsided shadow',
    caption: 'Spin drags light round with the hole. Seen edge-on, with the disk taken away, the shadow is flattened on the left, where the hole turns towards you: light going round with the spin can pass closer before it is caught. On the right, going against the spin, light must keep further off.',
    notes: ['lens-shadow', 'kerr-photon-orbit'],
    // QA rev 2 (visitor QA, 2026-12-05): with the disk in the way the D shape did not show. The
    // disk is taken away and the stars made brighter, and the camera stands on +y, 1.5 degrees
    // above the equator, so +x, where the spin (along +z) carries the hole towards the camera, is
    // on the left of the picture.
    hole: { disk: null },
    overlays: { ergosphere: false },
    exposureTrim: 2,
    camera: [{ target: HOLE_ID, distanceM: 30, azimuthDeg: 90, elevationDeg: 1.5, seconds: 3 }],
  },
  {
    id: 'sun-hole',
    title: 'Gravity far away is ordinary',
    caption: 'Far away, a black hole pulls just as a star of the same mass does. Here the Sun is replaced by a black hole of one solar mass, about 6 km across. The planets carry on round it on the same orbits, in the dark.',
    notes: ['motion-not-sucked-in', 'scenes-solar-system'],
    scene: { scenario: 'sun-black-hole' },
    highlight: ['Speed time up'],
    tryIt: { prompt: 'Speed time up to watch the planets go round.', done: warpRaised(2) },
  },
  {
    id: 's2',
    title: 'A real orbit that turns',
    caption: 'Stars circle Sagittarius A*, the hole at the centre of our galaxy, about 4.3 million times the Sun\'s mass. S2 goes round in 16 years. Its orbit does not close: each time round it turns by about 12 arcminutes, as general relativity predicts.',
    notes: ['data-stellar-orbits', 'scenes-s-stars', 'motion-perihelion'],
    scene: { scenario: 's-stars' },
  },
  {
    id: 'fall',
    title: 'Over the horizon',
    caption: 'Ride a ship into M87*, 6.5 billion times the Sun\'s mass. At its horizon the tides are about a twenty-billionth of a g: you would cross without feeling anything. Inside, the far clock greys out, because no signal can reach it any more.',
    notes: ['ship-falling-in', 'ship-tides', 'ship-clocks'],
    needs: ['ship'],
    scene: { scenario: 'ship-fall-giant' },
    panels: ['ship'],
  },
  {
    id: 'torn',
    title: 'A star comes too close',
    caption: 'A star of the Sun\'s mass and size is falling past a hole of a million Suns, to its tidal radius, where the pull differs across the star by more than its own gravity can hold. It will come apart: about half its gas escapes, and the rest is stretched into a stream that falls back.',
    notes: ['tidal-radius', 'tidal-debris', 'tidal-sph'],
    needs: ['tde', 'gas'],
    scene: { scenario: 'tde-star-torn-apart' },
    fresh: true,
    // Closer than the scenario's own view, from above, so the stream is more than a dot.
    camera: [{ target: 'hole', distanceM: 220, azimuthDeg: -90, elevationDeg: 50, seconds: 3 }],
    panels: ['disruption'],
    live: tdeLive,
  },
  {
    id: 'whole',
    title: 'Swallowed whole',
    caption: 'A star like the Sun falls towards a hole of a billion Suns. Here the tidal radius lies inside the horizon, so the star crosses it whole: no stream, no flare. A hole above about 110 million Suns swallows a star like the Sun whole.',
    notes: ['tidal-swallowed-whole'],
    needs: ['tde'],
    scene: { scenario: 'tde-swallowed-whole' },
    fresh: true,
    live: tdeLive,
  },
  {
    id: 'inspiral',
    title: 'Two black holes',
    caption: 'Two black holes of about 36 and 31 Suns, a second before they become one. Their orbit sends out gravitational waves, which carry energy away, so the orbit shrinks, slowly and then quickly. Time here runs 20 times slower.',
    notes: ['merger-three-stages', 'waves-quadrupole', 'merger-played', 'merger-remnant'],
    scene: { scenario: 'gw150914' },
    fresh: true,
    waves: { grid: true },
    live: mergerLive,
  },
  {
    id: 'chirp',
    title: 'The chirp',
    caption: 'As the orbit shrinks, the wave rises in pitch and in strength: the chirp. Its frequency is twice the orbit\'s. For GW150914 it swept up from 35 Hz, and the new hole rang at about 250 Hz. The waves panel draws it.',
    notes: ['waves-quadrupole', 'merger-three-stages', 'merger-ringdown'],
    needs: ['waves'],
    waves: { grid: true },
    // Opened by the visitor, not by the tour: on a laptop screen the panel covers the pair and squeezes this card.
    highlight: ['Show Waves', 'Hide Waves'],
    live: mergerLive,
  },
  {
    id: 'remnant',
    title: 'Lighter, and spinning',
    caption: 'When the two meet they become one hole of about 63 Suns, spinning at about 0.68. The missing mass, about 4 Suns, left as gravitational waves: energy has mass. The new hole rings briefly, like a struck bell.',
    notes: ['merger-remnant', 'merger-ringdown'],
    live: mergerLive,
  },
  {
    id: 'kick',
    title: 'The kick',
    caption: 'Waves carry momentum too. Two equal holes with opposite spins in the plane of their orbit radiate more one way than the other, and when they merge the new hole recoils at about 3,300 km/s: fast enough to leave a large galaxy.',
    notes: ['merger-kick'],
    scene: { scenario: 'merger-superkick' },
    fresh: true,
    live: mergerLive,
  },
  {
    id: 'not-modelled',
    title: 'What is left out',
    caption: 'That is the tour. This sandbox leaves out magnetic fields, jets, radiation pressure, thick disks, neutron stars and electric charge. The physics notes say what each part gets only roughly right. Explore from here, or open the catalog.',
    notes: ['general-not-modelled'],
    scene: 'current',
    highlight: ['Show Physics notes', 'Hide Physics notes'],
  },
];
