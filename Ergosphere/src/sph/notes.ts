// What the GPU fluid computes and what it approximates, in a visitor's words (plan T22,
// architecture.md section 5.10). The method itself (particles, kernel, viscosity) is explained in
// T21's note 'tidal-sph'; this note is about how the fluid lives in the scene.
//
// The one thing to know before changing anything: every number here is one the code uses, and
// tests/sph/notes.test.ts looks for each in the text. Change FLUID_ALL_PAIRS_MAX, the watch radius
// or the core rules and the sentence that quotes it changes in the same edit.
import { type PhysicsNote, type Source } from '../contracts/notes';
import { SPH_MAX_POOLS } from './passes.glsl';

const TEJEDA_2017: Source = { cite: 'Tejeda, Gafton, Rosswog and Miller 2017', where: 'Monthly Notices of the Royal Astronomical Society 469, 4483', arxiv: '1701.00303' };
const GUILLOCHON_2013: Source = { cite: 'Guillochon and Ramirez-Ruiz 2013', where: 'Astrophysical Journal 767, 25', arxiv: '1206.2350' };
const PRICE_2012: Source = { cite: 'Price 2012', where: 'Journal of Computational Physics 231, 759', arxiv: '1012.1885' };
const LODATO_2009: Source = { cite: 'Lodato, King and Pringle 2009', where: 'Monthly Notices of the Royal Astronomical Society 392, 332', arxiv: '0810.1288' };
const BONNEROT_2016: Source = { cite: 'Bonnerot, Rossi, Lodato and Price 2016', where: 'Monthly Notices of the Royal Astronomical Society 455, 2253, sections 2 and 3.2', arxiv: '1501.04635' };
const SPRINGEL_2005: Source = { cite: 'Springel 2005', where: 'Monthly Notices of the Royal Astronomical Society 364, 1105, section 4.2', arxiv: 'astro-ph/0505010' };
const SAITOH_2009: Source = { cite: 'Saitoh and Makino 2009', where: 'Astrophysical Journal Letters 697, L99', arxiv: '0808.0773' };
const PRICE_2018: Source = { cite: 'Price et al. 2018 (Phantom)', where: 'Publications of the Astronomical Society of Australia 35 (2018), section 2.3.4 and appendix A.6', arxiv: '1702.03930' };
const PRICE_2024: Source = { cite: 'Price, Liptai, Mandel, Shepherd, Lodato and Levin 2024', where: 'Astrophysical Journal Letters (2024), arXiv:2404.09381', arxiv: '2404.09381' };

