// What the Kerr module computes and what it approximates, in a visitor's words (architecture.md
// section 5.10). The notes panel (plan T18) collects this list through the registry.
//
// The one thing to know before changing anything: an approximation that exists in the code but
// not in this file is a defect. When a function in this folder gains a clamp, a floor, a
// truncated series or a fallback, its sentence goes here in the same change. Text is plain;
// the panel never treats it as HTML.
import { type PhysicsNote, type Source } from '../../contracts/notes';

const KERR_1963: Source = { cite: 'Kerr 1963', where: 'Physical Review Letters 11, 237', doi: '10.1103/PhysRevLett.11.237' };
const VISSER_2007: Source = { cite: 'Visser 2007', where: 'The Kerr spacetime: a brief introduction, arXiv:0706.0622', arxiv: '0706.0622' };
const BPT_1972: Source = {
  cite: 'Bardeen, Press and Teukolsky 1972',
  where: 'Astrophysical Journal 178, 347',
  url: 'https://articles.adsabs.harvard.edu/pdf/1972ApJ...178..347B',
};
const GRALLA_GEODESICS: Source = { cite: 'Gralla and Lupsasca 2020a', where: 'Physical Review D 101, 044032', doi: '10.1103/PhysRevD.101.044032', arxiv: '1910.12881' };
const GRALLA_LENSING: Source = { cite: 'Gralla and Lupsasca 2020b', where: 'Physical Review D 101, 044031', doi: '10.1103/PhysRevD.101.044031', arxiv: '1910.12873' };
const BELOBORODOV_2002: Source = { cite: 'Beloborodov 2002', where: 'Astrophysical Journal 566, L85', doi: '10.1086/339511', arxiv: 'astro-ph/0201117' };
const CARLSON_1995: Source = { cite: 'Carlson 1995', where: 'Numerical Algorithms 10, 13', arxiv: 'math/9409227' };
const KEETON_PETTERS_2005: Source = { cite: 'Keeton and Petters 2005', where: 'Physical Review D 72, 104006', doi: '10.1103/PhysRevD.72.104006', arxiv: 'gr-qc/0511019' };

