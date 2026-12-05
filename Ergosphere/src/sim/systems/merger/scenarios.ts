// The merging pairs of the catalog (plan T25): GW150914, GW190412 (Rev 5), two giants, a lopsided pair, the
// superkick, a pair with precessing spins, a planet round a merging pair, and three holes. The registry finds this file by
// its name (src/registry/scenarios.ts); the scenes themselves are built in scenes.ts.
//
// The one thing to know before changing anything: every number in a caption or a blurb below is
// a statement about what the scene does, and the tests hold each one against the scene itself
// (tests/sim/systems/merger/scenarios.test.ts for what can be read off the start, and
// scenarios.slow.test.ts for what only a run to the end shows). The counts of orbits and the
// times move when plan T07's laws of motion or plan T24's model move: run both tests after
// either changes, and change the text with the numbers.
import { type ScenarioDef } from '../../../contracts/scenario';
import { GW_SYSTEM_ID } from '../gw/wire';
import { buildCircumbinary, buildGiants, buildGw150914, buildGw190412, buildPrecession, buildSuperkick, buildTenToOne, buildThreeHoles } from './scenes';
import { MERGER_ID } from './wire';

/** Every scene here needs the merger model and the wave history: the catalog hides them without both. */
const NEEDS = [MERGER_ID, GW_SYSTEM_ID] as const;

