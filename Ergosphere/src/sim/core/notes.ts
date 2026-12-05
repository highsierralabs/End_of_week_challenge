// What the visitor is told about the rules the simulation applies between steps: what happens
// when bodies meet, when one leaves, and when the computer cannot keep up (plan T08,
// architecture.md section 5.10). The notes panel (plan T18) collects this file by its name.
//
// The one thing to know before changing anything: every approximation src/sim/core makes must
// be in one of the `approximations` lists below; tests/sim/core/notes.test.ts looks for them.
// Text is plain: `*emphasis*` and lines starting with "- " are the only markup.
import { type PhysicsNote, type Source } from '../../contracts/notes';

const BPT: Source = {
  cite: 'Bardeen, Press and Teukolsky 1972',
  where: 'Rotating black holes: locally nonrotating frames, energy extraction, and scalar synchrotron radiation. The Astrophysical Journal 178, 347',
  url: 'https://ui.adsabs.harvard.edu/abs/1972ApJ...178..347B',
};
const THORNE: Source = {
  cite: 'Thorne 1974',
  where: 'Disk-accretion onto a black hole. II. Evolution of the hole. The Astrophysical Journal 191, 507 (cited for the statement that a hole gains the energy and angular momentum of what falls in, and for the spin limit of 0.998; the paper was not re-read for this part of the build)',
  url: 'https://ui.adsabs.harvard.edu/abs/1974ApJ...191..507T',
};
const CHRISTODOULOU: Source = {
  cite: 'Christodoulou 1970',
  where: 'Reversible and irreversible transformations in black-hole physics. Physical Review Letters 25, 1596 (cited for the statement that a body of negative energy lowers the mass of a spinning hole but never its irreducible mass; the paper was not re-read for this part of the build)',
  doi: '10.1103/PhysRevLett.25.1596',
};
const REIN_SPIEGEL: Source = {
  cite: 'Rein and Spiegel 2015',
  where: 'IAS15: a fast, adaptive, high-order integrator for gravitational dynamics, accurate to machine precision over a billion orbits. Monthly Notices of the Royal Astronomical Society 446, 1424',
  doi: '10.1093/mnras/stu2164',
  arxiv: '1409.4779',
};

export const notes: PhysicsNote[] = [
  {
    id: 'motion-when-bodies-meet',
    feature: 'motion',
    title: 'When bodies meet',
    order: 70,
    body: [
      'Between steps of the calculation the sandbox looks for bodies that have run into each other, and applies three plain rules.',
      '- A body that crosses a black hole\'s horizon is gone. The hole grows by the energy the body carried, which for something that fell from far away is its mass, and its spin changes by the angular momentum the body carried round it. A body that falls in along the spin speeds the hole up; one that falls in against it slows the hole down.',
      'Close to a spinning hole, in the region called the ergosphere, a body moving against the spin can carry negative energy. When the hole swallows it, the hole really does get lighter: this is the Penrose process, the way energy can be taken out of a spinning hole. The hole loses spin at the same time, and its horizon never shrinks.',
      '- Two ordinary bodies that overlap, such as a planet and a star, stick together. The heavier one keeps its name; mass and momentum are conserved.',
      '- Two black holes of comparable mass become one when they come within the last stable orbit of the pair: six times their combined mass apart if they are bound to each other, four times if one is flying past. Until the merger model takes this over, their masses and spins are simply added, with nothing carried away by gravitational waves. A star or planet too heavy to count as a small body next to a hole is swallowed at the same distance.',
      'A hole\'s spin is never allowed above 0.998 of the largest possible value, the limit Thorne found for a hole fed by a disk.',
    ].join('\n\n'),
    approximations: [
      'A light body brings the hole the conserved energy and angular momentum of its orbit; for a spinning hole only the part of the angular momentum along the spin is exactly conserved, and the rest is taken as it is at the moment of crossing.',
      'A light body whose recorded motion is faster than light where it crosses the horizon (which only rounding or an edit can make) is not given the energy of an impossible orbit: the hole takes its rest mass and the Newtonian angular momentum, and a notice says so.',
      'A body too heavy to be treated as a test body brings its rest mass and the Newtonian angular momentum of the pair, which near a horizon is only roughly right.',
      'Comparable bodies are taken to have merged at the last stable orbit of a small body round their combined mass with no spin (six masses when bound, four when not), not where their horizons would really join: the equations that move such a pair here stop being right closer in, and would make the two bounce apart.',
      'The momentum given to a hole by what it swallows is the Newtonian sum, mass times velocity; at a horizon that can be off by a few tenths of the swallowed body\'s mass times the speed of light.',
      'Colliding bodies merge at once and completely: no debris, no heat, no spin, and the new radius is the one that keeps both bodies\' densities.',
      'Two holes that touch are combined with no energy radiated and no recoil, which a real merger has: several percent of the mass, and a kick of up to thousands of kilometres per second.',
      'A collision or capture is applied at the end of the calculation step in which it happened, not at the exact instant.',
    ],
    sources: [BPT, THORNE, CHRISTODOULOU],
  },
  {
    id: 'motion-leaving',
    feature: 'motion',
    title: 'Bodies that leave',
    order: 80,
    body: [
      'A body that is moving outward, far beyond the rest of the scene, with more than enough speed never to return is reported as having escaped. "Far" means about twenty times the size the scene had when it was loaded or last edited.',
      'Nothing you placed is ever removed for leaving: it keeps going, and you can follow it. Only bodies the sandbox made by itself are dropped once they are gone for good.',
    ].join('\n\n'),
    approximations: [
      'Whether a body can return is judged by Newtonian energy against everything else gathered at one point; a later encounter between the bodies left behind could still change that.',
    ],
    sources: [],
  },
  {
    id: 'motion-time-warp',
    feature: 'motion',
    title: 'How fast time can run',
    order: 90,
    body: [
      'The time warp says how much simulated time should pass per second of yours. The orbits are computed by a method that chooses its own step: long steps where nothing much happens, very short ones during a close pass. Each frame it is given a few thousandths of a second to work in.',
      'When the warp asks for more than fits in that time, the simulation does not cut corners. It keeps its accuracy and falls behind instead, and the time bar shows the warp actually reached. So a close encounter can slow the clock down for a moment: that is the computer catching up, not physics.',
      'The same sequence of actions always gives the same result. Nothing in the motion is random.',
      'A trail behind a body is a thinned record of where it has been: a point is kept whenever its direction has turned by about two and a half degrees, and about the last 250 points are shown.',
    ].join('\n\n'),
    approximations: [
      'A scene holds at most 64 bodies with mass and 256 probes.',
      'A trail is straight lines between recorded points, so a drawn trail can cut a corner by a small fraction of the curve\'s radius.',
    ],
    sources: [REIN_SPIEGEL],
  },
];
