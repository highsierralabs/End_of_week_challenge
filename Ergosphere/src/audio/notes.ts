// What the visitor is told about the sound (plan T28, architecture.md sections 5.10 and 9): that
// space is silent, what the chirp is and how it is moved into hearing, and that the ambient bed
// is illustration. The notes panel (plan T18) collects this file by its name.
//
// The one thing to know before changing anything: every approximation and every choice the sound
// makes must be in the lists below; tests/audio/notes.test.ts holds the numbers in the text
// against the constants of the code. Text is plain: `*emphasis*` and lines starting with "- " are
// the only markup. This module holds text only and imports nothing with side effects.
import { type PhysicsNote, type Source } from '../contracts/notes';

const ABBOTT: Source = {
  cite: 'Abbott et al. (LIGO Scientific and Virgo Collaborations) 2016',
  where: 'Observation of gravitational waves from a binary black hole merger. Physical Review Letters 116, 061102',
  doi: '10.1103/PhysRevLett.116.061102',
  arxiv: '1602.03837',
};

const MARAGOS: Source = {
  cite: 'Maragos, Kaiser and Quatieri 1993',
  where: 'Energy separation in signal modulations with application to speech analysis. IEEE Transactions on Signal Processing 41, 3024-3051',
  doi: '10.1109/78.277799',
};

export const notes: PhysicsNote[] = [
  {
    id: 'sound-what-you-hear',
    feature: 'sound',
    title: 'What you hear: the waves made audible',
    order: 10,
    body: [
      'Space is silent: there is nothing to carry sound between the stars. A gravitational wave is not sound either. It is a ripple in the shape of space that stretches and squeezes whatever it passes through, by a tiny fraction: about one part in 10^21 for the first merger ever detected, GW150914, when it reached Earth.',
      'What you hear is what a detector far away would record, its *strain*, turned into air pressure, the way the published recordings of real mergers are made. The chirp is computed from the same wave history as the strain trace and the rippling grid, for the observer set in the wave panel, sample by sample. Nothing is made up for the ear: as two holes spiral together it rises in pitch and grows louder, and stops when they become one, because the wave itself does.',
      'Time in the scene runs at the warp you choose, and the sound follows it, so what you hear is the true frequency of the wave times the warp. A pair of stellar black holes at warp 1 is heard at its true pitch: the GW150914 scene starts near 18 Hz, and its last sweep from about 35 Hz to 250 Hz takes about two tenths of a second, as the detectors recorded it. A wave heard from 15 Hz to 3,000 Hz plays as it is.',
      'Most waves are far outside hearing. Two giant holes circle each other in hours, and a planet round the Sun in a year. Those are moved by whole octaves, a power of two, into the band from 60 Hz to 3,000 Hz, and the panel and a caption say by how much: "pitch raised 2^15 times" means every frequency is 32,768 times higher than the warp alone would make it. Only the pitch moves. The timing stays the scene\'s own, so the chirp still rises when the orbit in the picture shrinks. A wave that was moved goes back to its own pitch as soon as that lies between 30 Hz and 2,500 Hz.',
      'The loudness is set by the wave too. A slow reference follows the strain, so that a strain of about 10^-21 is comfortably audible, and it is held still while a merger is under way, so the rise of the chirp is heard as the wave\'s own. Strains much smaller than a ground-based detector could hear, below about 10^-23, are played quieter in proportion, so a quiet scene sounds quiet.',
      'When the two holes have unequal masses, as in GW190412, the wave carries an overtone: beside the main chirp at two cycles per orbit there is a fainter wave at three, one and a half times its pitch, a musical fifth. The sound plays it as a second voice at its own strength, moved by the same octaves as the main chirp so the two stay a fifth apart, and a still fainter one at one cycle per orbit, an octave below. A caption names the overtone once it is about a tenth as strong as the main wave.',
      'Everything the sound tells you is also written in a caption: when it starts, when the pitch shift changes, when an overtone sounds, when a merger is coming and when the new hole has rung down.',
    ].join('\n\n'),
    approximations: [
      'The sound trails the picture slightly: by about a tenth of a second plus a few samples of the wave history (a fraction of one wave cycle), the time the sound needs to see ahead of the point it plays.',
      'Moving the pitch by octaves multiplies the wave\'s phase, found sample by sample from the wave and its neighbours (the energy separation method of Maragos, Kaiser and Quatieri). It is exact for one clean tone; a scene whose wave is a mixture of several tones of similar strength is heard as their sum with an uneven pitch. The overtones of an unequal pair are kept apart for this reason: each is found from its own part of the wave and gets its own voice.',
      'The overtones are heard only from the moment the model of the last orbits takes over, because the wave history holds them only from then on, and they fade in over the first orbit after it. Each overtone\'s phase is smoothed over three samples of the wave history, so that the small, alternating errors left where the history was re-sampled are not magnified by the octave shift.',
      'To keep up with the scene the sound may run up to 1 percent fast or slow for a while, which moves its pitch by the same amount.',
      'The two polarisations of the wave are played mostly to the centre, the plus polarisation leaning left and the cross polarisation leaning right; a real detector records one mixture of the two.',
      'The bottom of the band, below about 40 Hz, is beneath what most laptop and phone speakers can give, so a wave played there may be felt more than heard.',
      'The light-travel delay from the source to the observer is left out, as in the strain trace: you hear the wave against the scene\'s own clock.',
    ],
    sources: [ABBOTT, MARAGOS],
  },
  {
    id: 'sound-ambient',
    feature: 'sound',
    title: 'The ambient bed is illustration',
    order: 20,
    body: [
      'Under the chirp is a quiet texture of hums, rumbles and creaks. It is *illustration*, not physics: there is no sound in space, and it can be switched off on its own in the sound panel.',
      'It follows the scene so that it says something true about it:',
      '- A low drone follows the brightest disk: its loudness and brightness rise with the disk\'s luminosity, from about 10^30 W to 10^40 W, and its pitch is the orbital frequency of the disk\'s inner edge moved by whole octaves into 45 to 90 Hz.',
      '- A roar rises with the rate gas falls into a hole, from a hundredth of the Eddington rate to a hundred times it.',
      '- A creak follows the tidal stretch the ship feels, rising towards about 100 per second squared: an illustrative mark, roughly a pull twenty times Earth\'s gravity across two metres.',
      '- A wind brightens with the ship\'s speed.',
    ].join('\n\n'),
    approximations: [
      'The ambient bed is not a measurement of anything: its sounds and their mappings are choices, made to be heard under the chirp and not mistaken for it.',
      'The roar counts only gas the holes swallow smoothly; a star swallowed whole or a merger is a jump in mass and does not roar.',
    ],
    sources: [ABBOTT],
  },
];
