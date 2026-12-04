// What the visitor is told about orbits in closed form and about how long two bodies take to
// spiral together (architecture.md sections 5.6 and 5.10). The notes panel (plan T18) collects
// this file by its name.
//
// The one thing to know before changing anything: the numbers in these texts are checked in
// tests/physics/orbits. Text is plain: `*emphasis*` and lines starting with "- " are the only
// markup.
import { type PhysicsNote, type Source } from '../../contracts/notes';

const PETERS: Source = {
  cite: 'Peters 1964',
  where: 'Gravitational radiation and the motion of two point masses. Physical Review 136, B1224 (the formulas were taken as quoted by Weisberg and Huang 2016; the original was not read for this build)',
  doi: '10.1103/PhysRev.136.B1224',
};
const WEISBERG_HUANG: Source = {
  cite: 'Weisberg and Huang 2016',
  where: 'Relativistic measurements from timing the binary pulsar PSR B1913+16. The Astrophysical Journal 829, 55',
  doi: '10.3847/0004-637X/829/1/55',
  arxiv: '1606.02744',
};
const GW150914: Source = {
  cite: 'Abbott et al. (LIGO Scientific Collaboration and Virgo Collaboration) 2016',
  where: 'Observation of gravitational waves from a binary black hole merger. Physical Review Letters 116, 061102',
  doi: '10.1103/PhysRevLett.116.061102',
  arxiv: '1602.03837',
};

export const notes: PhysicsNote[] = [
  {
    id: 'motion-kepler',
    feature: 'motion',
    title: 'Orbits you can write down',
    order: 60,
    body: [
      'Two bodies pulling on each other by Newton\'s law move on a curve known since Kepler and Newton: a circle, an ellipse, a parabola or a hyperbola, with the other body at a focus. Six numbers fix it: its size and shape, three angles for how it is tilted and turned, and where on it the body is now.',
      'These formulas are what places a body "on a circular orbit" or "on an orbit of this shape" round another, and what draws the path a body would follow if nothing else disturbed it. The simulation itself does not move bodies by them: it adds up the pulls of all bodies step by step, so a drawn orbit is a forecast, not a rail.',
      'Close to a black hole there are no ellipses. A circular orbit is placed there with the hole\'s own formulas, and below the innermost stable orbit the editor says the orbit will not last.',
    ].join('\n\n'),
    approximations: [
      'A drawn orbit line is the Newtonian two-body path from the body\'s present position and velocity; other bodies, and relativity near a hole, make the real path leave it.',
    ],
    sources: [],
  },
  {
    id: 'merger-time-to-merge',
    feature: 'merger',
    title: 'How long until two bodies merge',
    order: 10,
    body: [
      'Two bodies in orbit give off gravitational waves, and the energy comes out of the orbit: it shrinks, slowly at first and then faster and faster. Peters worked out the rate in 1964. For a circular orbit the time left goes as the fourth power of the separation: halve the distance and only a sixteenth of the time remains.',
      'That is why mergers are rare and sudden. The two neutron stars of the Hulse-Taylor pulsar, a few solar radii apart, will take about 300 million years. Two black holes like those of the first detection, GW150914, were about 1,000 km apart when their signal entered the detectors\' range, and about a fifth of a second from merging.',
      'An eccentric orbit loses energy mostly at its closest approach, so it merges sooner than a circular one of the same size, and it becomes rounder as it shrinks.',
      'The same formula, turned round, gives the separation from which a pair merges in a chosen time. That is how a scene can start a few seconds before a merger: a real inspiral takes far longer than a visit.',
    ].join('\n\n'),
    approximations: [
      'Peters\' formula is the lowest order: it treats the orbit as Newtonian and the waves as weak. For the last tens of orbits before a merger it is off by tens of percent; for GW150914 it gives 0.16 s where about 0.2 s was observed.',
    ],
    sources: [PETERS, WEISBERG_HUANG, GW150914],
  },
];
