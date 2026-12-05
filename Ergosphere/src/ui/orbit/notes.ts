// What the orbit explorer computes and what it approximates, in a visitor's words (plan T35,
// architecture.md section 5.10). The notes panel (plan T18) collects this list through the
// registry; the panel's "How to read this" opens the first note.
//
// The one thing to know before changing anything: every claim here is about what
// src/physics/radial and src/ui/orbit do, and each number quoted is one a test in
// tests/physics/radial measures. Text is plain; `*emphasis*` and lines starting with "- " are
// the only markup.
import { type PhysicsNote, type Source } from '../../contracts/notes';

const BPT: Source = {
  cite: 'Bardeen, Press and Teukolsky 1972',
  where: 'Rotating black holes: locally nonrotating frames, energy extraction, and scalar synchrotron radiation. The Astrophysical Journal 178, 347 (eqs 2.9, 2.10, 2.18, 2.19, 2.21)',
  url: 'https://ui.adsabs.harvard.edu/abs/1972ApJ...178..347B',
};
const FH: Source = {
  cite: 'Fujita and Hikida 2009',
  where: 'Analytical solutions of bound timelike geodesic orbits in Kerr spacetime. Classical and Quantum Gravity 26, 135002 (eqs 1 to 10)',
  arxiv: '0906.1420',
};
const MOTTA: Source = {
  cite: 'Motta, Belloni, Stella, Munoz-Darias and Fender 2014',
  where: 'Precise mass and spin measurements for a stellar-mass black hole through X-ray timing. Monthly Notices of the Royal Astronomical Society 437, 2554 (eqs 1 to 5, the relativistic precession model)',
  arxiv: '1309.3652',
};
const OKAZAKI: Source = {
  cite: 'Okazaki, Kato and Fukue 1987',
  where: 'Global trapped oscillations of relativistic accretion disks. Publications of the Astronomical Society of Japan 39, 457 (the epicyclic frequencies; read here in the form of Motta et al. 2014)',
  url: 'https://ui.adsabs.harvard.edu/abs/1987PASJ...39..457O',
};
const WILL: Source = {
  cite: 'Will 2014',
  where: 'The confrontation between general relativity and experiment. Living Reviews in Relativity 17, 4 (section 4.2, eq 65: Mercury, 42.98 arcseconds per century)',
  arxiv: '1403.7377',
};
const GRAVITY: Source = {
  cite: 'GRAVITY Collaboration 2020',
  where: 'Detection of the Schwarzschild precession in the orbit of the star S2 near the Galactic centre massive black hole. Astronomy and Astrophysics 636, L5 (eq 1: 12.1 arcminutes per orbit)',
  arxiv: '2004.07187',
};

export const notes: PhysicsNote[] = [
  {
    id: 'orbit-explorer',
    feature: 'motion',
    title: 'Reading the orbit explorer',
    order: 60,
    body: [
      'Far from a black hole an orbit is an ellipse that closes on itself. Close in, three numbers decide what a falling body does, and they do not change as it moves: its *energy* E, its *angular momentum* about the spin axis L, and *Carter\'s constant* Q, which measures how far the orbit is tilted out of the hole\'s equator. All three are per unit of the body\'s own mass, so they are the same for a pebble and a star.',
      'The curve is the *effective potential*: at each distance r, the least energy a body with that angular momentum needs to be there at all. The amber line is the body\'s actual energy. Where the line is above the curve the body can be; where the curve rises above the line it cannot, so it turns round there. Those crossings are the *periapsis* and *apoapsis*, and the shaded band between them is where the orbit lives.',
      '- A dip in the curve with the energy line inside it: the body is *bound*, swinging between the two crossings for ever.',
      '- The line touching the bottom of the dip: a *circular* orbit.',
      '- The line touching the top of the hump: an *unstable circular* orbit, balanced on the barrier; the least push sends it in or away.',
      '- The line above the hump near the hole: nothing turns the body round on the way in, and it *plunges*. The hump is the barrier that angular momentum builds; with too little angular momentum there is no hump at all.',
      '- An energy of 1 or more (a body at rest far away has exactly 1) with nothing to stop it outside: the body *escapes*.',
      'The marked radii: the horizon; the photon orbit, where only light can circle; the innermost stable orbit, where the dip and the hump merge and circular orbits stop being stable; and the marginally bound orbit, where the hump\'s top is exactly 1. For an orbit tilted against the spin the curve holds Carter\'s constant fixed, and a second view draws the radial function R(r) itself: the body can be only where R is above zero.',
      'The handles change the energy and the angular momentum on the plot alone, to show what a push would do. Apply gives the body the velocity that has those values where it is now, as one step you can undo.',
      'The read-out times are those of a distant clock: the time from periapsis to periapsis (radial), once round the spin axis (orbital), and up through the equator and back (vertical). Near a black hole they differ, so the orbit does not close: the periapsis moves forward each turn (Mercury\'s by 43 arcseconds a century, the star S2\'s by about 12 arcminutes an orbit), and round a spinning hole the tilted orbit\'s plane turns too, the *Lense-Thirring* precession. For a circular orbit at the present radius the panel also gives the small radial and vertical *epicyclic* oscillation periods; the radial one stops existing at the innermost stable orbit.',
    ].join('\n\n'),
    approximations: [
      'Two bodies only: the body moves in the metric of the one body that pulls on it hardest, and every other pull is left out of the potential, the turning points and the frequencies, though the simulation includes them.',
      'A star or a planet as the primary is treated as a sphere that does not spin (the Schwarzschild field outside it); its own spin and flattening are left out.',
      'For a massive body the primary\'s mass has the body\'s own mass added, the usual first correction for two bodies; beyond that the two-body motion of comparable masses is not treated.',
      'For an orbit tilted against the spin, the special radii marked are those of equatorial orbits.',
      'The periapsis advance is measured about the spin axis, as in the relativistic precession model, so for a tilted orbit round a spinning hole it includes the turning of the orbit\'s plane.',
      'Frequencies come from a quadrature that converges quickly except very close to the edge of stability, where the read-out says "about".',
      'Turning points are found on a fine grid of radii (about 1.2 percent apart); a forbidden gap narrower than that would be missed.',
    ],
    sources: [BPT, FH, MOTTA, OKAZAKI, WILL, GRAVITY],
  },
];
