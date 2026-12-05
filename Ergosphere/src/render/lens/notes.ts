// What the lens pass computes and what it approximates, in a visitor's words (architecture.md
// section 5.10). The notes panel (plan T18) collects this list through the registry.
//
// The one thing to know before changing anything: an approximation that exists in the shader
// but not in this file is a defect. When lens.glsl.ts or constants.ts gains a cut-off, a
// closed-form shortcut, a fade or a cap, its sentence goes here in the same change. The numbers
// quoted here are checked against the constants by tests/render/lens/notes.test.ts.
import { type PhysicsNote, type Source } from '../../contracts/notes';

const LUMINET_1979: Source = { cite: 'Luminet 1979', where: 'Astronomy and Astrophysics 75, 228', url: 'https://ui.adsabs.harvard.edu/abs/1979A&A....75..228L' };
const JAMES_2015: Source = {
  cite: 'James, von Tunzelmann, Franklin and Thorne 2015',
  where: 'Classical and Quantum Gravity 32, 065001',
  doi: '10.1088/0264-9381/32/6/065001',
  arxiv: '1502.03808',
};
const VISSER_2007: Source = { cite: 'Visser 2007', where: 'The Kerr spacetime: a brief introduction, arXiv:0706.0622', arxiv: '0706.0622' };
const KEETON_PETTERS_2005: Source = { cite: 'Keeton and Petters 2005', where: 'Physical Review D 72, 104006', doi: '10.1103/PhysRevD.72.104006', arxiv: 'gr-qc/0511019' };
const GRALLA_LENSING: Source = { cite: 'Gralla and Lupsasca 2020', where: 'Physical Review D 101, 044031', doi: '10.1103/PhysRevD.101.044031', arxiv: '1910.12873' };
// Named in architecture.md section 5.4 for the superposed picture and for what a real merger looks like.
const COMBI_2021: Source = { cite: 'Combi et al. 2021', where: 'Physical Review D 104, 044041', url: 'https://ui.adsabs.harvard.edu/abs/2021PhRvD.104d4041C' };
const BOHN_2015: Source = { cite: 'Bohn et al. 2015', where: 'Classical and Quantum Gravity 32, 065002', url: 'https://ui.adsabs.harvard.edu/abs/2015CQGra..32f5002B' };
const ASADA_KASAI_2000: Source ={ cite: 'Asada and Kasai 2000', where: 'Can we see a rotating gravitational lens?, arXiv:astro-ph/0006157', arxiv: 'astro-ph/0006157' };

