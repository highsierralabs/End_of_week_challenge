// What the ship computes and what it approximates, in a visitor's words (plan T19,
// architecture.md sections 5.8 and 5.10). The notes panel (plan T18) collects this list through
// the registry.
//
// The one thing to know before changing anything: every number in these texts is a statement
// about what the code does, and tests/physics/probe/notes.test.ts recomputes each one. An
// approximation that exists in src/physics/probe or src/sim/systems/probe but not in a list
// below is a defect. Text is plain; `*emphasis*` and lines starting with "- " are the only
// markup.
import { type PhysicsNote, type Source } from '../../contracts/notes';

const MTW: Source = {
  cite: 'Misner, Thorne and Wheeler 1973',
  where: 'Gravitation, W. H. Freeman (the static observer, the fall from rest, tides in the frame of a falling body, uniform acceleration; cited from memory, each result re-derived or tested in this build)',
  url: 'https://ui.adsabs.harvard.edu/abs/1973grav.book.....M',
};
const BPT: Source = {
  cite: 'Bardeen, Press and Teukolsky 1972',
  where: 'Rotating black holes: locally nonrotating frames, energy extraction, and scalar synchrotron radiation. The Astrophysical Journal 178, 347',
  url: 'https://ui.adsabs.harvard.edu/abs/1972ApJ...178..347B',
};
const MARCK: Source = {
  cite: 'Marck 1983',
  where: 'Solution to the equations of parallel transport in Kerr geometry; tidal tensor. Proceedings of the Royal Society of London A 385, 431 (named by the design; it could not be opened, so its closed form is not used: see the approximations)',
  url: 'https://ui.adsabs.harvard.edu/abs/1983RSPSA.385..431M',
};
const HENRY: Source = { cite: 'Henry 2000', where: 'Kretschmann scalar for a Kerr-Newman black hole. The Astrophysical Journal 535, 350', arxiv: 'astro-ph/9912320' };
const VISSER: Source = { cite: 'Visser 2007', where: 'The Kerr spacetime: a brief introduction, arXiv:0706.0622', arxiv: '0706.0622' };

