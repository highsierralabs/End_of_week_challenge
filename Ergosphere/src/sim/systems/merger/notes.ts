// What the visitor is told about how a merger is played in the sandbox: when the model takes a
// pair over, what the rest of the scene feels, what happens at the peak, and the skip-ahead
// control (plan T25, architecture.md section 5.10). The notes panel (plan T18) collects this
// file by its name; the physics of the remnant and of the model's wave is in plan T24's notes.
//
// The one thing to know before changing anything: every approximation src/sim/systems/merger
// makes must be in one of the `approximations` lists below; tests/sim/systems/merger/notes.test.ts
// looks for them, and holds the numbers in the texts against the code. Text is plain:
// `*emphasis*` and lines starting with "- " are the only markup.
import { type PhysicsNote, type Source } from '../../../contracts/notes';

const MCWILLIAMS: Source = {
  cite: 'McWilliams 2019',
  where: 'Analytical black-hole binary merger waveforms. Physical Review Letters 122, 191102 (the model that is played; see the notes on the three stages of a merger)',
  doi: '10.1103/PhysRevLett.122.191102',
  arxiv: '1810.00040',
};
const BARAUSSE: Source = {
  cite: 'Barausse, Morozova and Rezzolla 2012',
  where: 'On the mass radiated by coalescing black-hole binaries. The Astrophysical Journal 758, 63 (the mass that leaves at the merger)',
  arxiv: '1206.3803',
};
const PETERS: Source = {
  cite: 'Peters 1964',
  where: 'Gravitational radiation and the motion of two point masses. Physical Review 136, B1224 (the decay of an orbit, used to choose where a skipped-ahead pair starts; the formulas were taken as quoted by Weisberg and Huang 2016, arXiv:1606.02744, and the original was not read for this build)',
  doi: '10.1103/PhysRev.136.B1224',
};

export const notes: PhysicsNote[] = [
  {
    id: 'merger-played',
    feature: 'merger',
    title: 'How a merger is played here',
    order: 70,
    body: [
      'Two black holes in orbit lose energy to gravitational waves and spiral together. For most of the way that is the simulation itself: the equations of motion include the loss, and the wave you see is computed from how the holes actually move.',
      'Those equations stop being reliable when the holes are close. So when a pair in orbit comes within twelve times its combined mass (in the units where a mass is a length), the simulation hands it to a model of the last orbits, the merger and the ringing afterwards. An event in the log marks the moment and says what the pair will become.',
      'From then until the model\'s wave peaks, the two holes are *drawn*, not simulated: they follow a path made to match the model\'s wave. The rest of the scene still feels two separate masses moving on that path, and the pair as a whole is still pulled by everything else.',
      'At the peak the two become one. The heavier hole becomes the remnant, named "Merged hole" when the two had plain names and keeping its own name otherwise, with the mass and spin that published formulas give for this pair, and with a kick if the pair was lopsided or spinning. The mass that leaves as waves goes as the model radiates it: a little in the last orbits, about four fifths of it by the peak, the rest in the ringing just after. To a planet far away that is still sudden: it is held by less, and moves on to a wider, more oval orbit. For two equal holes without spin the loss is 4.8 percent, which turns a circular orbit into one with an eccentricity of about 0.05.',
      'Spinning holes whose spins are not lined up with the orbit turn each other\'s spins and tip the orbit\'s plane as they spiral in. From the moment the model takes over, the spins are held as they then were: the formulas for the remnant are given those, and the drawn path is not an orbit that could turn them further.',
      'A hole lighter than a thousandth of its partner is not given this treatment. It moves as a small body does and is simply swallowed when it crosses the horizon.',
    ].join('\n\n'),
    approximations: [
      'While the model plays, the two holes are put on an illustrative path between steps of the calculation; inside a step they turn about their centre of mass at the model\'s frequency under a plain spring-like pull. Neither is a prediction of where the holes are.',
      'The pair\'s centre of mass is moved by the pull of the rest of the scene on the two holes, added up as if the pair were one rigid body; what that pull would do to the pair\'s own orbit is ignored once the model has taken over.',
      'The mass radiated is taken from the holes in step with the energy of the model\'s wave, from the hand-over to the end of the ringing, and everything else feels the loss at once rather than when the wave reaches it. The part radiated while the simulation was still moving the holes is not taken from their masses as it happens; it leaves with the rest, spread along the same curve.',
      'The kick is given all at once at the peak, and the two holes become one at the end of the calculation step in which the peak fell, not at the exact instant.',
      'The momentum the waves carry off is kept in a separate book beside the simulation\'s total; the angular momentum they carry off is not booked at all.',
      'While the model holds two holes they cannot swallow anything: a body that reaches one passes through until the remnant has formed.',
      'Two holes that fall together without orbiting, or pass each other faster than escape speed and closer than four times their combined mass, are handed to the same model, which was made for pairs that spiral in. Its early part is then given the time the fall itself would take, and the remnant is marked as outside what the formulas were made for.',
      'The spins turn during the inspiral, but from the hand-over to the peak they are held still, and the drawn path does not tip with them.',
      'If the wave of the model cannot be made to carry exactly the energy the formulas say is radiated, a notice says so, and the wave\'s loudness is then approximate.',
      'A scene saved or shared while a merger is being played does not keep the model. Opened again, the two holes are taken over afresh from where they were drawn, so the merger comes a little sooner or later than it would have; saved during the ringing afterwards, it keeps only the remnant, and the rest of the ringing is not in the wave.',
    ],
    sources: [MCWILLIAMS, BARAUSSE],
  },
  {
    id: 'merger-skip-ahead',
    feature: 'merger',
    title: 'Skipping ahead',
    order: 80,
    body: [
      'A real pair of black holes takes millions of years or more to spiral together, and even the last thousand orbits would be a long wait. "Skip ahead" moves a pair to a chosen number of orbits before the model of the merger takes over, and says in the event log that it did.',
      'The new position is not a formula. The sandbox runs the pair forward by itself, in the background, with the same equations of motion, and reads off where it stood that many orbits before the end. Everything else in the scene is left where it was, the pair keeps the plane and the direction of its orbit, and the clock does not jump.',
      'After the skip the model itself still has the last orbits to play: about a dozen for two equal holes, more for unequal ones.',
    ].join('\n\n'),
    approximations: [
      'A pair that is skipped ahead is placed as if it were alone: the pull of other bodies on its inspiral up to that point is left out.',
      'Above 2,000 orbits, and for a pair with one hole a thousand times lighter than the other, the place is an estimate from the lowest-order formula for the decay of an orbit, which is rougher; the notice says when that is so.',
      'A skipped pair is put on a nearly circular orbit, whatever shape its orbit had before.',
    ],
    sources: [PETERS],
  },
];
