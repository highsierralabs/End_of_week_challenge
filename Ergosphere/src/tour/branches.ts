// The tour's side branches (plan T29 Rev 4): four short tours offered at a stop of the main tour
// ("Go deeper"), each ending with a related mission and the way back to where the visitor left
// the main tour. Spin, Time, How we found them, Eating.
//
// The one thing to know before changing anything: the rules of stops.ts hold here word for word.
// Every number in a caption is in one of the stop's notes, or in the caption or text of the
// scenario the stop opens (each of which its owner's tests hold against the scene or the
// catalogue's sources), or is worked out in tests/tour/stops.test.ts. A branch is a separate
// track: its first stop names its scene, and its sticky settings start afresh from that stop.
import { indexOfBody, OFF_CHI, vecOf } from '../contracts/sim';
import { SPIN_MAX } from '../contracts/physics';
import { companionLive, elapsedLive, feedLive, mergerLive, remnantLive, shadowLive, shipClockLive, shipFallLive, spinLive, tdeLive } from './live';
import { HOLE_ID, TOUR_DISK_FAST } from './scenes';
import { type TourBranch, type TryContext } from './types';

/** True once the tour's lone hole spins at less than `below` (the visitor turned it down in the editor). */
export function spinLowered(below: number): (ctx: TryContext) => boolean {
  return (ctx) => {
    const s = ctx.app.snapshot.peek();
    const i = s ? indexOfBody(s, HOLE_ID) : -1;
    if (!s || i < 0) return false;
    const c = vecOf(s, i, OFF_CHI);
    return Math.hypot(c[0], c[1], c[2]) < below;
  };
}

const SPIN: TourBranch = {
  id: 'spin',
  title: 'Spin',
  offer: 'Space dragged round, the D-shaped shadow, energy taken from spin, and spinning pairs.',
  from: ['lopsided-shadow', 'spin'],
  missions: ['penrose', 'make-it-wobble'],
  stops: [
    {
      id: 'spin-dragged',
      title: 'Space dragged round',
      caption: 'A spinning hole drags space round with it. Inside the ergosphere, the outer outline, the dragging is so strong that nothing can stand still: everything is carried round the way the hole turns. It reaches 2 M at the equator and touches the horizon at the poles. It can still be left; the horizon cannot.',
      notes: ['kerr-horizon-ergosphere'],
      scene: { tour: 'hole' },
      hole: { spin: SPIN_MAX, disk: TOUR_DISK_FAST },
      overlays: { horizon: true, ergosphere: true, photonOrbit: false, isco: false, labels: false },
      exposureTrim: 0,
      camera: [{ target: HOLE_ID, distanceM: 22, azimuthDeg: 60, elevationDeg: 20, seconds: 4 }],
      live: spinLive,
    },
    {
      id: 'spin-shadow',
      title: 'A shadow shaped like a D',
      caption: 'Seen edge-on at the fastest spin, the shadow\'s flat left edge, where the hole turns towards you, is about 2 M from the centre, and its round right edge about 7 M. Yet its size changes by no more than about 4 percent between no spin and the most spin, so a shadow weighs a hole well and says little of its spin.',
      notes: ['kerr-photon-orbit', 'data-spin'],
      // QA rev 2: no disk in the way and brighter stars, so the D shows (see the main tour's 'lopsided-shadow').
      hole: { disk: null },
      overlays: { horizon: false, ergosphere: false },
      exposureTrim: 2,
      camera: [{ target: HOLE_ID, distanceM: 30, azimuthDeg: 90, elevationDeg: 1.5, seconds: 3 }],
      tryIt: { prompt: 'Select the hole and turn its spin below 0.5 in the editor: the flat side rounds out.', done: spinLowered(0.5) },
      live: spinLive,
    },
    {
      id: 'spin-penrose',
      title: 'Energy from spin',
      caption: 'Inside the ergosphere a body moving against the spin can carry negative energy. When the hole swallows it, the hole gets lighter: energy has been taken out of its spin. This is the Penrose process. The hole spins down as it happens, and its horizon never shrinks.',
      notes: ['motion-when-bodies-meet', 'sph-in-the-scene'],
      // The disk again, which the stop before took away.
      hole: { disk: TOUR_DISK_FAST },
      overlays: { ergosphere: true },
      exposureTrim: 0,
      camera: [{ target: HOLE_ID, distanceM: 16, azimuthDeg: 150, elevationDeg: 35, seconds: 4 }],
      live: spinLive,
    },
    {
      id: 'spin-orbit',
      title: 'An orbit dragged round',
      caption: 'A white dwarf loops round a hole of a million Suns spinning at 0.9, on an orbit tilted to its equator. Each loop the closest point lands about 67 degrees further round, drawing a rosette, and the spin drags the tilted plane round the hole\'s axis by about 11 degrees a loop.',
      notes: ['scenes-close-orbit', 'motion-perihelion'],
      scene: { scenario: 'precessing-orbit' },
      live: elapsedLive('Each loop takes a little over an hour.'),
    },
    {
      id: 'spin-pairs',
      title: 'Spinning pairs',
      caption: 'Two holes whose spins tilt from their orbit pull on each other sideways, so the orbit\'s plane wobbles: here it tips by up to about 26 degrees. Spins along the orbit also hold a pair apart: equal holes spinning at 0.757 meet after about 4.5 orbits, 3.6 without spin and 2.4 with spins against the orbit.',
      notes: ['motion-spins'],
      scene: { scenario: 'merger-precession' },
      fresh: true,
      live: mergerLive,
    },
  ],
};