export const notes: PhysicsNote[] = [
  {
    id: 'kerr-spacetime',
    feature: 'general',
    title: 'The black hole itself',
    order: 10,
    body: [
      'A black hole here is the Kerr solution of Einstein\'s equations: the exact shape of space and time around a mass that spins and carries no charge. Two numbers describe it completely, its mass and its spin. Everything else on this page, the horizon, the shadow, the way orbits behave, follows from those two.',
      'Lengths near a hole are best counted in units of its mass, written M: the mass turned into a length with G and c. For the Sun, M is about 1.5 km; for Sagittarius A* about 6 million km.',
      'The spin is given as a fraction of the largest spin a hole of that mass can have. The editor stops at 0.998, the limit that a hole fed by a disk of gas is expected to reach.',
      'The coordinates used inside the program (Kerr-Schild coordinates) stay well behaved at the horizon. That is why a ray of light or a falling probe can be followed straight through it, and why the view from inside is computed in the same way as the view from outside.',
    ].join('\n\n'),
    approximations: [
      'A real black hole is surrounded by matter and is never perfectly isolated; the Kerr solution is the hole alone.',
      'Very close to the ring-shaped singularity inside a spinning hole, at less than a thousandth of M, the numbers are held fixed so that nothing divides by zero.',
    ],
    sources: [KERR_1963, VISSER_2007],
  },
  {
    id: 'kerr-horizon-ergosphere',
    feature: 'overlays',
    title: 'Horizon and ergosphere',
    order: 10,
    body: [
      'The *horizon* is the surface of no return: from inside it, no path leads back out, not even for light. Without spin it sits at 2 M. Spin pulls it in, down to 1 M for the fastest possible spin.',
      'A spinning hole drags space round with it. Inside the *ergosphere*, a flattened region that touches the horizon at the poles and reaches 2 M at the equator, the dragging is so strong that nothing can stand still: everything is carried round in the hole\'s direction. It is still possible to leave the ergosphere; it is the horizon that cannot be left.',
      'Both are drawn as diagrams at their coordinate positions. The picture of the hole itself, bent by its own gravity, looks different: what you see as the black disk is the shadow, which is larger than the horizon.',
    ].join('\n\n'),
    approximations: ['The outlines are drawn where the surfaces are in the program\'s coordinates, not where their light would appear to come from.'],
    sources: [BPT_1972, VISSER_2007],
  },
  {
    id: 'kerr-photon-orbit',
    feature: 'overlays',
    title: 'Photon orbit and the shadow',
    order: 20,
    body: [
      'At one particular distance light itself can circle the hole. Without spin that is 3 M. The orbit is unstable: light a little inside it spirals in, light a little outside escapes. Around a spinning hole there are two such circles in the equatorial plane, a smaller one for light going round with the spin and a larger one for light going against it (1 M and 4 M at the fastest spin).',
      'Light that comes closer than these orbits is lost, so the hole appears as a dark *shadow* edged by light that almost orbited. Without spin the shadow\'s radius is the square root of 27, about 5.2 M, well over twice the horizon. With spin, seen from the side, the shadow shifts and flattens on the side that turns towards you: at the fastest spin its edges are 2 M from the centre on one side and 7 M on the other.',
    ].join('\n\n'),
    approximations: ['The overlay shows the two equatorial orbits only; light can also circle on tilted paths at radii in between.'],
    sources: [BPT_1972, GRALLA_GEODESICS, GRALLA_LENSING],
  },
  {
    id: 'kerr-isco',
    feature: 'overlays',
    title: 'Innermost stable orbit',
    order: 30,
    body: [
      'Far from a hole, a planet or a parcel of gas can circle it for ever. Close in that stops being true: inside the *innermost stable circular orbit* any small nudge sends a body spiralling in. Without spin the last stable orbit is at 6 M. Spin moves it inwards for orbits that go round with the hole (to 1 M at the fastest spin) and outwards for orbits that go against it (to 9 M).',
      'This is where a thin disk of gas ends, and how far in it reaches decides how much energy the gas gives up on the way: about 6 percent of its rest mass without spin, about 32 percent at spin 0.998.',
      'A clock on a circular orbit runs slow by a factor that the heads-up display shows. Without spin it is the square root of 1 - 3M/r: at the last stable orbit, about 0.71 of the rate far away.',
    ].join('\n\n'),
    approximations: ['Orbits are those of a body too light to disturb the hole.'],
    sources: [BPT_1972],
  },
  {
    id: 'kerr-camera',
    feature: 'picture',
    title: 'Who is holding the camera',
    order: 20,
    body: [
      'What a camera records depends on how it moves. The free camera is carried by an observer who sits on the program\'s own time slices. Far from the hole that observer is simply at rest. Close in, the observer drifts inwards, and unlike someone hovering at a fixed position, this observer can exist inside the ergosphere and inside the horizon too, so the camera can go there.',
      'Because that observer is moving towards the hole, the shadow seen from close by looks somewhat smaller than it would to someone hovering in place: the same effect that makes rain seem to come from ahead when you run. The ship\'s camera moves with the ship instead.',
    ].join('\n\n'),
    approximations: ['Every ray shows the scene as it is at this instant; the time light takes to cross the scene is not counted in the picture.'],
    sources: [VISSER_2007],
  },
  {
    id: 'kerr-several-holes',
    feature: 'picture',
    title: 'Two or more black holes',
    order: 40,
    body: [
      'No exact formula is known for the space around two black holes. When there are several, the picture is made by adding the holes\' separate effects on light together, each as if it were alone, frozen at the present moment.',
      'That is accurate while the holes are far apart compared with their size. As they come close it becomes a sketch. For two equal holes less than about 8 M apart, the sum stops describing a possible space at all in the region between them, and the camera\'s frame there is taken from the nearer hole alone. By then the real answer is known only from large computer simulations.',
    ].join('\n\n'),
    approximations: [
      'The bending of light by several holes is the sum of what each would do alone.',
      'The holes\' own motion is ignored while a picture is made.',
      'Between holes closer than about 8 M (for equal masses) the camera\'s frame of reference uses the nearer hole only.',
    ],
    sources: [VISSER_2007],
  },
  {
    id: 'kerr-far-rays',
    feature: 'picture',
    title: 'Light that passes far from the hole',
    order: 50,
    body: [
      'Most of the picture is sky whose light never comes near the hole. For those rays the full calculation is skipped and the light is turned by a simple formula: an angle of 4 M divided by the distance at which the ray passes, plus two correction terms.',
      'At 30 M, the nearest this shortcut is used on a desktop GPU, it bends light by about 0.1480 radians where the full calculation gives about 0.1482: about 0.2 percent too little. Farther out it is better still.',
    ].join('\n\n'),
    approximations: ['Rays that stay beyond the far limit (20 to 40 M, by quality tier) are bent by a three-term formula, about 0.2 percent short at 30 M.', 'That formula ignores the hole\'s spin.'],
    sources: [KEETON_PETTERS_2005],
  },
  {
    id: 'kerr-lens-map',
    feature: 'picture',
    title: 'Bodies and gas drawn near a hole',
    order: 60,
    body: [
      'Stars, planets and gas that are not traced ray by ray are drawn as ordinary shapes. Near a hole their light is bent on its way to you, so each is moved to where its light actually arrives from, found from the exact path of light around a hole with no spin. That covers things close to the hole and stars far behind it alike; far away it becomes the ordinary lens equation of astronomy.',
      'For a hole with no spin it is exact; for a spinning hole it is off by about the spin\'s share of the bending. It gives only the first, most direct image: the fainter second image on the other side of the hole, and anything closer than 4 M, appear only for bodies that are fully ray traced.',
    ].join('\n\n'),
    approximations: [
      'Rasterized bodies and gas near a hole are placed as if the hole had no spin.',
      'Only their first image is drawn; inside 4 M they are drawn as if at 4 M.',
    ],
    sources: [BELOBORODOV_2002, CARLSON_1995],
  },
];