export const notes: PhysicsNote[] = [
  {
    id: 'ship-path',
    feature: 'ship',
    title: 'The ship and its engine',
    order: 10,
    body: [
      'The ship is a body of the simulation like any other. With its engine off it falls freely, on the same exact path through the black hole\'s curved space and time that a thrown probe would take: nothing about the ship is computed by rules of its own.',
      'The engine adds a push that the ship itself feels, its *proper acceleration*: what an accelerometer on board would read. Far from any mass a steady push changes the speed as special relativity says, so the ship approaches the speed of light and never reaches it. Thrust can point along the motion (prograde), against it, towards or away from the hole, out of the orbit\'s plane, or wherever you are looking.',
      'Near a black hole the pushes needed are enormous. Hovering at 8 M from a hole of ten solar masses takes about 11 billion g. The display shows thrust in g so that this is plain. No real engine does it; the ship is a way to feel the geometry, not a design.',
      'The autopilot\'s burns (circularize, set the closest approach, stop) change the velocity at once and add their cost to the "delta-v used". "Hold" runs the engine to keep the ship still, and the display then shows what the ship weighs.',
    ].join('\n\n'),
    approximations: [
      'The autopilot\'s burns are instantaneous: the velocity changes in no time, which no engine can do.',
      'The engine uses no fuel and the ship never gets lighter.',
      'Round a spinning hole, in an orbit tilted to its equator, "circularize" uses the orbital speed of the equatorial orbit of that radius, so the result is close to an orbit of constant radius but not exactly one.',
      'A retrograde burn switches itself off when the ship has stopped; a burn that kept reversing with the motion could not be followed by the simulation.',
      'With more than one black hole in the scene, the ship\'s thrust directions and read-outs refer to the hole whose pull is deepest at the ship.',
    ],
    sources: [MTW, BPT, VISSER],
  },
  {
    id: 'ship-clocks',
    feature: 'ship',
    title: 'Two clocks',
    order: 20,
    body: [
      'The display shows two clocks. The *distant clock* is the simulation\'s own time: the time kept by a clock at rest far from every mass. The *ship\'s clock* is the time that passes on board. They disagree for two reasons, and both are at work at once.',
      '- Motion. A moving clock runs slow. At 60 percent of the speed of light it runs at 80 percent of the rate of a clock at rest.',
      '- Gravity. A clock deeper in a gravitational field runs slow. A ship hovering at 8 M from a hole runs at 87 percent of the far rate.',
      'On a circular orbit the two combine into one simple rule: the ship\'s clock runs at the square root of 1 - 3M/r of the far rate. At 6 M, the closest stable orbit of a hole without spin, that is 71 percent. Round a hole spinning at 0.998, a ship on the closest stable orbit in the direction of the spin keeps less than a fifth of the far rate: for every hour on board, more than five pass far away.',
      'Neither clock is wrong. Bring the ship back out and its clock really has counted less time.',
    ].join('\n\n'),
    approximations: [
      'Other bodies in the scene (stars, planets, further holes) change the ship\'s clock only through their Newtonian potential, a small correction that is accurate when they are far away or light.',
      'A black hole that is itself moving through the scene is treated as at rest for the ship\'s clock, an error of the order of the square of the hole\'s speed over the speed of light.',
    ],
    sources: [MTW, BPT],
  },
  {
    id: 'ship-tides',
    feature: 'ship',
    title: 'Tides: why big holes are gentle',
    order: 30,
    body: [
      'Gravity pulls harder on the near end of a body than on the far end. Falling freely you do not feel gravity itself, only this difference: a stretch along the line to the hole, twice as strong as the squeeze from the sides. The display gives it as the difference in pull between the two ends of a body 2 metres long.',
      'The stretch grows as the mass over the cube of the distance. At the horizon, whose radius grows with the mass, that makes it fall as one over the square of the mass. So the horizon of a small hole is a violent place and the horizon of a giant is calm:',
      '- A hole of 10 solar masses: about 21 million g between head and feet at the horizon. The stretch passes 10 g some 3,800 km out, more than a hundred times the horizon\'s radius of 30 km.',
      '- M87*, 6.5 billion solar masses: about a twenty-billionth of a g at the horizon. You would cross it without feeling anything.',
      'The gauge has two marks. The *person* mark is at 10 g between head and feet. The *steel* mark, at about 20,800 g, is where a 2 metre bar of structural steel lying along the stretch would be pulled apart at its middle.',
      'Round a spinning hole the tides depend on direction and on how the ship moves; the display shows the largest stretch and the largest squeeze in the ship\'s own frame.',
    ].join('\n\n'),
    approximations: [
      'The tidal tensor is not taken from the published closed form (Marck 1983): the curvature is computed from the hole\'s metric by numerical differences, accurate to about one part in ten billion.',
      'The person mark, 10 g, is a round figure and not a measured limit: nobody knows from experiment what a steady stretch of that size does to a person.',
      'The steel mark comes from the strength (400 megapascals) and density (7,850 kg per cubic metre) of ordinary structural steel and the stress at the middle of a free bar; a real ship is not a bar.',
      'Tides from bodies other than the nearest hole are added with Newton\'s formula.',
    ],
    sources: [MTW, MARCK, HENRY],
  },
  {
    id: 'ship-falling-in',
    feature: 'ship',
    title: 'Falling in',
    order: 40,
    body: [
      'From your own seat nothing special happens at the horizon. You do not slow down, freeze or fade: those are what someone far away would see of your light, which takes longer and longer to climb out. Your own clock runs on at its usual rate and you cross in a finite time. Falling from rest far away into a hole without spin, the trip from the horizon to the centre takes 4/3 M on your clock: 66 millionths of a second for ten solar masses, about 12 hours for M87*.',
      'The picture is computed inside the horizon exactly as it is outside. The hole\'s shadow grows ahead of you, and the sky stays in view behind you the whole way in.',
      'Inside the horizon the distant clock is greyed out. That is not a failure of the display: no signal from inside ever reaches the outside, so there is no longer any way to say what the far clock reads "now" for you. What remains meaningful is your own time, and the display counts down what is left of it on your present path.',
      'Every direction inside leads inwards. Pushing with the engine cannot stop the fall; it can only change how much of your own time the fall takes.',
      'The ride ends a little before the centre, at a twentieth of M, where less than half a percent of the fall remains and the tides have long passed anything a ship could bear. In a spinning hole it ends just outside the inner horizon, beyond which the exact solution is not believed to describe a real black hole.',
    ].join('\n\n'),
    approximations: [
      'The inside of the hole is the exact Kerr solution continued inwards; a real black hole\'s interior near the inner horizon and the singularity is not known.',
      'The ride ends at 0.05 M from the centre of a hole without spin, and at 1.02 times the radius of the inner horizon of a spinning one, not at the singularity.',
      'The countdown inside the horizon is for the present path with the engine off.',
      'Once inside the horizon, the ship feels only the hole it is in: the pull of every other body is left out.',
    ],
    sources: [MTW, VISSER],
  },
];