const TIME: TourBranch = {
  id: 'time',
  title: 'Time',
  offer: 'Clocks near a hole, why times grow with its mass, and why a merger takes a second and an inspiral millions of years.',
  from: ['fall', 's2'],
  missions: ['slow-clock', 'long-fall'],
  stops: [
    {
      id: 'time-two-clocks',
      title: 'Your clock and the far clock',
      caption: 'Your ship circles a hole of 4.3 million Suns, given a spin of 0.9, just outside its innermost stable orbit. Your clock runs at 38 percent of the far clock\'s rate: you are deep in its gravity and moving fast. Neither clock is wrong. Bring the ship back out and it really has counted less time.',
      notes: ['ship-clocks', 'kerr-isco'],
      needs: ['ship'],
      scene: { scenario: 'ship-clock-orbit' },
      panels: ['ship'],
      live: shipClockLive,
    },
    {
      id: 'time-scale',
      title: 'Times grow with the mass',
      caption: 'Light crosses M, a hole\'s mass written as a length, in about 49 microseconds for this hole of 10 Suns, 21 seconds for Sagittarius A* and 9 hours for M87*. Every time near a hole grows with it: let go at 10 M, you reach this horizon in 1.7 thousandths of a second on your clock, and M87*\'s in 12.5 days.',
      notes: ['kerr-spacetime', 'ship-falling-in'],
      needs: ['ship'],
      scene: { scenario: 'ship-fall-small' },
      fresh: true,
      panels: ['ship'],
      live: shipFallLive,
    },
    {
      id: 'time-merger',
      title: 'Why a merger is quick',
      caption: 'Two holes of about 36 and 31 Suns start about 1,300 km apart, circling nine times a second, and at true speed the rest takes about a second; it is shown 20 times slower. The time left goes as the fourth power of the distance: halve it and only a sixteenth remains.',
      notes: ['merger-time-to-merge', 'merger-three-stages'],
      scene: { scenario: 'gw150914' },
      fresh: true,
      live: mergerLive,
    },
    {
      id: 'time-inspiral',
      title: 'Why an inspiral is slow',
      caption: 'Make each hole 4.3 million Suns and every time grows with the mass: an orbit takes about four hours and the merger comes after a day and a half. Farther apart it is slower still: the two neutron stars of the Hulse-Taylor pulsar, a few solar radii apart, will take about 300 million years.',
      notes: ['merger-time-to-merge', 'motion-post-newtonian'],
      scene: { scenario: 'merger-giants' },
      fresh: true,
      live: mergerLive,
    },
  ],
};

const FOUND: TourBranch = {
  id: 'found',
  title: 'How we found them',
  offer: 'Five real holes and how each was found: a star\'s wobble, an orbit, a photograph, a sound and a loop on the sky.',
  from: ['s2', 'sun-hole'],
  missions: ['rosette', 'ring-the-bell'],
  stops: [
    {
      id: 'found-cygnus',
      title: 'Cygnus X-1',
      caption: 'This hole pulls gas off a blue supergiant that circles it every 5.6 days. The star\'s light shifts back and forth as it goes round, which gives a least mass for its unseen partner. Weighed again in 2021, with a better distance that made the star bigger, the hole came out at about 21 Suns, not 15.',
      notes: ['data-companion', 'scenes-known-holes'],
      scene: { scenario: 'known-cygnus-x-1' },
      fresh: true,
      live: companionLive('cygnus-x-1'),
    },
    {
      id: 'found-s2',
      title: 'An orbit weighs Sagittarius A*',
      caption: 'The size of an orbit and the time it takes give the mass at its focus: Kepler\'s third law. The spectrum of the star S2 gives its speed towards us, which with its motion across the sky fixes the distance. Four stars together give about 4.3 million Suns, to about a quarter of a percent, at about 8,280 parsecs.',
      notes: ['data-stellar-orbits', 'scenes-s-stars'],
      scene: { scenario: 's-stars' },
      live: elapsedLive('S2 goes round once in about 16 years.'),
    },
    {
      id: 'found-eht',
      title: 'A photograph of a shadow',
      caption: 'The Event Horizon Telescope saw M87*\'s ring of light, 42 millionths of an arcsecond across. A shadow is 9.6 to 10.4 M across whatever the spin, so the ring and the distance give about 6.5 billion Suns. Sagittarius A*\'s ring, about 52 millionths, fits the mass its stars give. The thin disk here is not the real gas.',
      notes: ['data-shadow', 'scenes-known-holes'],
      scene: { scenario: 'known-m87-star' },
      fresh: true,
      live: shadowLive,
    },
    {
      id: 'found-gw150914',
      title: 'Heard, not seen',
      caption: 'GW150914 was found by its gravitational waves. How fast their pitch rose gave the masses, about 36 and 31 Suns, and how loud they were the distance, about 1.4 billion light years. The peak strain was 1.0 x 10^-21. Shown here is the hole that was left: about 63 Suns, spinning at about 0.69.',
      notes: ['data-waveform', 'waves-quadrupole', 'merger-remnant'],
      scene: { scenario: 'known-gw150914' },
      fresh: true,
      live: remnantLive,
    },
    {
      id: 'found-gaia',
      title: 'A hole that gives no light',
      caption: 'No gas is seen falling into Gaia BH3. The Gaia satellite found it by an old giant star tracing a small loop on the sky every 11.6 years round nothing visible. The loop shows the orbit\'s shape and tilt, and weighs the hole at about 33 Suns: the heaviest known in our galaxy that was born from a star.',
      notes: ['data-companion', 'scenes-known-holes'],
      scene: { scenario: 'known-gaia-bh3' },
      fresh: true,
      live: companionLive('gaia-bh3'),
    },
  ],
};

