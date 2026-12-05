// What the tidal module computes and what it approximates, in a visitor's words (architecture.md
// section 5.10). The notes panel (plan T18) collects this list through the registry.
//
// The one thing to know before changing anything: an approximation that exists in the code but
// not in this file is a defect, and every number in these paragraphs is one the code computes:
// tests/physics/tidal/notes.test.ts recomputes each and looks for it in the text. Change a
// threshold or a constant and the sentence that quotes it changes in the same edit. Text is
// plain; the panel never treats it as HTML.
import { type PhysicsNote, type Source } from '../../contracts/notes';

const HILLS_1975: Source = { cite: 'Hills 1975', where: 'Nature 254, 295', doi: '10.1038/254295a0' };
const REES_1988: Source = { cite: 'Rees 1988', where: 'Nature 333, 523', doi: '10.1038/333523a0' };
const KESDEN_2012: Source = { cite: 'Kesden 2012', where: 'Physical Review D 85, 024037', arxiv: '1109.6329' };
const MUMMERY_2024: Source = { cite: 'Mummery 2024', where: 'Monthly Notices of the Royal Astronomical Society (2024), arXiv:2312.00557', arxiv: '2312.00557' };
const GUILLOCHON_2013: Source = { cite: 'Guillochon and Ramirez-Ruiz 2013', where: 'Astrophysical Journal 767, 25', arxiv: '1206.2350' };
const MACLEOD_2012: Source = { cite: 'MacLeod, Guillochon and Ramirez-Ruiz 2012', where: 'Astrophysical Journal 757, 134', arxiv: '1206.2922' };
const LODATO_2009: Source = { cite: 'Lodato, King and Pringle 2009', where: 'Monthly Notices of the Royal Astronomical Society 392, 332', arxiv: '0810.1288' };
const STONE_2013: Source = { cite: 'Stone, Sari and Loeb 2013', where: 'Monthly Notices of the Royal Astronomical Society (2013), arXiv:1210.3374', arxiv: '1210.3374' };
const CHANDRASEKHAR_1939: Source = {
  cite: 'Chandrasekhar 1939',
  where: 'An Introduction to the Study of Stellar Structure, chapter IV, table 4, as reproduced in the course notes of J. E. Tohline',
  url: 'https://www.phys.lsu.edu/faculty/tohline/courses/ASTR7741.03/Polytropes.html',
};
const PRICE_2012: Source = { cite: 'Price 2012', where: 'Journal of Computational Physics 231, 759', arxiv: '1012.1885' };
const PRICE_MONAGHAN_2007: Source = { cite: 'Price and Monaghan 2007', where: 'Monthly Notices of the Royal Astronomical Society (2007), arXiv:astro-ph/0610872', arxiv: 'astro-ph/0610872' };
const SPRINGEL_2005: Source = { cite: 'Springel 2005', where: 'Monthly Notices of the Royal Astronomical Society 364, 1105', arxiv: 'astro-ph/0505010' };