export const scenarios: ScenarioDef[] = [
  {
    id: 'gw150914',
    title: 'GW150914: the last orbits',
    caption: 'Two black holes of about 36 and 31 solar masses, a second before they become one.',
    blurb: 'The pair behind the first gravitational waves ever detected, with the masses the detection gave: about 36 and 31 times the Sun\'s. They start about 1,300 km apart, circling each other nine times a second, about fourteen orbits before the end. Time is slowed twenty times; at true speed all of this takes about a second. The orbit shrinks as the waves carry its energy away. For the first three orbits that is the simulation itself; then, where its equations stop being reliable, a model of the last orbits, the merger and the ringing afterwards takes over, and the two holes are drawn from it. They become one hole of about 63 solar masses, spinning at about 0.68 of the most a hole can, and about 3 solar masses of energy leave as waves. The spins of the two were not measured and are left at zero. On Earth the signal swept up from 35 hertz to its peak in about a fifth of a second.',
    group: 'merger',
    order: 500,
    needs: NEEDS,
    warp: 0.05,
    knownHole: 'gw150914',
    build: buildGw150914,
  },
  {
    id: 'gw190412',
    title: 'GW190412: an unequal pair and its overtone',
    caption: 'Black holes of about 30 and 8 solar masses: the first merger whose chirp clearly carried an overtone.',
    blurb: 'The pair behind GW190412, with the values the detection gave: holes of about 30 and 8 times the Sun\'s mass, the first clearly unequal pair heard. The larger one spins at 0.44 of the most a hole can, tilted about 44 degrees from the orbit\'s axis: the detection measured only the part of the spin along that axis, the direction of the rest is our choice, and the small hole\'s spin, which was not measured, is left at zero. They start about 760 km apart, circling about 15 times a second, three and a half orbits before a model of the last orbits takes over. Time is slowed twenty times. Because one hole is much heavier, the waves carry an overtone: beside the main chirp at two cycles per orbit there is a fainter wave at three, one and a half times the main pitch, a musical fifth above it. It is loudest seen from the side and vanishes straight down the axis, so the waves here are taken from 60 degrees off the orbit\'s axis. At the end both tones ring, the overtone about a quarter as strong as the main one and a little sharper than a fifth. The overtones carry about an eighth of the energy. From the moment the model takes over, the overtone is in the sound and in the strain trace and spectrogram, as a second ridge; the wave grid and the slice show the main tone only. The holes become one of about 37 solar masses spinning at about 0.68, close to the published values.',
    group: 'merger',
    order: 505,
    needs: NEEDS,
    warp: 0.05,
    knownHole: 'gw190412',
    build: buildGw190412,
  },
  {
    id: 'merger-giants',
    title: 'Two giants merge',
    caption: 'Two holes of about 4.3 million solar masses each, a day and a half before they merge.',
    blurb: 'Two black holes, each as heavy as the one at the centre of our galaxy: about 4.3 million Suns. They start a little farther apart than the Earth is from the Sun, and an orbit takes about four hours. The scene runs two thousand times faster than life, and the merger comes after about fifteen orbits, a day and a half for the holes. Everything happens just as for a pair of small holes, scaled up: lengths and times grow in step with the mass, and nothing else changes. The waves of such a pair rise and fall over hours and then minutes, far too slowly for detectors on the ground. It would take a detector in space, millions of kilometres across, such as the planned LISA mission. About 400,000 solar masses of energy leave as waves.',
    group: 'merger',
    order: 510,
    needs: NEEDS,
    warp: 2000,
    build: buildGiants,
  },
  {
    id: 'merger-ten-to-one',
    title: 'A lopsided pair, ten to one',
    caption: 'A hole of 50 solar masses and one of 5: a slow spiral, a small kick, a remnant that barely spins.',
    blurb: 'A hole of 50 solar masses and one of 5. The small one does most of the moving, and because it stirs things less, the pair loses energy slowly: the last stretch that takes an equal pair about fifteen orbits takes this one nearly forty. Less than one percent of the mass leaves as waves, against almost five percent for equal holes, and the remnant spins slowly, at about 0.26 of the most a hole can. A lopsided pair sends more wave out on one side than the other, so the remnant is kicked: about 60 km/s here. The formulas for the remnant were fitted to simulations of less unequal pairs, down to about four to one, so these numbers are extrapolations, and the remnant is marked as outside what the formulas were made for. The loudness of the modelled wave is also at its roughest for a pair like this.',
    group: 'merger',
    order: 520,
    needs: NEEDS,
    warp: 0.05,
    build: buildTenToOne,
  },
  {
    id: 'merger-superkick',
    title: 'The superkick',
    caption: 'Two equal holes with opposite spins in the plane of their orbit. The remnant leaves at about 3,300 km/s.',
    blurb: 'Two equal holes of 30 solar masses, each spinning fast, at 0.9 of the most possible, with the spins lying in the plane of the orbit and pointing opposite ways. Watch the spin axes: each hole drags space round with it, so as the holes circle, their spins slowly turn about the orbit\'s axis, about a quarter turn on the way in. At the end the waves leave far more strongly towards one side of the orbit\'s plane than the other, and the new hole is thrown the other way, straight out of the plane, at about 3,300 km/s: one percent of the speed of light, enough to leave a large galaxy. How fast depends on the angle between the spins and the line joining the holes at the moment they merge: largest when the spins lie along that line, nothing when they lie across it. In nature that angle is a matter of chance. This scene starts the spins along the line between the holes, and after their quarter turn they lie along it again at the merger. Started three eighths of a turn further round, the same pair would give hardly any kick.',
    group: 'merger',
    order: 530,
    needs: NEEDS,
    warp: 0.02,
    build: buildSuperkick,
  },
  {
    id: 'merger-precession',
    title: 'Precessing spins',
    caption: 'Two holes with spins tilted from their orbit. The orbit\'s plane wobbles as they spiral in.',
    blurb: 'A hole of 30 solar masses spinning at 0.9 of the most possible, its axis tilted 60 degrees from the orbit\'s axis, and one of 20 spinning at 0.8 with its axis lying in the plane of the orbit. They start on a circle about 1,500 km apart, seven orbits a second. A spinning hole drags space round with it, so spins that are not lined up with the orbit pull on it sideways. Watch the orbit\'s plane wobble: it tips by up to about 26 degrees and swings round nearly twice before the merger, and the spin axes turn round with it. The waves are heard from well off to one side, so as the plane tips towards that direction and away again their strength swells and fades, about a fifth either way, on top of the slow rise of the chirp. Detectors look for exactly this beat to measure how black holes spin. Time is slowed ten times: the spiral takes about three and a third seconds of the holes\' own time, half a minute here, and then the two become one.',
    group: 'merger',
    order: 535,
    needs: NEEDS,
    warp: 0.1,
    build: buildPrecession,
  },
  {
    id: 'merger-planet',
    title: 'A planet round two merging giants',
    caption: 'When two holes merge, about 5 percent of their mass leaves as waves. A planet far out feels it.',
    blurb: 'The two giant holes again, with an Earth-sized planet circling both from far out: about three times as far as Neptune is from the Sun. Zoom out to find it. Its year is about 110 days, and the holes merge after a day and a half. At the merger about five percent of the pair\'s mass leaves as gravitational waves, in less time than the planet takes to move a hundredth of the way round. The planet keeps its speed but is suddenly held by less mass, so its circle becomes an oval about five percent wider, with an eccentricity of about 0.05. Speed time up afterwards to watch it go round. Had more than half of the mass left at once, the planet would have been set free.',
    group: 'merger',
    order: 540,
    needs: NEEDS,
    warp: 2000,
    build: buildCircumbinary,
  },
  {
    id: 'merger-three-holes',
    title: 'Three holes',
    caption: 'Two holes of 30 solar masses about to merge, and a third of 20 in orbit round them.',
    blurb: 'Two holes of 30 solar masses about to merge, and a third of 20 circling them from about four times farther out. While the merger is being played, the third hole goes on feeling two separate masses in motion; afterwards it feels one, a little lighter, and its own orbit loosens slightly. What is left is a new pair, the remnant and the third hole, a long way from merging: about three and a half minutes of their own time, which at this slowed speed would be more than an hour. Raise the time warp to bring the second merger on. Any set of moving masses makes waves, so the wave of this scene is the sum of both orbits until the first merger, and of the wide pair alone after it.',
    group: 'merger',
    order: 550,
    needs: NEEDS,
    // Rev 6 (visitor QA): 0.05, not 0.02, so that the first merger comes after 15 to 20 s of a visit.
    warp: 0.05,
    build: buildThreeHoles,
  },
];
