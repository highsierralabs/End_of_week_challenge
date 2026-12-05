// What the visitor is told about mergers: the three stages, the remnant, the kick, the ringing,
// the wave formula and what is only illustration (architecture.md sections 5.6 and 5.10). The
// notes panel (plan T18) collects this file by its name.
//
// The one thing to know before changing anything: every number in these texts is asserted in
// tests/physics/merger (the test named beside it in notes.test.ts), and every approximation
// the code makes is listed here; an approximation that is not here is a defect. Text is plain:
// `*emphasis*` and lines starting with "- " are the only markup.
import { type PhysicsNote, type Source } from '../../contracts/notes';

const HOFMANN: Source = {
  cite: 'Hofmann, Barausse and Rezzolla 2016',
  where: 'The final spin from binary black holes in quasi-circular orbits. The Astrophysical Journal Letters 825, L19',
  doi: '10.3847/2041-8205/825/2/L19',
  arxiv: '1605.01938',
};
const BARAUSSE: Source = {
  cite: 'Barausse, Morozova and Rezzolla 2012',
  where: 'On the mass radiated by coalescing black-hole binaries. The Astrophysical Journal 758, 63',
  arxiv: '1206.3803',
};
const GEROSA: Source = {
  cite: 'Gerosa and Kesden 2016',
  where: 'PRECESSION: Dynamics of spinning black-hole binaries with python. Physical Review D 93, 124066 (section V C collects the kick formula used here)',
  doi: '10.1103/PhysRevD.93.124066',
  arxiv: '1605.01067',
};
const GONZALEZ: Source = {
  cite: 'Gonzalez, Sperhake, Bruegmann, Hannam and Husa 2007',
  where: 'Total recoil: the maximum kick from nonspinning black-hole binary inspiral. Physical Review Letters 98, 091101',
  arxiv: 'gr-qc/0610154',
};
const CAMPANELLI: Source = {
  cite: 'Campanelli, Lousto, Zlochower and Merritt 2007',
  where: 'Large merger recoils and spin flips from generic black-hole binaries. The Astrophysical Journal 659, L5',
  arxiv: 'gr-qc/0701164',
};
const LOUSTO: Source = {
  cite: 'Lousto and Zlochower 2011, 2013',
  where: 'Hangup kicks: Physical Review Letters 107, 231102. Cross kicks: Physical Review D 87, 084027 (their coefficients were taken as Gerosa and Kesden 2016 list them; the two papers themselves were not read for this build)',
  arxiv: '1108.2009',
};
const BERTI: Source = {
  cite: 'Berti, Cardoso and Will 2006',
  where: 'On gravitational-wave spectroscopy of massive black holes with the space interferometer LISA. Physical Review D 73, 064030 (tables VIII, IX and X)',
  arxiv: 'gr-qc/0512160',
};
const MCWILLIAMS: Source = {
  cite: 'McWilliams 2019',
  where: 'Analytical black-hole binary merger waveforms. Physical Review Letters 122, 191102',
  doi: '10.1103/PhysRevLett.122.191102',
  arxiv: '1810.00040',
};
const BLANCHET: Source = {
  cite: 'Blanchet 2014 (revised 2024)',
  where: 'Post-Newtonian theory for gravitational waves. Living Reviews in Relativity 17, 2 (section 1.1.2, the quadrupole formulas)',
  doi: '10.12942/lrr-2014-2',
  arxiv: '1310.1528',
};

const KAMARETSOS: Source = {
  cite: 'Kamaretsos, Hannam, Husa and Sathyaprakash 2012',
  where: 'Black-hole hair loss: learning about binary progenitors from ringdown signals (arXiv version 3, January 2012; equations 32 to 34)',
  arxiv: '1107.0854',
};

