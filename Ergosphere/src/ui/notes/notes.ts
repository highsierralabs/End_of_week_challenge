// The general notes (plan T18): how to read the picture, what the units mean, what time warp
// does and does not do, what this sandbox leaves out, and how the catalog's size strip is
// drawn. The notes on each piece of physics are written by the plan that owns it, in its own
// folder; these are the ones that belong to no single piece.
//
// The one thing to know before changing anything: the registry (src/registry/notes.ts) finds
// this file by its name and loads it into every build, so it must export `notes`, every id must
// be unique across the whole build, and it must import nothing with side effects. Every number
// in the text is one the build itself uses: the sim units of src/contracts/units.ts, the warp
// range of src/state/time.ts, the widths of src/ui/catalog/sizes.ts. Change one there and
// change the sentence here.
import { type PhysicsNote, type Source } from '../../contracts/notes';
import { asNoteSource } from '../../data/sources';

// The horizon's radius, as cited by the Kerr module (src/physics/kerr/notes.ts, plan T02).
const BPT_1972: Source = {
  cite: 'Bardeen, Press and Teukolsky 1972',
  where: 'Astrophysical Journal 178, 347',
  url: 'https://articles.adsabs.harvard.edu/pdf/1972ApJ...178..347B',
};

export const notes: PhysicsNote[] = [
  {
    id: 'general-reading-the-picture',
    feature: 'general',
    title: 'How to read the picture',
    order: 0,
    body: [
      'The picture is what a camera at your position would record. For every pixel, a ray of light is followed backwards from the camera through the bent space around the holes, until it reaches the disk, a body, a horizon or the sky.',
      'What to look for:\n- The black middle is the *shadow*. Rays from there end on the horizon, so no light arrives from that direction. The shadow is wider than the horizon, because light that passes close by is pulled in as well.\n- The thin bright ring at the edge of the shadow is light that went around the hole before it escaped.\n- A disk seen from near its edge seems to arch over the top of the shadow. That is the far side of the disk: its light is bent over the hole on the way to you.\n- One side of the disk is brighter. The gas there is moving toward you at a large fraction of the speed of light.\n- Stars near the hole are stretched into arcs, and a star can show a second time on the opposite side of the hole.',
      'Nothing in the picture is painted on. Each of these things comes out of following the light.',
    ].join('\n\n'),
    approximations: [
      'The picture shows the scene as it is at one moment. The time light takes to cross the scene is ignored, so a fast body is drawn slightly out of place.',
      'A disk can be far brighter than the stars behind it; the brightness is compressed to fit a screen, as a camera’s exposure does.',
    ],
    sources: [],
  },
  {
    id: 'general-units',
    feature: 'general',
    title: 'What the units mean',
    order: 1,
    body: [
      'Inside the program every quantity is kept in one system of units, in which the speed of light and the constant of gravity are both 1 and the unit of mass is the Sun’s. A mass is then also a length and a time: one solar mass is about 1.48 km, and about 4.9 millionths of a second.',
      'That length, G M / c^2, is the *gravitational radius* of the mass, and it is the natural ruler near a black hole. The horizon of a hole that does not spin is 2 of them from the centre, and light can circle such a hole at 3.',
      'You choose the units you read:\n- lengths in metres, kilometres, solar radii, astronomical units (au: the distance from the Earth to the Sun), light years, parsecs, or gravitational radii of a hole you pick;\n- times from milliseconds to years;\n- masses in kilograms, or in masses of the Earth, of Jupiter or of the Sun;\n- speeds in metres or kilometres per second, or as a fraction of the speed of light, written c.',
      'A parsec is about 3.26 light years. Changing a unit never changes the value kept underneath.',
    ].join('\n\n'),
    approximations: [
      'A mass shown in kilograms is good to about five digits, because the constant of gravity is known no better. The simulation works with the product of the two, which is known to ten digits.',
      'Read-outs are rounded to a few digits; the value kept underneath is not.',
    ],
    sources: [asNoteSource('iau2015-b3')],
  },
  {
    id: 'general-time-warp',
    feature: 'general',
    title: 'What time warp does and does not do',
    order: 2,
    body: [
      'Time warp is how many seconds of the simulation pass in one second of yours. It goes from a millionth, slow enough to watch two small holes merge, to a billion, which is about three decades every second.',
      'It changes how fast the clock runs and nothing else. The physics is the same at every setting: the program takes as many small steps as each moment needs, close passes included.',
      'When the computer cannot keep up, the time bar shows the warp that was really reached and what is holding it back. The simulation slows down; it does not cut corners.',
      'The clock is that of an observer at rest far away. Near a hole time passes more slowly than that, but every body is moved along in the far-away clock’s time. Only a body that carries a clock of its own, such as a probe, shows how much less time has passed for it.',
    ].join('\n\n'),
    approximations: [
      'The picture is drawn from the latest finished step and nothing is guessed ahead, so motion can look jerky when the computer falls behind at a high warp.',
      'A tab left in the background does not catch up afterwards: a pause between two frames counts as a tenth of a second at most.',
    ],
    sources: [],
  },
  {
    id: 'general-not-modelled',
    feature: 'general',
    title: 'What this sandbox leaves out',
    order: 3,
    body: [
      'Real black holes are messier than the ones here. None of this is modelled:\n- *Magnetic fields.* In real disks they stir the gas, which is what lets it fall inward, and they launch jets.\n- *Jets.* The beams of fast gas seen from M87* and GRS 1915+105 do not appear.\n- *Radiation pressure.* Light pushes on nothing here, so a disk can be set brighter than a real one could stay.\n- *Thick disks.* The disk is always thin and flat. The hot, puffed-up gas around Sagittarius A* and M87* is not like that.\n- *Neutron stars.* There are stars, planets and black holes, and nothing between a star and a hole.\n- *Electric charge.* Every hole here is uncharged.',
      'What each part of the simulation gets only approximately right is listed under "About the physics".',
    ].join('\n\n'),
    approximations: [
      'Without these, light and orbiting bodies still follow the right paths; how a real disk looks and shines is what is most affected.',
    ],
    sources: [],
  },
  {
    id: 'catalog-sizes',
    feature: 'data',
    title: 'How big a horizon is',
    order: 20,
    body: [
      'The size strip in the catalog shows how wide the horizon of each known hole is, beside lengths you know. The scale is logarithmic: each tick is ten times the one before, which is the only way a city and the orbit of Neptune fit on one line.',
      'The width shown is for a hole that does not spin: 4 G M / c^2, about 5.9 km for each solar mass. Spin makes the horizon smaller, down to half that at the most spin possible. Where a hole’s spin has been measured, the sentence under the strip also gives the width with that spin.',
      'The lengths for comparison are widths too: the Earth and the Sun from their radii, the orbits of Mercury and Neptune from the long axis of each orbit.',
    ].join('\n\n'),
    approximations: [
      'Most spins in the catalog are not measured, so every hole is placed on the strip as if it did not spin; a real, spinning hole is up to two times narrower.',
      'The "city" is a round 30 km, chosen for scale. It is not a measurement of any city.',
      'The width is taken from the middle value of the mass; for some holes, TON 618 above all, the mass itself is uncertain by a factor of two.',
    ],
    sources: [BPT_1972, asNoteSource('jpl-phys-par'), asNoteSource('jpl-approx-pos'), asNoteSource('iau2015-b3')],
  },
];
