// The notes on what the editor works out by itself (plan T15): the tidal radius and Hawking
// temperature it reads out, the size it gives for a hole's shadow, and what its orbit fields and
// quick actions assume.
//
// The one thing to know before changing anything: the registry (src/registry/notes.ts) finds
// this file by its name and loads it into every build, so it must export `notes` and every id
// must be unique across the whole build. The editor links to 'editor-tidal-radius' and
// 'editor-orbit-form' by id. Text only: this file imports nothing but the note's type.
import { type PhysicsNote, type Source } from '../../contracts/notes';

// The addresses are the NASA Astrophysics Data System's records, formed by its rule from each
// paper's year, journal, volume, first page and first author's initial. UNVERIFIED: they were
// not opened when this was written (the site answers only to a browser).
const HAWKING_1975: Source = { cite: 'Hawking 1975', where: 'Communications in Mathematical Physics 43, 199', url: 'https://ui.adsabs.harvard.edu/abs/1975CMaPh..43..199H' };
const BARDEEN_CARTER_HAWKING_1973: Source = { cite: 'Bardeen, Carter and Hawking 1973', where: 'Communications in Mathematical Physics 31, 161', url: 'https://ui.adsabs.harvard.edu/abs/1973CMaPh..31..161B' };
const HILLS_1975: Source = { cite: 'Hills 1975', where: 'Nature 254, 295', url: 'https://ui.adsabs.harvard.edu/abs/1975Natur.254..295H' };
const REES_1988: Source = { cite: 'Rees 1988', where: 'Nature 333, 523', url: 'https://ui.adsabs.harvard.edu/abs/1988Natur.333..523R' };
const FIXSEN_2009: Source = { cite: 'Fixsen 2009', where: 'The Astrophysical Journal 707, 916', url: 'https://ui.adsabs.harvard.edu/abs/2009ApJ...707..916F' };

export const notes: PhysicsNote[] = [
  {
    id: 'editor-tidal-radius',
    feature: 'overlays',
    title: 'The tidal radius',
    order: 60,
    body: [
      'A black hole pulls harder on the near side of a star than on its far side. Far away the difference is small. Close in, it becomes stronger than the star’s own gravity, and the star is pulled apart. The distance where that happens is the tidal radius.',
      'The editor works it out as the star’s radius times the cube root of the hole’s mass divided by the star’s mass. For the Sun and a hole of four million solar masses that is about three quarters of the distance from the Earth to the Sun.',
      'The tidal radius grows slowly with the hole’s mass, as its cube root, while the horizon grows in step with the mass. So for a heavy enough hole the tidal radius lies inside the horizon: the star crosses the horizon still whole and is gone, with no flare. For a star like the Sun that happens above about a hundred million solar masses. The editor says *swallowed whole* when it does, and the overlay ring changes its colour and dashes.',
    ].join('\n\n'),
    approximations: [
      'The formula is a rule of thumb, good to a factor of about two: the true distance depends on how the star’s mass is spread inside it and on its path.',
      'Swallowed whole is decided by comparing the tidal radius with the radius of the horizon; the hole’s spin and the direction the star arrives from, which shift the answer somewhat, are left out.',
    ],
    sources: [HILLS_1975, REES_1988],
  },
  {
    id: 'editor-hawking-temperature',
    feature: 'general',
    title: 'Hawking temperature: why real black holes are cold',
    order: 60,
    body: [
      'A black hole is not perfectly black. Quantum effects at the horizon make it glow like a warm body, and the temperature of that glow falls as the mass rises. A hole of one solar mass glows at about six hundred-millionths of a degree above absolute zero. A hole of a million solar masses is a million times colder still.',
      'The empty sky is at 2.7 degrees above absolute zero, warmed by light left over from the early universe. Every black hole known is far colder than that, so it takes in more heat from the sky than it gives off and does not shrink. Only a hole lighter than about six tenths of the Moon’s mass would be warmer than the sky.',
      'The editor shows the temperature beside the mass so you can watch it change. Spin lowers it, down to zero for the fastest spin a hole can have. Set a very small mass to see it rise.',
    ].join('\n\n'),
    approximations: [
      'The temperature is a read-out only: no hole in this sandbox loses mass by glowing or evaporates.',
      'The value for a spinning hole uses the standard formula for the gravity at a spinning hole’s horizon, which was written from memory and not re-read in its source.',
    ],
    sources: [HAWKING_1975, BARDEEN_CARTER_HAWKING_1973, FIXSEN_2009],
  },
  {
    id: 'editor-orbit-form',
    feature: 'motion',
    title: 'The orbit fields in the editor',
    order: 60,
    body: [
      'The editor can show how a body moves as an orbit about another body: its size, how stretched it is, how it is tilted and turned, and where on it the body is now. These six numbers describe the ellipse the body would follow if only that one centre pulled on it, by Newton’s law of gravity.',
      'They are worked out from where the body is and how it is moving at this instant. If other bodies pull on it too, or it is close to a black hole where orbits do not close, the numbers drift as it moves. Changing one field moves the body onto the orbit with that value and the other five as they are now.',
      '*Circularize* keeps the body where it is and gives it the speed of a circular orbit in the plane it is already moving in. For a light body in the equatorial plane of a spinning hole it uses the hole’s own circular orbit, which is exact. *Escape speed* gives it the least speed that never comes back, by Newton’s law. A new body from the add menu starts on a circular orbit around the body the camera is on, outside the innermost stable orbit and clear of every horizon.',
    ].join('\n\n'),
    approximations: [
      'The orbit fields are Newton’s, also near a black hole: there they are a description of the body’s position and speed, not a forecast of its path.',
      'Circularize uses Newton’s speed for an orbit that is tilted out of a spinning hole’s equatorial plane; such an orbit then wobbles instead of staying a circle.',
      'Escape speed is Newton’s value. Close to a hole it is about right in the scene’s coordinates but is not exact.',
      'A new body that is not much lighter than the one it circles is given the speed of the pair’s relative orbit while its centre is left as it was, so the pair as a whole drifts slowly.',
    ],
    sources: [],
  },
  {
    id: 'editor-shadow-size',
    feature: 'picture',
    title: 'How big the shadow looks from here',
    order: 60,
    body: [
      'The editor says about how wide a hole’s shadow looks from where the camera is, as an angle. From the Earth the shadow of the hole in the galaxy M87 is about forty millionths of a second of arc across, the size of an orange on the Moon.',
      'The figure is the width of the shadow, about five times the radius of a hole’s horizon when it has no spin, divided by the camera’s distance. Spin changes the shadow’s shape a little and shifts it to one side; the figure uses the mean of its width and height.',
    ].join('\n\n'),
    approximations: [
      'It is the rule for a camera far from the hole. Within ten gravitational radii the editor gives no figure, because there the size depends on how the camera is moving too.',
    ],
    sources: [],
  },
];