export const notes: PhysicsNote[] = [
  {
    id: 'tidal-radius',
    feature: 'fluid',
    title: 'When a star is pulled apart',
    order: 10,
    body: [
      'A black hole pulls harder on the near side of a star than on the far side. Far away the difference is nothing. Close in it grows until it beats the gravity that holds the star together. The distance where that happens is the *tidal radius*: the star\'s own radius times the cube root of how many times heavier the hole is.',
      'For the Sun and Sagittarius A*, the hole at the centre of our galaxy, the tidal radius is about 0.76 au, three quarters of the distance from the Earth to the Sun and about 9 times the size of the hole\'s horizon. A puffed-up giant comes apart much farther out; a white dwarf has to come far closer.',
      'How deep a pass goes is counted by its *penetration factor*, the tidal radius divided by the closest approach. Computer models of such passes find that a star like the Sun starts to lose gas at about 0.6 and is destroyed completely from about 1.85. A small star that is stirred all the way through is less tightly packed at its centre: it starts to lose gas at about 0.5 and is destroyed from about 0.9. In between, the outer layers are stripped and a smaller star flies on.',
    ].join('\n\n'),
    approximations: [
      'The four numbers come from published simulations of stars on open orbits past a hole of a million solar masses, with Newton\'s gravity; they are used here for every hole and every orbit.',
      'Each kind of star is one of two idealised gas balls (see "What the star is made of"); a real star of the same mass and size may hold together a little longer or less long.',
      'A giant star is treated like the others, but its small, dense core would in truth survive any pass.',
      'All of this assumes the hole is far heavier than the star, so that the hole stays put while the star swings past it. Here a hole must weigh at least ten times as much as the star for an encounter to count as a tidal disruption; below that the two are left to move as point bodies, and a hole that meets a heavier star sinks into it rather than tearing it into a stream. The line at ten times is this build\'s choice, the same one it uses for a star pulled apart by a heavier star, not a published limit.',
    ],
    sources: [HILLS_1975, GUILLOCHON_2013, MACLEOD_2012],
  },
  {
    id: 'tidal-swallowed-whole',
    feature: 'fluid',
    title: 'Why a big enough hole swallows a star whole',
    order: 20,
    body: [
      'The tidal radius grows only as the cube root of the hole\'s mass, while the horizon grows in step with the mass. So for a heavy enough hole the tidal radius lies inside the horizon: the star is still whole when it crosses, and nothing that happens afterwards can be seen. No flare, no debris.',
      'The mass where the two meet is called the Hills mass. For the Sun it is about 110 million solar masses. For a white dwarf with the mass and size of Sirius B it is about 80,000: only small black holes can pull a white dwarf apart.',
      'Spin changes this. A spinning hole has a smaller horizon and lets a star that goes round with the spin pass closer without being caught. A calculation with the hole\'s full gravity, for a star arriving in the plane of the spin, gives about 90 million solar masses for the Sun with no spin and about 630 million at a spin of 0.998, the fastest the editor allows.',
      'When a star you throw is swallowed whole, the program does not turn it into gas: it stays a point until it is gone, and the panel says why.',
    ].join('\n\n'),
    approximations: [
      'The test the program applies is the simple one: the tidal radius from Newton\'s gravity against the true horizon radius for the hole\'s spin.',
      'The figures for a spinning hole use a stricter test of "pulled apart" than the simple one, which is why they give 90 million and not 110 million without spin; both are estimates that leave out the star\'s inner structure and its own rotation.',
      'A star on a tilted orbit round a fast-spinning hole can survive up to a hole about one and a half times heavier still; that case is not computed.',
    ],
    sources: [HILLS_1975, KESDEN_2012, MUMMERY_2024],
  },
  {
    id: 'tidal-debris',
    feature: 'fluid',
    title: 'Why half the star escapes, and when the rest comes back',
    order: 30,
    body: [
      'As the star crosses the tidal radius it stops being one body. Each part of it from then on follows its own orbit round the hole. The side nearer the hole sits deeper in the hole\'s gravity and ends up bound to it; the far side has energy to spare and leaves for good. The star arrived with almost exactly the energy that divides the two, so about half its gas goes each way.',
      'The bound half stretches into a long stream. The most tightly bound gas comes back first: for the Sun and a hole of a million solar masses, about 41 days after the disruption. Gas on wider orbits follows later and later, and if the gas is spread evenly over the orbital energies, the rate at which it returns falls off as the time to the power -5/3. The panel draws that line beside the rate measured from the simulated gas.',
      'At its peak the simple law brings gas back about 77 times faster than a hole of a million solar masses can take it in while shining at its limit (the Eddington rate, explained with the disk). Heavier holes are fed more gently.',
    ].join('\n\n'),
    approximations: [
      'The spread of orbital energies is an estimate good to a factor of order one: the hole\'s pull changes by that much across the star at the tidal radius.',
      'An even spread over energy is the simplest assumption. Simulations find the return rate rises to its peak more slowly and, when a core of the star survives, falls off faster than the -5/3 law.',
      'The measured curve assumes each particle of gas now moves freely on a simple closed orbit, ignoring pressure, the stream striking itself, and the hole\'s spin.',
    ],
    sources: [REES_1988, LODATO_2009, STONE_2013, GUILLOCHON_2013],
  },
  {
    id: 'tidal-star-model',
    feature: 'fluid',
    title: 'What the star is made of',
    order: 40,
    body: [
      'A real star\'s inside is the outcome of nuclear burning, convection and billions of years of history. Here a star is a *polytrope*: a ball of gas in balance between its own gravity and its pressure, where the pressure depends on the density alone through a fixed power. One number, the index, says how strongly the gas is gathered towards the centre.',
      'Two indices are used. Index 1.5 describes stars that are stirred by convection all the way through, such as red dwarfs, and also brown dwarfs and white dwarfs; its centre is about 6 times denser than the star\'s average. Index 3 describes stars like the Sun, whose energy leaves mostly as light; its centre is about 54 times denser than the average, so it has a tough core inside a thin outer part.',
      'When a star is turned into gas particles, they are laid down so that the density follows the polytrope from centre to surface, with the temperature that keeps it in balance.',
    ].join('\n\n'),
    approximations: [
      'Which index a kind of star gets is a choice of this build, not a measurement.',
      'A red giant is given index 3. In truth it is a tiny, very dense core inside a huge thin envelope, millions of times denser at the centre than on average; neither index describes that, and the core is not modelled.',
      'The gas is treated as a simple ideal gas throughout; radiation pressure, which matters in the heaviest stars, is left out.',
    ],
    sources: [CHANDRASEKHAR_1939, GUILLOCHON_2013, MACLEOD_2012],
  },
  {
    id: 'tidal-sph',
    feature: 'fluid',
    title: 'Gas as particles',
    order: 50,
    body: [
      'The gas of a disrupted star is followed by a method called smoothed-particle hydrodynamics. The star is divided into particles of equal mass, each standing for a blob of gas that is smeared out over its neighbours. Density at a point is found by adding up the blobs that overlap there; pressure pushes particles apart where the gas is squeezed, and every particle pulls on every other by gravity.',
      'On a desktop GPU the star is 8,192 particles (16,384 at the ultra quality setting); on a phone, 2,048. With 8,192 particles each one of the Sun\'s carries about 41 times the mass of the Earth.',
      'That is enough to show the star stretching into a stream, about half of it leaving and half returning, a surviving core in a shallow pass, and the returning gas swinging round the hole and gathering into a ring.',
      'It is not enough for fine detail. The real stream becomes far thinner than the spacing between particles. Shock waves are smeared over a few particles and are a little too gentle. Late on, only a handful of particles return per interval, so the measured return rate turns ragged. The gas neither shines nor is pushed by light, and it has no magnetic fields.',
    ].join('\n\n'),
    approximations: [
      'A fluid made of at most 16,384 particles cannot show structure smaller than the distance between neighbouring particles.',
      'Shocks are handled with an artificial stickiness between approaching particles, the standard device of the method; it spreads a shock over a few particle spacings.',
      'A particle\'s gravity is softened at short range, over the same distance as its blob of gas, so two particles never pull on each other without limit.',
    ],
    sources: [PRICE_2012, PRICE_MONAGHAN_2007, SPRINGEL_2005],
  },
];