export const notes: PhysicsNote[] = [
  {
    id: 'lens-picture',
    feature: 'picture',
    title: 'How the picture is made',
    order: 10,
    body: [
      'The picture is what a camera at your position would record. For every pixel the program takes the ray of light that would arrive from that direction and follows it *backwards*, away from the camera, through the curved space and time round the hole, until it finds where the light came from: the glowing disk, a star or planet close to the hole, the distant sky, or nowhere, because the ray ends on the hole. On its way it gathers the glow of any torn-apart gas close to the hole that it passes through.',
      'Nothing is drawn "on top" of the hole. The far side of the disk appears above and below the hole because rays from those pixels really do curve over and under it; a star behind the hole appears as arcs on either side for the same reason.',
      'Near the hole the ray is followed in small steps, each a little shorter the closer it is. A step is about a fifth of the distance to the hole. The camera itself counts too: one that is deep in the hole\'s pull, or moving fast, sees the sky ahead of it shifted towards blue and brightened.',
    ].join('\n\n'),
    approximations: [
      'One ray is followed per pixel, in steps, with numbers of about seven digits; away from the edge of the shadow the result agrees with a slower, far more careful calculation to a few thousandths of a degree.',
      'The scene is frozen while the picture is made: the time light takes to cross it is ignored, so fast bodies are drawn slightly out of place.',
      'A ray that has not finished after the step limit of the quality setting (128 to 400 steps) is drawn black. This only happens in a hair-thin band at the edge of the shadow.',
      'The glow of gas near the hole is read from a grid of boxes about one gravitational radius across, about one box apart along each ray, at an offset that differs from pixel to pixel; a stretch of the ray with no gas in or near it is passed over. The gas glows but does not dim what is behind it. On a phone the gas is not traced at all (see the notes on the gas).',
    ],
    sources: [LUMINET_1979, JAMES_2015, VISSER_2007],
  },
  {
    id: 'lens-shadow',
    feature: 'picture',
    title: 'The shadow and the bright ring',
    order: 20,
    body: [
      'The black patch is the hole\'s *shadow*: every direction from which no light can reach you, because a ray sent that way ends on the hole. It is larger than the hole itself. Without spin its radius is the square root of 27, about 5.2 M, while the horizon is at 2 M.',
      'Just outside the shadow\'s edge, light has gone most of the way round the hole, or right round it, before coming to you. That is the thin bright ring hugging the shadow: a second, squeezed picture of the whole disk and of the whole sky, and inside it a third, thinner still.',
      'A spinning hole drags light round with it. Seen from the side, its shadow is pushed towards the side that turns away from you and flattened on the side that turns towards you.',
    ].join('\n\n'),
    approximations: [
      'Round a single hole, whether a ray ends on the hole is settled exactly, before it is followed, from the quantities a ray keeps all along its path. With several holes, or with a star or planet close by, a ray is counted as lost once it is nine tenths of the way from the horizon to the smallest orbit light can hold; no ray that goes below that orbit comes back out.',
      'The third and higher pictures inside the ring are thinner than a pixel and are not resolved. Near the ring each pixel is worked out from up to four rays and their light averaged, so that the thin ring is drawn as a line and not as a row of dots; elsewhere a pixel is one ray.',
      'Trails and diagram lines are drawn flat on top of the picture. Each hole hides them as a ball the size of its shadow would, about 5.2 times its mass in radius, with a soft edge: what is drawn behind it or inside it fades out over the shadow, what is in front stays in view. The real light of something that close to a hole would be bent round the shadow instead.',
    ],
    sources: [LUMINET_1979, GRALLA_LENSING, JAMES_2015],
  },
  {
    id: 'lens-far',
    feature: 'picture',
    title: 'Far from the hole',
    order: 30,
    body: [
      'Light that passes far from the hole is only bent a little, by an angle that falls off with distance: four times the hole\'s mass M divided by how closely the ray passes. For those rays the program does not take steps. It works the bend out in one go and looks the star map up in the bent direction. Rays that pass closer than 20 to 40 M, depending on the quality setting, or close enough to meet the disk, are followed step by step, inside a ball of 150 M round the hole (larger for a larger disk).',
      'From very far away the hole is a speck, but it still bends the light of the stars behind it. The picture keeps that bending even when the hole itself is smaller than a pixel.',
    ].join('\n\n'),
    approximations: [
      'The one-go formula for distant rays is good to a few thousandths of a radian (a few tenths of a degree at worst) at 20 M, and better farther out. Where it takes over from the stepped calculation the two are blended over the last quarter of that distance, so no seam shows.',
      'For a spinning hole the one-go formula treats the hole as an unspinning one moved slightly sideways, which is right for rays that pass far away.',
      'Beyond 150 M a ray is taken to travel in a straight line, with a small correction for the hole\'s spin.',
      'A hole whose shadow is under half a pixel wide is not stepped through at all; only its bending of the sky is drawn.',
      'With more than one hole, each bends distant light on its own and the bends are added.',
    ],
    sources: [KEETON_PETTERS_2005, ASADA_KASAI_2000],
  },
  {
    id: 'lens-disk',
    feature: 'picture',
    title: 'The disk in the picture',
    order: 40,
    body: [
      'Where a ray crosses the disk, the picture shows the gas there: a glowing surface whose colour and brightness follow from its temperature. Gas moving towards you is shifted to the blue and brightened, gas moving away is reddened and dimmed, and all of it is dimmed by climbing out of the hole\'s pull. These are not effects added to the picture; they come from one number per ray, the ratio of the light\'s energy when it reaches you to its energy when it left the gas.',
      'That is why one side of the disk is much brighter than the other: seen nearly edge-on, several tens of times brighter. The brightness drawn is the disk\'s whole output over all wavelengths, which goes as the fourth power of that ratio. This is the picture Jean-Pierre Luminet first computed in 1979.',
      'With true colour switched on, the picture shows instead what eyes would get from the disk\'s real temperature. A real disk is so hot that visible light is only the faint red end of what it gives out, and in that light the two sides differ far less.',
      'The brightness scale is set so that only the hottest gas, on the inner edge of the side coming towards you, is drawn near white, and the rest of the disk keeps its true proportions: far out, the disk gives out about a fiftieth of what its hottest ring does, and the picture shows it that much dimmer. A real disk would outshine every star in the picture by an enormous factor.',
    ].join('\n\n'),
    approximations: [
      'The disk has no thickness and nothing can be seen through it, except that its outermost few hundredths fade out so that it does not end in a jagged line. A real disk has no sharp outer edge either, but this fade is drawn, not computed.',
      'In the default view colour and brightness are worked out separately: the colour is that of the temperature the disk is shown at, shifted by the ray\'s ratio, and the brightness is the total over all wavelengths. A surface that really had the shown temperature would look more lopsided still.',
      'Each disk\'s brightness on screen is scaled to its own brightest ring as seen from straight above, at a tenth of the Eddington feeding rate, so a disk round a fast-spinning hole is not drawn darker than one round a slow hole. Feeding it faster or slower changes its brightness in proportion and its colour as the fourth root of the rate, as the physics says. Within one disk every ratio of brightness is kept.',
      'With more than one hole the gas of each disk is taken to orbit its own hole only.',
    ],
    sources: [LUMINET_1979, JAMES_2015],
  },
  {
    id: 'lens-bodies',
    feature: 'picture',
    title: 'Stars and planets close to a hole',
    order: 50,
    body: [
      'A star or planet that comes close to a hole is drawn by the same backward rays as everything else, so it is bent, stretched and doubled exactly as its light would be: a star passing behind the hole smears into arcs and, at the right moment, a ring. Its light is shifted by its speed and by the hole\'s pull like the light of the disk.',
      'Farther out, where the bending is slight, bodies are drawn in the ordinary way and moved to where their light appears to come from.',
    ].join('\n\n'),
    approximations: [
      'At most eight nearby bodies are drawn this way at once.',
      'A body is a perfect ball; a star being pulled apart is shown as gas by another part of the program.',
      'A planet is lit from the direction of its star or of the disk along a straight line, at a fixed brightness; the light that falls on it is not bent.',
      'Where a body passes from one way of drawing to the other, its place in the picture can shift by a few pixels.',
    ],
    sources: [JAMES_2015],
  },
  {
    id: 'lens-pair',
    feature: 'picture',
    title: 'Two holes in one picture',
    order: 55,
    body: [
      'No one has an exact formula for the space round two black holes. To bend light round a pair, the picture adds the two holes\' pulls together, each hole\'s as if it were alone, frozen at the moment shown. Far apart that is very nearly right: each hole casts its own shadow, and each shadow is bent and stretched by the other, as two lenses would bend each other\'s images.',
      'In the last orbits it is only a picture. There the real space and time are known only from full computer simulations, and the sum used here stops being a proper description of space and time at all once the holes are closer than about 8 times their mass. At the moment the merger model says they become one, the two are drawn at the same place and then replaced by the single remnant, with its own mass and spin.',
    ].join('\n\n'),
    approximations: [
      'The pulls of the holes are added; at close range the true combined spacetime is different, and the shapes of the two shadows as they meet are illustration.',
      'At the hand-over the shadow shrinks by about 5 percent in one frame: the remnant is lighter than the pair by the energy the waves carried away, which in reality leaves over the last few orbits and the ringing.',
      'The wobble of the remnant\'s shape while it rings is not drawn; the remnant is a steady spinning hole from its first frame.',
      'For the first moments after a scene with two or more holes opens, while the picture for several holes is being prepared (the caption says so), only the heaviest hole bends the light; the others then join the picture.',
      'Gas round several holes is drawn as glowing points moved to where their light first appears, not followed along the bent rays as it is round a single hole.',
    ],
    sources: [JAMES_2015, COMBI_2021, BOHN_2015],
  },
  {
    id: 'lens-inside',
    feature: 'picture',
    title: 'The view from inside',
    order: 60,
    body: [
      'The coordinates the program works in stay well behaved at the horizon, so the picture from inside a hole is made in exactly the same way as from outside. Light from the outside world still reaches a camera that has fallen in; it is crowded into a shrinking, brightening patch of sky while the rest of the view goes dark.',
      'The dark part is the directions from which light would have had to come out of the hole\'s own past, and there is none.',
    ].join('\n\n'),
    approximations: [
      'Inside the horizon a ray that has not found its way out within the step limit is drawn black.',
      'Within a thousandth of M of the ring-shaped singularity of a spinning hole the numbers are held fixed.',
    ],
    sources: [VISSER_2007, JAMES_2015],
  },
];