export const notes: PhysicsNote[] = [
  {
    id: 'merger-three-stages',
    feature: 'merger',
    title: 'Inspiral, merger, ringdown',
    order: 20,
    body: [
      'Two black holes in orbit lose energy to gravitational waves and spiral together. The story has three parts.',
      '- *Inspiral.* The orbit shrinks, slowly and then quickly. This part is the simulation itself: the holes move under equations that include the loss to waves, and the wave you see comes from their motion.\n- *Merger.* In the last orbit or two the holes move at a third of the speed of light and more, and the equations of the inspiral stop being valid. Only supercomputer simulations of Einstein\'s full equations follow this part.\n- *Ringdown.* The single hole that forms is distorted at first. It rings like a struck bell, at a pitch set only by its mass and spin, and the ringing dies away within a few cycles.',
      'When the two holes are twelve gravitational radii of their total mass apart, where an orbit in Newton\'s theory would move at 29 percent of light speed, the simulation hands the pair over to a model. The model first continues the rising chirp of the last dozen orbits, starting from the frequency the simulated orbit had and rising at the rate the simulated orbit was rising. From the frequency of the last stable orbit around the hole that is about to form, it follows a published model of the merger: the wave rises to its peak and ends in the ringing of the new hole.',
      'A "fit to supercomputer simulations" means this: research groups have run hundreds of full simulations for different masses and spins, and others have found short formulas that reproduce their results. This sandbox uses the formulas; it does not solve Einstein\'s equations for the merger itself.',
    ].join('\n\n'),
    approximations: [
      'The merger and ringdown wave is a model (the "backwards one-body" form of McWilliams 2019), not a solution of Einstein\'s equations. It is used as its author does, from about the last stable orbit of the remnant: about 15 M before the peak for equal masses.',
      'Between hand-over and that point (about twelve orbits for equal masses, more for unequal ones) the frequency rises by the lowest-order chirp law of Peters, which at hand-over agrees with the simulated orbit\'s own rate to a few percent, and the strength of the wave is that of a circular orbit by the quadrupole formula. This bridge is our own, not part of the published model, and the two holes shown during it are placed by formula, not simulated.',
      'The strength of the wave is adjusted gradually, by up to half either way, so that the total energy radiated agrees with the published fit for the remnant\'s mass: for equal masses without spin it ends about a sixth lower than the quadrupole formula alone would give. For mass ratios of ten to one and beyond the energy cannot always be made to agree, and the result says so.',
      'The simulated inspiral makes only the main pattern of the wave (the quadrupole, two cycles per orbit). The merger model also carries the weaker higher harmonics of unequal holes (see the note on harmonics), and they take their share of the energy.',
      'The last orbits are too quick. The chirp after hand-over is the lowest-order law, which runs ahead of the real thing close in: for GW150914 the signal takes about 0.16 s here from 35 Hz to its peak, where about 0.2 s was observed.',
      'The hand-over is at twelve gravitational radii because the simulation is at its best down to there. Closer in, its highest-order terms are faded out to keep its equations well behaved, and a pair left to it closes about three times too fast by eight gravitational radii.',
    ],
    sources: [MCWILLIAMS, BARAUSSE],
  },
  {
    id: 'merger-remnant',
    feature: 'merger',
    title: 'What is left: lighter, and spinning',
    order: 30,
    body: [
      'The hole that forms is lighter than the two that made it. The difference left as gravitational waves: energy has mass. Two equal holes without spin lose about 4.8 percent of their total mass, most of it in the last moments. Spins aligned with the orbit hold the pair together longer and raise the loss, to about 10 percent at most.',
      'The new hole spins even if its parents did not. The two holes carried angular momentum in their orbit, and what the waves did not take away ends up as the spin of the remnant. For two equal holes without spin the result is 0.69 of the largest spin a hole can have, whatever their mass. That is why the remnants of the mergers detected so far cluster near 0.7.',
      'For the first detection, GW150914, holes of about 36 and 31 solar masses give by these formulas a remnant of about 63 solar masses spinning at 0.68, in agreement with the published analysis.',
      'A planet or star in orbit round the pair feels the loss: after the merger it circles a lighter body.',
    ].join('\n\n'),
    approximations: [
      'The remnant\'s mass and spin come from published fits to numerical-relativity simulations, good to about 0.002 in spin for spins along the orbit\'s axis and about 0.006 for tilted spins, and to about half a percent of the total mass.',
      'The fits are for pairs that spiral together on nearly circular orbits. A head-on or unbound meeting still gets them, and the result is flagged as outside their range.',
      'A pair that meets with less orbital angular momentum than a circular inspiral brings to the plunge gives the remnant only what it has: a head-on collision of holes without spin makes a hole without spin, as its symmetry demands, and a nearly head-on one a slowly spinning hole. In between, no angular momentum is taken to be radiated (our choice), which overestimates the spin of fast grazing collisions.',
      'The energy radiated is the circular inspiral\'s fit whatever the meeting: a head-on collision really radiates far less (well under one percent of the mass), so its wave here is too strong.',
      'For a pair that plunges without orbiting first, the peak of the wave is placed at the time its Newtonian relative orbit takes to reach its closest approach (our choice): an estimate, good to some tens of percent.',
      'Mass ratios beyond four to one and spins above 0.95 are flagged as outside the calibrated range; the formulas are built to be exact for a vanishingly light companion and are extrapolated between.',
      'The remnant\'s spin is given the direction of the pair\'s total angular momentum at hand-over, which simulations find kept to within a few degrees in most cases.',
      'The fits take the two spins as they are at hand-over. Before that the spins precess under the spin-orbit and spin-spin terms of the inspiral (Kidder 1995); from hand-over they are held fixed.',
    ],
    sources: [HOFMANN, BARAUSSE],
  },
  {
    id: 'merger-kick',
    feature: 'merger',
    title: 'The kick',
    order: 40,
    body: [
      'Gravitational waves carry momentum as well as energy. If the merger radiates more strongly in one direction than the opposite one, the remnant recoils the other way, like a gun.',
      'Unequal masses alone give a kick in the plane of the orbit of at most about 175 km/s, for a mass ratio near 0.36. Two equal holes without spin give none: the pattern is symmetric.',
      'Spins change the picture. The largest kicks come from equal holes whose spins lie in the orbital plane and point opposite ways: the remnant is thrown along the orbit\'s axis at up to about 3,700 km/s by the formula used here, and somewhat more when the spins are also partly tilted towards the axis. That is fast enough to leave a large galaxy.',
      'How large such a kick is depends on where in their final orbit the two holes are when they merge: the same pair can get the full kick, none, or the opposite one. In nature that phase is as good as random. Here it is taken from where the simulated holes are at hand-over, so the same scene always gives the same kick.',
    ].join('\n\n'),
    approximations: [
      'The kick is a published fit to simulations. Its dependence on the orbital phase at merger is real, but the phase used here is that of the simulated orbit at hand-over, not a prediction of the true phase.',
      'The direction of the kick within the orbital plane is likewise set by the holes\' positions at hand-over (our choice; the published formula gives the size).',
      'The formula gives only the final kick; in a real merger it builds up over the last orbit and the ringing.',
    ],
    sources: [GEROSA, GONZALEZ, CAMPANELLI, LOUSTO],
  },
  {
    id: 'merger-ringdown',
    feature: 'merger',
    title: 'The ringing of a new black hole',
    order: 50,
    body: [
      'A black hole that has just formed is not yet the smooth object of the textbooks. It sheds its distortion as gravitational waves of a definite pitch that fade quickly, as a bell does, except that the pitch and the fading depend on nothing but the hole\'s mass and spin.',
      'A heavier hole rings lower: the pitch goes as one over the mass. A faster spin raises the pitch and makes the ringing last longer. The ringing is brief: for a hole without spin the wave fades by the factor e (2.7) in about two thirds of a cycle, and for one spinning at 0.7 in about one cycle.',
      'The remnant of GW150914, about 62 solar masses spinning at 0.67, rings at about 250 Hz as measured on Earth, near the B below middle C. A remnant of a hundred million solar masses with the same spin would ring about once every hour and a half.',
    ].join('\n\n'),
    approximations: [
      'The ringing frequency and decay come from a fit to the exact values, good to about 2 percent in frequency and 1 percent in decay for spins up to 0.99.',
      'Each harmonic rings in its longest-lived tone only. A real ringdown starts with faster-fading overtones mixed in.',
      'A remnant that ends up spinning against the orbit that made it (a light hole that fell the wrong way into a fast spinner) is given the counter-rotating tone of the same fit.',
    ],
    sources: [BERTI],
  },
  {
    id: 'waves-quadrupole',
    feature: 'waves',
    title: 'Where the wave comes from',
    order: 10,
    body: [
      'Any masses that move in a changing, lopsided way make gravitational waves. To lowest order the wave is given by how the system\'s quadrupole moment (a measure of how its mass is spread out along each direction) changes in time: the strain far away is twice its second time derivative divided by the distance, in units where the constant of gravity and the speed of light are one. Einstein derived this in 1918.',
      'The simulation applies that formula to every massive body in the scene at every moment, so anything you build radiates: an eccentric pair gives a burst at each close pass, a star whipping round a hole a single pulse, three holes a tangle.',
      'A circular pair gives a wave at twice its orbital frequency. Seen face-on, the two polarisations are equally strong; seen edge-on, only one is left, at half the strength.',
      'The numbers are tiny. For GW150914, at about 1.4 billion light years, the formula gives a strain of about 6 x 10^-22 at hand-over and about 2 x 10^-21 at the peak for an observer looking down the orbit\'s axis. The detectors, which were not placed that well, measured a peak of 1.0 x 10^-21: a change in length of one part in a thousand billion billion.',
    ].join('\n\n'),
    approximations: [
      'The quadrupole formula is the lowest order in the speed of the sources. For the last orbits before a merger the true wave differs by tens of percent in strength, and has higher harmonics the formula leaves out.',
      'The energy and angular momentum the waves carry are computed from the same formula with Newtonian accelerations; they are for the read-outs, and the orbit itself shrinks by the post-Newtonian force of the dynamics.',
      'The wave of a merger is shown against the simulation\'s own clock: the travel time to the observer is left out.',
    ],
    sources: [BLANCHET],
  },
  {
    id: 'merger-harmonics',
    feature: 'waves',
    title: 'Higher harmonics: the overtones of an unequal pair',
    order: 15,
    body: [
      'The main wave of a pair in orbit comes from its quadrupole and has two cycles per orbit. A pair of unequal holes also makes weaker waves at other multiples of its orbital frequency, as a plucked string sounds overtones above its note. The strongest are three cycles per orbit, at 1.5 times the main pitch (a musical fifth above it), one cycle per orbit at half the pitch, and four cycles per orbit at twice it.',
      'Two equal holes make no odd harmonics at all: turning the pair half a turn changes nothing, so a pattern that repeats once or three times per orbit cannot arise. The more unequal the pair, the louder the overtones. GW190412, a pair of about 30 and 8 solar masses, was the first detection in which the three-per-orbit harmonic was clearly heard.',
      'Each harmonic ends in the ringing of the new hole in a tone of its own. For a remnant spinning at 0.67 the three-per-orbit tone rings at about 1.6 times the main one, a little sharper than the fifth it had during the inspiral. For holes of GW190412\'s masses it rings at about a quarter of the main tone\'s strength.',
      'The harmonics are loudest seen from the side of the orbit and vanish seen straight down its axis.',
      'Harmonics also explain the kick. The unequal pair\'s main wave and its overtones interfere, so more momentum leaves on one side than the other. The kick formula used here was fitted to simulations that contain every harmonic, so the kick already includes them: the harmonics added to the model are not used to compute a second kick.',
    ].join('\n\n'),
    approximations: [
      'Before the merger the strength of each harmonic is the leading term of post-Newtonian theory for a circular orbit without spins; the full theory adds corrections of order the orbital speed squared.',
      'In the ringdown the strengths come from fits to simulations of pairs without spins and mass ratios from 1 to 11 (Kamaretsos and others 2012). Spins change them, and beyond 11 to 1 the fits are extrapolated. Close to equal masses the fits rise steeply, and no simulation between 1 to 1 and 2 to 1 held them.',
      'Between the two, from the start of the published merger model to ten total masses after the peak, the strength is carried smoothly from one to the other, and each harmonic\'s pitch is carried from its inspiral value to its ringing tone in step with the main wave (our choice).',
      'The harmonics take their share of the energy the remnant\'s fit says was radiated, so the main wave is a little weaker than it would be alone. For GW190412\'s masses they carry about 12 percent of the model\'s energy.',
      'The harmonics enter the wave record only when the merger model takes over, faded in over its first orbit: the simulated orbits before that make the main wave alone. The sound is made from the record with them; the strain trace and spectrogram show them too; the grid and the slice show the main wave only. The (4,4) harmonic is in the energy and the model\'s list of tones but in no record. A pair that plunges without orbiting gets no harmonics at all.',
    ],
    sources: [BLANCHET, KAMARETSOS, BERTI],
  },
  {
    id: 'merger-illustrative',
    feature: 'merger',
    title: 'What is only illustration in a merger',
    order: 60,
    body: [
      'Some of what you see during a merger is drawn to help the eye and is not a prediction.',
      '- *The path of the two holes after hand-over.* The picture keeps showing two holes circling ever closer until the peak of the wave. Their angle follows the model wave; their distance follows from the wave\'s frequency by Kepler\'s law at first and is then simply shrunk smoothly to zero. There is no well-defined distance between two horizons that are merging.\n- *The moment of merging.* The two holes become one in the picture at the peak of the wave. In a full simulation a common horizon forms within a few light-crossing times of that moment.\n- *The kick\'s direction and its phase-dependent part*, as the note on kicks explains.',
      'What is not illustration: the remnant\'s mass and spin, the pitch and decay of the ringing, and the total energy radiated, which come from published fits and are as good as the fits are.',
    ].join('\n\n'),
    approximations: [
      'The separation of the two holes between hand-over and the peak is illustrative: it follows Kepler\'s relation to the model\'s frequency at first and is then brought smoothly to zero.',
    ],
    sources: [],
  },
];
