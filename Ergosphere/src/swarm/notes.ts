// What the swarms compute and approximate, in a visitor's words (plan T33). Text only: the
// registry loads every notes.ts, also in Node at build time.
//
// The one thing to know before changing anything: every approximation of the swarm layer, its
// sampling and its scenarios must be listed here; one that is not is a defect.
import { type PhysicsNote } from '../contracts/notes';

export const notes: PhysicsNote[] = [
  {
    id: 'swarm-motion',
    feature: 'motion',
    title: 'Belts, rings and clusters of test particles',
    order: 60,
    body: `The asteroids, the icy bodies beyond Neptune, the pieces of Saturn's rings and the stars round Omega Centauri's hole are *test particles*: thousands of them (about 4,000 on a phone, 16,000 on a desktop GPU), each feeling the pull of every heavy body of the scene but pulling on nothing itself and not on each other. That is a good description of a real belt, whose whole mass is far below a planet's, and of stars close to a heavy hole.

They move on the graphics card, every frame, in step with the simulation's clock. Near a black hole each one follows the hole's exact spacetime, the same law the planets and stars of the scene obey; everything else pulls by Newton's law. A particle that falls through a horizon, or into a star or a planet, is gone.

The integrator is the leapfrog, with a step that shrinks near anything heavy; near a hole, whose pull depends on how fast the particle moves, the closing half step takes the pull at the predicted velocity, which keeps it second order (halving the step quarters the error). Checked against the same steps on the CPU in double precision: a particle round a fixed Sun keeps its energy to a few parts in ten thousand over a hundred orbits; in the field of the Sun and Jupiter turning on circles, the Jacobi constant holds to about a part in a million over twenty of Jupiter's orbits.

The belts are drawn from published statistics of real orbits, not from a list of real objects: the asteroid belt's edges, gaps and eccentricities from Malhotra and Wang (2017), the Kuiper belt from the model of the Canada-France Ecliptic Plane Survey (Petit and others, 2011) with the plutinos of Gladman and others (2012) placed in their resonance with Neptune. Saturn's rings are the C, B and A rings at their measured radii. The stars round Omega Centauri's hole are laid out as theory expects stars round a heavy hole (Bahcall and Wolf, 1976), round a hole of 40,000 solar masses, about what the stars Haberle and others (2024) found moving fast near the cluster's centre call for.`,
    approximations: [
      'Particles feel no each other: no collisions in the rings, no pull of the belt on anything, no gravity among the cluster\'s stars.',
      'At most four holes and the twelve other bodies pulling hardest at the swarm are felt, the swarm\'s own host always among them; in this build\'s scenes that is every body.',
      'Between two snapshots a body moves on a smooth curve through its two positions and velocities, not on its true path.',
      'A particle that needs more steps in one frame than the quality tier allows falls behind and catches up later; it is drawn where it has got to.',
      'On the graphics card positions have about seven digits: a particle of the asteroid belt is placed to about 30 km, which also blurs passes within a few gravitational radii of a small hole.',
      'The asteroid belt is spread evenly between its edges, its gaps are drawn at an illustrative width, and its spread of inclinations (about 7 degrees) was not taken from a paper.',
      'Kuiper belt inclinations are measured from the plane of the planets\' orbits rather than the invariable plane, about 1.6 degrees apart.',
      'Saturn\'s rings have no thickness and their shares of particles stand for how much there is to see, not for their masses; Saturn\'s moons and the bulge of its equator, which turn the real rings, are left out.',
      'The stars round Omega Centauri\'s hole feel only the hole, not the cluster\'s own pull, which this close in is small; their colours are illustrative.',
      'Each particle is drawn as a point of fixed size and brightness, moved to its first lensed image near a hole; its light is not dimmed by distance from the Sun.',
    ],
    sources: [
      { cite: 'Malhotra and Wang 2017', where: 'MNRAS 465, 4381: the eccentricity distribution of main belt asteroids', arxiv: '1611.05826' },
      { cite: 'Terai and Itoh 2011', where: 'PASJ 63, 335: the main-belt selection', arxiv: '1012.5770' },
      { cite: 'Petit et al. 2011', where: 'AJ 142, 131: the CFEPS model of the Kuiper belt', arxiv: '1108.4836' },
      { cite: 'Gladman et al. 2012', where: 'AJ 144, 23: the resonant trans-Neptunian populations', arxiv: '1205.7065' },
      { cite: 'PDS Ring-Moon Systems Node', where: "Vital statistics for Saturn's rings", url: 'https://pds-rings.seti.org/saturn/saturn_rings_table.html' },
      { cite: 'NASA NSSDC', where: 'Saturn fact sheet: the north pole of rotation', url: 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/saturnfact.html' },
      { cite: 'Haberle et al. 2024', where: 'Nature: fast-moving stars around an intermediate-mass black hole in Omega Centauri', arxiv: '2405.06015' },
      { cite: 'Bahcall and Wolf 1976', where: 'ApJ 209, 214: star distribution around a massive black hole' },
    ],
  },
];
