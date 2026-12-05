// What the Roche system computes and what it approximates, in a visitor's words (plan T34,
// backlog B11; architecture.md section 5.10). The notes panel collects this list through the
// registry.
//
// The one thing to know before changing anything: every number in these paragraphs is one the
// code computes, and tests/sim/systems/roche/notes.test.ts recomputes each and looks for it in
// the text. Change a coefficient or a threshold and the sentence that quotes it changes in the
// same edit. Text is plain; the panel never treats it as HTML.
import { type PhysicsNote, type Source } from '../../../contracts/notes';

const CHANDRASEKHAR_1963: Source = { cite: 'Chandrasekhar 1963', where: 'Astrophysical Journal 138, 1182 (the equilibrium and the stability of the Roche ellipsoids), not opened for this build', doi: '10.1086/147716' };
const SUMIDA_2020: Source = { cite: 'Sumida, Ishizawa, Hosono and Sasaki 2020', where: 'Astrophysical Journal (2020), section 3.1, eq. 10, which restates the fluid limit', arxiv: '2005.06744' };
const STONE_2013: Source = { cite: 'Stone, Sari and Loeb 2013', where: 'Monthly Notices of the Royal Astronomical Society (2013), arXiv:1210.3374, section 2 and eq. 3', arxiv: '1210.3374' };
const WAHL_2017: Source = { cite: 'Wahl et al. 2017', where: 'Geophysical Research Letters 44, 4649', arxiv: '1707.01997' };

export const notes: PhysicsNote[] = [
  {
    id: 'roche-limit',
    feature: 'fluid',
    title: 'When a planet is torn apart',
    order: 110,
    body: [
      'A planet that comes too close to a black hole, a star or a much bigger planet is pulled apart by the difference between the pull on its near side and on its far side. The distance where that happens is the *Roche limit*: the planet\'s radius times the cube root of how many times heavier the other body is, times a number that depends on what the planet is made of.',
      'A giant of gas or ice can flow. It is stretched into an egg, the stretching makes the tide stronger still, and it cannot hold together inside about 2.455 times that distance: the fluid limit of Chandrasekhar. A rocky or icy body is taken to be stiff; a stiff ball loses its loose surface where the tide equals its surface gravity, at about 1.26 times that distance. Here a planet counts as a giant when it has at least 10 Earth masses and a mean density below 2.5 grams per cubic centimetre: Jupiter, Saturn, Uranus and Neptune are giants, the Earth, Mars, the Moon and the moons of Jupiter are not.',
      'Inside its limit the planet is torn where its debris\' orbits are settled: as it reaches the plain tidal radius (the same distance with the number 1) on a deep pass, or at its closest approach on a shallower one. For Jupiter and a hole of ten solar masses the fluid limit is about 3.8 million km and the planet comes apart at about 1.5 million km. A hole heavy enough that the limit lies inside its horizon swallows the planet whole, and a star or planet whose surface lies outside the limit is hit before the tide can tear.',
    ].join('\n\n'),
    approximations: [
      'Real rock has strength and friction, so the limit of a rocky planet lies somewhere between the stiff value used here and the fluid one; which depends on the body.',
      'The fluid limit is worked out for a planet of even density turning once per orbit; a centrally condensed giant on a fast pass can come somewhat closer before it is torn, and may lose only its outer layers.',
      'Whether a planet is a giant is decided by two round thresholds, not by what it is made of.',
      'The planet is torn in one instant, all of it; nothing is stripped bit by bit, and no core is kept.',
    ],
    sources: [CHANDRASEKHAR_1963, SUMIDA_2020, STONE_2013],
  },
  {
    id: 'roche-debris',
    feature: 'fluid',
    title: 'What becomes of a torn planet',
    order: 111,
    body: [
      'The torn planet is taken out of the scene and its matter goes on as thousands of small pieces, laid out through the planet\'s volume: evenly for a rocky body, crowded towards the centre for a giant. Every piece starts with the planet\'s own velocity. The pieces nearer the black hole are a little deeper in its pull, so they are more tightly bound to it than the far ones, by about the hole\'s pull across one planet radius. That small difference is all it takes: the near half falls back on tighter orbits, the far half flies out, and the cloud shears into a long stream that wraps round the hole into a ring.',
      'No core is kept. Jupiter\'s heavy elements seem to be spread through a dilute core over a large part of the planet rather than packed in a small ball, so there is nothing compact to survive.',
    ].join('\n\n'),
    approximations: [
      'The pieces are test particles: each feels the black hole, the stars and the planets, but not the other pieces, so the stream does not clump into new moons and its own gravity does not hold it together.',
      'The planet\'s mass vanishes from the scene when it is torn; the debris pull on nothing.',
      'The pieces are neither heated nor squeezed, they do not collide, and they do not glow: they are drawn as dots in the planet\'s colour.',
      'The planet\'s own spin is left out, and a rocky planet is taken to be of even density, without its iron core.',
      'A giant\'s density follows a simple textbook profile (a polytrope of index 1), which is close to Jupiter\'s but not exact.',
      'At most four torn planets are drawn at once; a fifth replaces the oldest.',
    ],
    sources: [STONE_2013, WAHL_2017, SUMIDA_2020],
  },
];
