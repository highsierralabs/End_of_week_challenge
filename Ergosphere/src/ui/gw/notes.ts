// What the visitor is told about the wave panel (plan T27, architecture.md section 5.10): what
// the trace and the spectrogram show, which detector hears which band, and what the panel
// leaves out. The notes panel (plan T18) collects this file by its name.
//
// The one thing to know before changing anything: every approximation src/ui/gw makes is in the
// list below, and the numbers in the text are the constants of bands.ts and model.ts;
// tests/ui/gw/notes.test.ts holds them together. Text is plain: `*emphasis*` and lines starting
// with "- " are the only markup.
import { type PhysicsNote, type Source } from '../../contracts/notes';

const ABBOTT_2016: Source = {
  cite: 'Abbott et al. (LIGO Scientific and Virgo Collaborations) 2016',
  where: 'Observation of gravitational waves from a binary black hole merger. Physical Review Letters 116, 061102',
  doi: '10.1103/PhysRevLett.116.061102',
  arxiv: '1602.03837',
};
const AASI_2015: Source = {
  cite: 'Aasi et al. (LIGO Scientific Collaboration) 2015',
  where: 'Advanced LIGO. Classical and Quantum Gravity 32, 074001 (abstract: the band reaches down to 10 Hz)',
  arxiv: '1411.4547',
};
const LISA_2017: Source = {
  cite: 'Amaro-Seoane et al. 2017',
  where: 'Laser Interferometer Space Antenna, the mission proposal to ESA (abstract: from below 10^-4 Hz to above 10^-1 Hz)',
  arxiv: '1702.00786',
};
const NANOGRAV_2023: Source = {
  cite: 'Agazie et al. (NANOGrav) 2023',
  where: 'The NANOGrav 15-year data set: evidence for a gravitational-wave background (the arXiv version was read: its span of about 16 years sets the lowest frequency)',
  arxiv: '2306.16213',
};
const SMITH_2007: Source = {
  cite: 'Smith et al. 2007',
  where: 'The RAVE survey: constraining the local Galactic escape speed. Monthly Notices of the Royal Astronomical Society 379, 755 (abstract: 498 to 608 km/s, median 544)',
  arxiv: 'astro-ph/0611671',
};

export const notes: PhysicsNote[] = [
  {
    id: 'waves-panel',
    feature: 'waves',
    title: 'What the detector would record',
    order: 40,
    body: [
      'The wave panel shows what a gravitational-wave detector would measure if it sat where you put it: at a distance you choose, looking at the source from an angle you choose. The upper plot is the *strain*, the fraction by which the wave stretches and squeezes space as it passes, in its two polarisations, h+ and h×. The lower plot is a *spectrogram*: time across, frequency up the side on a logarithmic scale, and brightness for how loud each frequency is.',
      'A pair of holes spiralling together makes a *chirp*: the wave rises in pitch and in strength as the orbit shrinks, then stops as the two become one and the new hole rings down. On the spectrogram that is a bright streak that sweeps upward, the shape of the first detection, GW150914.',
      'The strain is real, not enlarged. For GW150914, at about 440 megaparsecs, the panel shows about 2 x 10^-21 for a detector looking straight down the orbit\'s axis. The detectors measured a peak of 1.0 x 10^-21: they were not face on, and each feels only part of the wave.',
      'The frequency axis is shaded where three kinds of detector listen:',
      '- *Ground detectors* such as LIGO, Virgo and KAGRA, from about 10 Hz up to a few kilohertz: pairs of stellar holes and neutron stars.',
      '- *A space detector* such as LISA, from about 0.1 millihertz to 0.1 Hz: pairs of giant holes in galaxies, months to hours before they merge.',
      '- *Pulsar timing arrays*, from about 1 to 100 nanohertz: the slowest pairs of giant holes, years per orbit.',
      'The time axis is the detector\'s clock. A wave takes as long to arrive as light does, which for GW150914 is about 1.4 billion years; the panel says how long, then takes that delay out, so 0 on the axis is the newest wave to arrive. The axis follows the simulation\'s own time, not how fast you run it.',
      'When two holes merge, the panel shows the hole they leave: its mass, how much mass left as waves, its spin, its kick, the pitch and fading time of its ringing, and, for a catalogued event, the published values with their uncertainties beside ours. A kick is compared with the speed needed to escape the Milky Way from the Sun\'s distance, about 544 km/s; from the centre of a galaxy it takes more.',
    ].join('\n\n'),
    approximations: [
      'The detector is ideal: it records h+ and h× in full, where a real interferometer records a mix of the two that depends on how its arms point, and that mix is why the measured peak of GW150914 is about half the face-on value shown.',
      'Frequencies are as the wave was sent out. The expansion of the universe divides them by 1 + z on the way: for GW150914, at a redshift of about 0.09, they arrive about 8 percent lower.',
      'The light-travel delay is a constant the panel takes out of the time axis; the delay across the source itself is ignored.',
      'The spectrogram uses windows four wave cycles long, so it cannot separate times closer than about two cycles nor frequencies closer than about a quarter of the wave\'s own frequency; the last moments of a merger look smeared.',
      'The band edges are soft and rounded: a detector\'s sensitivity fades over a decade or so, and the upper edge of the ground band and both edges of the pulsar band are this build\'s round numbers, not values read from a paper.',
      'The peak strain is the largest value in the history the panel holds, which reaches back about 64 orbits of the fastest pair.',
      'The time to merger before the model takes over is an estimate: Peters\' formula for a circular orbit at the orbit\'s present frequency, worked out again from every snapshot. Once the model has taken over it is the time to the peak the model is playing towards.',
      'The escape speed compared with a kick is the Milky Way\'s at the Sun\'s distance; other galaxies, and the centres of galaxies, have their own.',
    ],
    sources: [ABBOTT_2016, AASI_2015, LISA_2017, NANOGRAV_2023, SMITH_2007],
  },
];
