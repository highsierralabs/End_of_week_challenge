// What the visitor is told about the wave history: the one record of the scene's gravitational
// waves that the rippling grid, the slice, the strain panel and the sound all read (plan T25,
// architecture.md section 5.10). The notes panel (plan T18) collects this file by its name; the
// formula itself is explained in plan T24's note "Where the wave comes from".
//
// The one thing to know before changing anything: every approximation src/sim/systems/gw makes
// must be in the `approximations` list below; tests/sim/systems/gw/notes.test.ts looks for them
// and holds the numbers in the text against the constants of the code. Text is plain:
// `*emphasis*` and lines starting with "- " are the only markup.
import { type PhysicsNote, type Source } from '../../../contracts/notes';

const BLANCHET: Source = {
  cite: 'Blanchet 2014 (revised 2024)',
  where: 'Post-Newtonian theory for gravitational waves. Living Reviews in Relativity 17, 2 (section 1.1.2, the quadrupole formulas)',
  doi: '10.12942/lrr-2014-2',
  arxiv: '1310.1528',
};

export const notes: PhysicsNote[] = [
  {
    id: 'waves-history',
    feature: 'waves',
    title: 'One record of the waves, for every display',
    order: 20,
    body: [
      'The grid that ripples, the coloured slice, the strain trace and the sound all show the same thing in different ways. So they all read one record: the *wave history*, kept by the simulation for every scene, whether or not anything in it is merging.',
      'The history holds one quantity, sampled at even steps of the simulation\'s time: how fast the lopsidedness of all the mass in the scene (its quadrupole moment, taken about the scene\'s centre of mass) is changing its rate of change. The strain an observer sees is that quantity, read at the right moment, divided by the distance. It is computed exactly from where the bodies are, how they move and how they are being accelerated at each small step of the calculation, never by comparing positions at two times.',
      'The spacing of the samples follows the fastest orbit in the scene that radiates anything worth showing: 64 samples to each of its orbits, which is 32 to each cycle of its wave. When the motion speeds up, as in the last orbits of a merger, the history is re-sampled more finely at once. It holds 4,096 samples, so it reaches back about 64 orbits of that fastest pair, and less once a merger has tightened the spacing.',
      'During a merger the last part of the wave does not come from the motion of the holes, which the simulation no longer computes. The model of the merger supplies it, joined to the wave of the simulated orbit so that there is no jump.',
    ].join('\n\n'),
    approximations: [
      'The history is the wave to lowest order only (the quadrupole formula): no higher harmonics, and nothing of the mass the waves themselves carry. During a merger of unequal holes the history also holds what the merger model gives the harmonics at three and one cycles per orbit, from the moment the model takes over (faded in over its first orbit) until those samples scroll out; the simulated orbits before that record the main wave only. The sound reads them through the same strain formula; the rippling grid, the slice and the strain trace still show the main wave alone.',
      'Gas is left out. A star being torn apart is counted as a single point where its centre of mass is, so the wave of the debris itself is missing.',
      'Between samples the displays draw straight lines, which at the coarsest spacing the history is allowed (32 samples to an orbit) lowers a wave by up to two percent.',
      'A pair that radiates less than a ten-thousandth of what the strongest pair does is not allowed to set the spacing, so the wave of a faint fast pair, a moon round a planet beside two black holes, can be recorded too coarsely to show.',
      'When the spacing is re-chosen the old samples are re-drawn on the new grid by a smooth curve through four neighbours; the wave\'s power is kept to within one percent.',
      'The history is stored in single precision: a wave more than ten million times weaker than something else in the same scene is lost in rounding.',
      'The power shown as "radiated now" is read off the last two samples and is good to about half a percent; the frequency shown is twice the orbital frequency of the pair that radiates most, rated by the formula for a circular orbit.',
      'The whole scene is treated as one source at its centre of mass: the time light takes to cross the source is ignored, which is only right while the source is small beside the wavelength.',
    ],
    sources: [BLANCHET],
  },
];
