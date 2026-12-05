// What the visitor is told about the ready-made scenes (plan T10): which of their numbers are
// published values and which were chosen to make a scene, and where a scene's motion is only
// as good as the laws of motion it runs on. The notes panel collects this file by its name.
//
// The one thing to know before changing anything: a scene is allowed to choose a number the
// sky has not given, but only if it is listed here in plain words. When a choice in known.ts,
// solar.ts or orbits.ts changes, the sentence about it changes here in the same edit;
// tests/scenarios/notes.test.ts holds the numbers of these texts against the constants. Text
// is plain: `*emphasis*` and lines starting with "- " are the only markup.
import { type PhysicsNote } from '../contracts/notes';
import { asNoteSource } from '../data/sources';
import { START_DATE_TEXT } from './helpers';
import { DEFAULT_VIEW_DEG, DISK_OUTER_M, DISPLAY_KELVIN, ILLUSTRATIVE_MDOT, ILLUSTRATIVE_SPIN } from './known';
import { CLOSE_ORBIT, S_STAR_STAND_IN } from './orbits';
import { INTRUDER, JUPITER_HOLE, KUIPER_HOLE } from './solar';

const cite = (...keys: string[]): PhysicsNote['sources'] => keys.map(asNoteSource);

export const notes: PhysicsNote[] = [
  {
    id: 'scenes-known-holes',
    feature: 'data',
    title: 'What is real in the scene of a known black hole',
    order: 20,
    body: [
      'Opening a known black hole builds a scene round its published mass. The mass is never changed; where only a least mass is known (the hole in Omega Centauri) the scene uses that least mass. Everything else a picture needs and the sky has not given is chosen, and the scene\'s own text says which is which.',
      `- *Spin.* Where a spin is published, the scene uses it. Where none is measured (Sagittarius A*, M87*, V404 Cygni, the three Gaia black holes, TON 618, the hole in Omega Centauri, NGC 4258, M31*, NGC 1277, Holmberg 15A, ASASSN-14li and AT2018hyz in this build's data) the scene uses ${ILLUSTRATIVE_SPIN}, a placeholder. The shape of the shadow you then see is not a finding about that hole. Cygnus X-1's published lower limit is above what the simulation allows and is held at the simulation's limit.\n- *Spin axis.* It points along the scene's vertical axis for every hole but Sagittarius A*. Its true direction in space is not in the data, so the stars behind a hole are not the stars really behind it, with one exception: Sagittarius A* is seen from the Earth's direction, with the star clouds of Sagittarius behind it as on our sky (those stars are in truth far nearer to us than the hole), and its spin axis set 30 degrees from that line of sight.\n- *Star fields.* A hole with no disk is seen through a rich field of stars (Sagittarius, Carina, Cygnus, Scutum, Centaurus, Perseus, Orion or Auriga, whichever its viewing angle can reach), so that its bending of their light shows. Which way round the axis the camera stands is not in the data, so this is a free choice.\n- *Disk.* Only TON 618 has a published accretion rate in this build's data. The other holes known by the light of infalling gas are drawn with a thin disk at ${ILLUSTRATIVE_MDOT} of the Eddington limit, an illustration. Sagittarius A* is not: its gas is a faint, hot, thick flow fed at about a millionth of that rate, and a thin disk fed so slowly would be too faint to see, so it is shown with no disk. Holes with no gas on record, and the merger remnants, have no disk. Every disk ends ${DISK_OUTER_M} gravitational radii out, a size chosen for the picture.\n- *Disk colour.* Unless true colour is switched on, a disk's colours are scaled so its hottest ring is drawn at ${DISPLAY_KELVIN.supermassive.toLocaleString('en-US')} K round a supermassive hole and ${DISPLAY_KELVIN.stellar.toLocaleString('en-US')} K round a smaller one. Real disks round big holes are cooler and shine mostly in ultraviolet; round small holes they are millions of degrees and shine in X-rays. Every ratio of temperatures across a disk is kept.\n- *Viewing angle.* Where the tilt of the orbit, the jet or the disk to our line of sight is published, the view starts at that angle, taking the spin to be lined up with it. Where it is not, the view starts ${DEFAULT_VIEW_DEG} degrees from the axis, or 30 for Sagittarius A*.\n- *Companion.* A star is shown where the data give its mass, size, temperature and orbit: Cygnus X-1, the three Gaia holes, LMC X-3 and M33 X-7. Its orbit is laid in the plane of the hole's equator, which is assumed, and is a circle where no eccentricity was read (LMC X-3). The companions of V404 Cygni, GRS 1915+105 and A0620-00 are not shown, because the values read for this build do not fix their orbits and sizes. OJ 287's companion is a second black hole of one disputed model, on that model's orbit with the period it would have at the source, and with no spin.\n- *Stars torn apart.* ASASSN-14li and AT2018hyz are shown with their star falling in from far away to pass the hole at the depth a fit to the event's light gives. The star's size is that of an ordinary star of the fitted mass, an assumption, and its path lies in the hole's equator. These two scenes need the fluid; without it the catalog opens the hole alone.\n- *Mergers.* GW150914, GW190521, GW190814 and GW170104 are shown as the single hole that was left, with its estimated mass and spin.`,
    ].join('\n\n'),
    approximations: [
      `A hole with no measured spin is given a spin of ${ILLUSTRATIVE_SPIN}: a placeholder for the picture, not a measurement.`,
      'Every disk in these scenes is a thin disk of a chosen size; the real gas round Sagittarius A* and M87* is not described by this build\'s data. Sagittarius A*, fed far too slowly for a thin disk to show, is drawn without one.',
      'The spin axis of every known hole is set upright in the scene (Sagittarius A*: 30 degrees from our line of sight) and taken to be lined up with its orbit or jet; neither is measured.',
      'A companion star\'s orbit is the simple ellipse of two bodies; gas passing between the star and the hole is not modelled.',
      'The disk colours are a display mapping: the hottest ring is drawn at a chosen temperature, not at its real one.',
      'In the two tidal disruption scenes the star\'s size is assumed, so its tidal radius, and with it the depth of the pass, is only as good as that assumption; the fitted penetration factor is kept.',
    ],
    sources: cite('gravity2022', 'eht2019-m87-vi', 'miller-jones2021', 'reid2014', 'el-badry2023a', 'el-badry2023b', 'gaia2024-bh3', 'shemmer2004', 'gwtc1', 'abbott2020-gw190521', 'orosz2014', 'ramachandran2022', 'dey2018', 'mockler2019', 'gomez2020', 'haberle2024', 'abbott2020-gw190814'),
  },
  {
    id: 'scenes-solar-system',
    feature: 'motion',
    title: 'The solar system scenes',
    order: 70,
    body: [
      `The solar-system scenes all start from the same moment, ${START_DATE_TEXT}, with the Sun and the planets where the Jet Propulsion Laboratory's simple formulas put them. From there every body moves under the pull of all the others. Each scene then changes one thing.`,
      `- *The Sun becomes a black hole.* The Sun is swapped for a hole of exactly its mass. Nothing else changes, and in this build's test the planets keep their paths to about a part in ten billion over ten years: far from a body, its gravity depends on its mass and not on what it is made of.\n- *An intruder.* A hole of ${INTRUDER.mass} solar masses arrives at ${INTRUDER.speedKmPerS} km/s on an open path that passes ${INTRUDER.periapsisAu} au from the Sun. These numbers are chosen; no such object is known.\n- *A black hole in Jupiter's place.* A hole of ${JUPITER_HOLE.mass} solar mass is put on Jupiter's orbit, moving at the speed that orbit needs for its new weight.\n- *A black hole in the Kuiper belt.* A hole of ${KUIPER_HOLE.mass} solar masses on a wide orbit, with the four inner planets left out so that centuries can pass in seconds.`,
      'The scenes with an added hole are chaotic after the first encounters: a difference in the last digit of a position grows until a planet takes another path. Two computers, or two runs with a slightly different start, can therefore disagree about which planet is thrown where. What does not depend on such details is checked: the total energy stays constant to better than a part in a hundred million.',
    ].join('\n\n'),
    approximations: [
      'The starting positions are from simple formulas, not from a full ephemeris: good to better than a hundredth of a degree for the four inner planets and to about a seventh of a degree for Jupiter and Saturn.',
      'The Earth and the Moon are one body, as are each planet and its moons; asteroids, comets and the Kuiper belt\'s own bodies are left out.',
      'The added holes have no spin and no disk, and none of them is a real object.',
      'Round a black hole the simulation keeps positions in the hole\'s own coordinates, which put a planet about 1.5 km further from a hole of the Sun\'s mass than the planet table does. The scene with the Sun as a hole starts from the converted values, so a readout of a planet\'s distance there differs from the undisturbed scene\'s by that much.',
    ],
    sources: cite('jpl-approx-pos', 'jpl-astro-par'),
  },
  {
    id: 'scenes-s-stars',
    feature: 'motion',
    title: 'The stars round Sagittarius A*',
    order: 71,
    body: [
      `The scene of the S stars places eight stars on their published orbits round the black hole at the centre of our galaxy, as they stand on ${START_DATE_TEXT}. The scene's flat plane is the plane of the sky: you start looking from our side, with north up and east to the left.`,
      'A published orbit is an ellipse. The simulation does not move the stars along ellipses: each star follows the exact path of a small body in the curved spacetime of the hole, and the orbit of S2 turns in its own plane by about 12 arcminutes each time round, a fifth of a degree, which is the amount the theory gives. The drawn ellipse is the forecast under Newton\'s gravity; the trail is the path taken.',
      `The stars' own masses, sizes and temperatures are not in this build's data. Each is drawn as the same typical hot star (the "${S_STAR_STAND_IN}" of the star types). That choice cannot be seen in the motion: the hole is about a million times heavier.`,
    ].join('\n\n'),
    approximations: [
      'All eight stars are drawn as one stand-in type of star; their true masses and sizes are not used.',
      'The orbits come from two papers that fitted slightly different holes; with one mass for all, the periods are off by about a percent.',
      'Which side of the sky\'s plane each orbit leans to follows the usual convention for orbits on the sky; the papers\' own statement of it was not checked for this build.',
      'The hole\'s spin is not measured and is left at zero in this scene. The stars move on the hole\'s exact paths, so a spin would be felt: the placeholder of 0.5 used in the hole\'s own scene, set along our line of sight, changes the turning of S2\'s orbit by about half a percent.',
      'A star\'s published orbit is turned into a starting point as if the hole had no spin, and each star pulls on the hole and on the other stars by Newton\'s law only.',
    ],
    sources: cite('gravity2022', 'gillessen2017'),
  },
  {
    id: 'scenes-close-orbit',
    feature: 'motion',
    title: 'The close, precessing orbit',
    order: 72,
    body: [
      `In this scene a white dwarf loops round a hole of a million solar masses that spins at ${CLOSE_ORBIT.spin}. Its closest point is ${CLOSE_ORBIT.periapsisM} gravitational radii out and its orbit is tilted ${CLOSE_ORBIT.tiltDeg} degrees to the hole's equator. Neither body is a real object.`,
      'This close to a hole an orbit is no ellipse. The closest point lands about 67 degrees further round on each loop, so the path draws a rosette, and the hole\'s spin drags the tilted plane of the orbit round its axis by about 11 degrees a loop. Both come out of the exact motion of a small body in the spacetime of a spinning hole; neither is put in.',
      'The starting speed was worked out for a hole without spin and an orbit in its equator, which would reach out to 40 gravitational radii. With the spin and the tilt of this scene it reaches about 38.',
    ].join('\n\n'),
    approximations: [
      'The pair moves as a body of no weight does round one hole with the mass of both; what the weight of the dwarf does to the spacetime beyond that is left out.',
      'The gravitational waves such a pair would give off are not applied to it. By the simplest formula they would shrink the orbit by about seven millionths of a gravitational radius each loop.',
      'The dwarf is a point: it is not stretched or heated by the hole\'s tide.',
    ],
    sources: [],
  },
];
