// What the GPU fluid computes and what it approximates, in a visitor's words (plan T22,
// architecture.md section 5.10). The method itself (particles, kernel, viscosity) is explained in
// T21's note 'tidal-sph'; this note is about how the fluid lives in the scene.
//
// The one thing to know before changing anything: every number here is one the code uses, and
// tests/sph/notes.test.ts looks for each in the text. Change FLUID_ALL_PAIRS_MAX, the watch radius
// or the core rules and the sentence that quotes it changes in the same edit.
import { type PhysicsNote, type Source } from '../contracts/notes';

const TEJEDA_2017: Source = { cite: 'Tejeda, Gafton, Rosswog and Miller 2017', where: 'Monthly Notices of the Royal Astronomical Society 469, 4483', arxiv: '1701.00303' };
const GUILLOCHON_2013: Source = { cite: 'Guillochon and Ramirez-Ruiz 2013', where: 'Astrophysical Journal 767, 25', arxiv: '1206.2350' };
const PRICE_2012: Source = { cite: 'Price 2012', where: 'Journal of Computational Physics 231, 759', arxiv: '1012.1885' };

export const notes: PhysicsNote[] = [
  {
    id: 'sph-in-the-scene',
    feature: 'fluid',
    title: 'How a star becomes gas and back',
    order: 60,
    body: [
      'A star is an ordinary point until it comes within 3 tidal radii of a black hole (or of a star at least 10 times heavier). Then its orbit is followed ahead to its closest approach to decide what the pass will do. A pass deep enough to pull gas off turns the star into particles on the graphics card, placed where the star was and moving as it moved.',
      'Each particle feels every other particle\'s pressure and gravity, and the hole\'s pull as the hole\'s exact curved-space motion, so the returning stream swings round the hole as a real orbit would and turns where the hole spins. Gas that crosses the horizon is added to the hole: to its mass the energy the gas brought, and to its spin the gas\'s angular momentum.',
      'While the gas exists it sets the pace: the rest of the scene waits for it, because it needs small steps. Planets and other stars feel the gas as one body at its centre of mass. If a self-bound core survives the pass, holds its mass steady for 3 of its own dynamical times and is moving away, it becomes a point star again with the mass it kept.',
    ].join('\n\n'),
    approximations: [
      'The gas pulls on itself by Newton\'s law; only the hole\'s pull on the gas is relativistic, which is good while the gas is far lighter than the hole.',
      'Every particle sums over every other one, which on a desktop graphics card fits 16,384 particles at most; more would need a neighbour search.',
      'The rest of the scene feels the gas as a single body at its centre of mass, not as a stream.',
      'Whether a core survives is judged by an estimate of which gas is bound to itself, so a core of a few percent of the star may be called destroyed when it is not.',
    ],
    sources: [TEJEDA_2017, PRICE_2012, GUILLOCHON_2013],
  },
];