export const notes: PhysicsNote[] = [
  {
    id: 'sph-in-the-scene',
    feature: 'fluid',
    title: 'How a star becomes gas and back',
    order: 60,
    body: [
      'A star is an ordinary point until it comes within 3 tidal radii of a black hole (or of a star at least 10 times heavier). Then its orbit is followed ahead to its closest approach to decide what the pass will do. A pass deep enough to pull gas off turns the star into particles on the graphics card, placed where the star was and moving as it moved.',
      'Each particle feels every other particle\'s pressure and gravity, and the hole\'s pull as the hole\'s exact curved-space motion, so the returning stream swings round the hole as a real orbit would and turns where the hole spins. Gas that crosses the horizon is added to the hole: to its mass the energy the gas brought, and to its spin the gas\'s angular momentum. Near a spinning hole that energy can be below zero, and the hole then gets lighter and spins down, as it does when a body is swallowed (the Penrose process).',
      'While the gas exists it sets the pace: the rest of the scene waits for it, because it needs small steps. Each particle takes its own time step, a power of two, as short as its own neighbourhood needs, and a particle on a long step is woken early when a neighbour\'s step falls to less than half of its own: so only the gas where the streams collide takes the tiny steps, and the rest is moved on less often. Planets and other stars feel the gas as one body at its centre of mass. If a self-bound core survives the pass, holds its mass steady for 3 of its own dynamical times and is moving away, it becomes a point star again with the mass it kept.',
      `Several stars can be gas at once, up to ${SPH_MAX_POOLS}. When another star needs room, the gas already there is simulated with fewer, heavier particles, so that every star gets about an equal share: each group of close neighbours becomes one particle with the group's mass and momentum, and the motion inside the group becomes heat.`,
    ].join('\n\n'),
    approximations: [
      'With a time step for each particle, gas on a long step is moved with the forces it felt at the start of that step, and momentum and energy are no longer kept exactly by the stepping; a particle closing in on others from outside their reach is watched so that it cannot pass through them unseen.',
      'A star that makes room for another is made coarser at that moment: its mass, momentum and energy of motion and heat are kept, but its own gravity on scales smaller than a merged group is not.',
      'The gas pulls on itself by Newton\'s law; only the hole\'s pull on the gas is relativistic, which is good while the gas is far lighter than the hole.',
      'Every particle sums over every other one, which on a desktop graphics card fits 16,384 particles at most; more would need a neighbour search.',
      'The rest of the scene feels the gas as a single body at its centre of mass, not as a stream.',
      'Whether a core survives is judged by an estimate of which gas is bound to itself, so a core of a few percent of the star may be called destroyed when it is not.',
    ],
    sources: [TEJEDA_2017, PRICE_2012, GUILLOCHON_2013, SPRINGEL_2005, SAITOH_2009, PRICE_2018],
  },
  {
    id: 'gas-cooling',
    feature: 'fluid',
    title: 'Does the gas keep its heat?',
    order: 61,
    body: [
      'Where the returning stream strikes the gas still falling in, the collision turns motion into heat. What the gas does with that heat decides what the hole is fed. Simulations bracket it with two limits, and the disruption panel lets you pick one.',
      'Radiates its heat (shown unless you choose otherwise): the heat a shock makes is radiated at once, so each bit of gas keeps the entropy it started with. The collisions then only take motion away, the orbits shrink and round off, and the gas winds into a thin ring at about twice the closest distance, from which it is eaten. This is the choice that shows how a hole comes to eat a star, which is why it is the default.',
      'Keeps its heat: every bit of shock heat stays in the gas, as in the first version of this fluid. The gas then puffs up into a thick, hot cloud round the hole instead of a ring.',
      'Real gas lies between the two, closer to radiating when it is dense and opaque enough to glow but not so opaque that the light is trapped. In both, a ring needs several orbits of the star to settle. The collisions force tiny time steps where they happen; with a time step for each particle the rest of the gas does not wait for them, and on a desktop graphics card the ring forms in about a minute.',
    ].join('\n\n'),
    approximations: [
      'Radiated heat is simply removed: no light is followed, it pushes on nothing and it heats nothing else.',
      'The two choices are the limits simulations use, not a model of how fast real debris cools.',
      'With 16,384 particles at most, the ring is a few particles thick, so how thin it gets is set by the resolution, not by the physics.',
    ],
    sources: [BONNEROT_2016, PRICE_2024],
  },
  {
    id: 'gas-feeds-disk',
    feature: 'fluid',
    title: 'How fast the hole eats, and its disk',
    order: 62,
    body: [
      'Every particle that crosses the horizon is counted. The disruption panel turns the count into a rate and divides it by the Eddington rate, the rate whose light would push on the gas as hard as the hole pulls. Fed straight from returning gas, the rate falls about as t to the -5/3 after its peak, the same law the returning gas follows.',
      'The hole\'s disk follows that rate: it brightens over about one orbit at the ring and, once the gas stops falling in, fades twice as fast and is gone within a few orbits. A hole that had no disk gains one while it eats at more than 1 percent of its Eddington rate and loses it again below 0.3 percent; a hole with a disk has it fed above its own rate. Its outer edge is put inside the ring, about twice the closest distance.',
      'A star that falls straight in, with no closest approach outside the horizon, is swallowed whole: the tide stretches it on the way, but no stream forms, no gas is made and no disk is fed. Its light falls in with it.',
    ].join('\n\n'),
    approximations: [
      'The disk is the thin, steady disk of the picture, made brighter by the rate; the real flow round a freshly fed hole is thick and far from steady.',
      'The disk is not fed through a viscous disk: it follows what crosses the horizon, rising over one orbit and falling over half of one, so it rises and falls far faster than a real one would.',
      'A disk the gas makes fades in over about a quarter of an orbit at the ring when it first appears, from very faint up to the rate it is fed at, so that it does not switch on at full brightness between two frames. That fade is for the eye, not physics.',
      'Rates above 100 times Eddington are shown as 100, the most a scene can hold.',
      'A disk the gas made is drawn out to about two thirds of the way to the ring the gas settles into, so that the ring shows outside it; where that edge lies is a choice for the picture, not a calculation.',
    ],
    sources: [BONNEROT_2016, LODATO_2009],
  },
];