const EATING: TourBranch = {
  id: 'eating',
  title: 'Eating',
  offer: 'A star torn apart in depth: the stream, the ring, the flare, and the holes too big to tear one.',
  from: ['torn', 'whole'],
  missions: ['disrupt', 'swallowed-whole'],
  stops: [
    {
      id: 'eat-stream',
      title: 'Half leaves, half returns',
      caption: 'Once torn, each part of the star follows its own orbit. The side nearer the hole ends up bound to it; the far side has energy to spare and leaves for good, so about half goes each way. The bound half stretches into a stream whose head comes back about 41 days after the pass.',
      notes: ['tidal-debris', 'gas-reading-the-stream'],
      needs: ['tde', 'gas'],
      scene: { scenario: 'tde-star-torn-apart' },
      panels: ['disruption'],
      live: tdeLive,
    },
    {
      id: 'eat-ring',
      title: 'A ring forms',
      caption: 'This star was already on a tight orbit, so its gas comes back within hours. Close to the hole the returning gas swings round and crashes into the gas still falling in. Radiating the heat of the crash, the stream winds into loops that close into a ring at about twice the closest distance.',
      notes: ['gas-cooling', 'gas-reading-the-stream'],
      needs: ['tde', 'gas'],
      scene: { scenario: 'tde-tight-orbit' },
      fresh: true,
      panels: ['disruption'],
      highlight: ['How the gas treats the heat of its shocks'],
      live: feedLive,
    },
    {
      id: 'eat-flare',
      title: 'The flare',
      caption: 'Every bit of gas that crosses the horizon is counted, and the panel\'s light curve compares the rate with the Eddington rate, whose light would push on the gas as hard as the hole pulls. Eating at more than 1 percent of it, the hole gains a disk. Fed straight from the stream, the rate falls about as t to the -5/3.',
      notes: ['gas-feeds-disk', 'tidal-debris'],
      needs: ['tde', 'gas'],
      panels: ['disruption'],
      live: feedLive,
    },
    {
      id: 'eat-hills',
      title: 'The Hills mass',
      caption: 'The tidal radius grows only as the cube root of the hole\'s mass, the horizon in step with it. Above about 110 million Suns, the Hills mass for a star like the Sun, the star crosses the horizon whole. For a white dwarf the line is about 80,000 Suns, so only a small hole, here 2,000, can tear one apart.',
      notes: ['tidal-swallowed-whole', 'tidal-radius'],
      needs: ['tde', 'gas'],
      scene: { scenario: 'tde-white-dwarf' },
      fresh: true,
      panels: ['disruption'],
      live: tdeLive,
    },
    {
      id: 'eat-whole',
      title: 'Spin moves the line',
      caption: 'A spinning hole has a smaller horizon, and a star going round with the spin can pass closer. With the hole\'s full gravity the Sun\'s limit is about 90 million Suns without spin and about 630 million at 0.998. This hole of a billion Suns takes it whole either way: no stream, no flare.',
      notes: ['tidal-swallowed-whole'],
      needs: ['tde'],
      scene: { scenario: 'tde-swallowed-whole' },
      fresh: true,
      live: tdeLive,
    },
  ],
};

/** The side branches, in the order of the main stops they are offered at. */
export const BRANCHES: readonly TourBranch[] = [SPIN, FOUND, TIME, EATING];
