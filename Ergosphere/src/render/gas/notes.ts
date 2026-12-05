// What the gas picture and the disruption panel show and what they leave out, in a visitor's
// words (plan T23, architecture.md sections 5.7 and 5.10). The notes panel collects this list
// through the registry.
//
// The one thing to know before changing anything: an approximation that is in the code but not
// in this file is a defect. The numbers quoted here are the code's (physics.ts, image.ts) and
// tests/render/gas/notes.test.ts looks for them in the text, so a change to a constant changes
// the sentence in the same edit.
import { type PhysicsNote, type Source } from '../../contracts/notes';

const BELOBORODOV_2002: Source = { cite: 'Beloborodov 2002', where: 'Astrophysical Journal 566, L85', arxiv: 'astro-ph/0201117' };
const PRICE_2024: Source = { cite: 'Price, Liptai, Mandel, Shepherd, Lodato and Levin 2024', where: 'Astrophysical Journal Letters (2024), arXiv:2404.09381', arxiv: '2404.09381' };
const BONNEROT_2016: Source = { cite: 'Bonnerot, Rossi, Lodato and Price 2016', where: 'Monthly Notices of the Royal Astronomical Society 455, 2253', arxiv: '1501.04635' };
const HAYASAKI_2013: Source = { cite: 'Hayasaki, Stone and Loeb 2013', where: 'Monthly Notices of the Royal Astronomical Society 434, 909', arxiv: '1210.1333' };
const LODATO_2009: Source = { cite: 'Lodato, King and Pringle 2009', where: 'Monthly Notices of the Royal Astronomical Society 392, 332', arxiv: '0810.1288' };
const PRICE_2018: Source = { cite: 'Price et al. 2018', where: 'Publications of the Astronomical Society of Australia 35, e031', arxiv: '1702.03930' };

export const notes: PhysicsNote[] = [
  {
    id: 'gas-reading-the-stream',
    feature: 'fluid',
    title: 'Reading the stream',
    order: 60,
    body: [
      'When a star is pulled apart its gas is drawn as glowing particles. At first they still sit together as the star. As it passes the hole they stretch into a long, thin stream: the half nearer the hole is bound to it and swings out and back, the far half leaves for good, so the stream grows longer by the hour.',
      'The bound gas comes back to the hole first at its head, then the rest along the stream. Close to the hole its orbit is swung round, because the hole\'s gravity there is stronger than Newton\'s law gives, so the returning gas crosses the stream that is still falling in and crashes into it. That is where the gas heats up. What happens next depends on the gas\'s heat (the choice in the disruption panel, explained in the note on it): if it radiates that heat, the stream winds into thin loops that close into a ring at about twice the closest distance; if it keeps it, the gas turns from orange to blue and puffs up into a thick, hot cloud.',
      'For a star like the Sun and a hole of a million solar masses the first gas comes back about a month after the pass. In the scene "A star on a tight orbit" the star was already bound to the hole, so its gas comes back within hours and the winding can be watched in a visit.',
      'The stream is far bigger than the star or the hole: the gas that comes back after a month first swings out thousands of times the hole\'s size. So the disruption scenes start with the camera far back, looking a little past the hole along the way the stream will go, and the star, the hole and the ring are only a few pixels across; the panel\'s camera buttons, or zooming in, show them close.',
      'A star that falls straight into the hole, without a closest approach outside it, is stretched by the tide on the way in but swallowed before a stream can form, so there is little to see. A star heavier than a tenth of the hole is not torn apart at all in this sense: the two are comparable bodies, the formula for where a star comes apart no longer holds, and they are left to move as points.',
      'The disruption panel shows how fast the gas is coming back against the simple law that the rate falls off as the time to the power -5/3, and where the star\'s mass has gone: still a star, coming back, leaving, or swallowed.',
    ].join('\n\n'),
    approximations: [
      'Each particle is drawn as a soft round spot the size of the gas it stands for; the real stream is far thinner than 16,384 particles can show, so the stream looks beaded and too wide.',
      'Cooling is one of two limits, chosen in the panel: all the heat of a collision radiated at once, or none of it. Real gas lies between.',
      'The return rate is worked out as if every particle now moved freely on a closed orbit about the hole.',
    ],
    sources: [PRICE_2024, BONNEROT_2016, HAYASAKI_2013, LODATO_2009],
  },
  {
    id: 'gas-colours',
    feature: 'fluid',
    title: 'What the colours and brightness of the gas mean',
    order: 70,
    body: [
      'Each particle\'s temperature comes from its heat: the energy per kilogram of an ideal gas of the Sun\'s make-up, with a mean particle mass of 0.6 proton masses. Inside a star like the Sun that is a few million kelvin; the stream cools as it stretches, to thousands; gas that crashes into itself near the hole reaches billions.',
      'True colours over that range would be all blue-white or invisible, so the picture compresses it, as it does for the disk. The temperature the star\'s light came from is shown as the star\'s own surface colour, and every other temperature by the fourth root of its ratio to that: the cooled stream glows orange-red, the star yellow-white, heated gas blue. On top of that the light is shifted exactly by the motion of each particle and by the hole\'s gravity, so gas coming towards you is bluer and brighter. The true colour switch in the settings shows the real temperatures instead.',
      'Brightness shows how much gas lies along each line of sight, as the published pictures of these simulations do, brightened a little where the gas is hot. A star that has just been turned into gas shines as it did as a sphere. The gas is drawn as glowing, see-through gas: where little of it lies along the line of sight it adds a little light and the stars and the shadow of the hole show through it; only the densest knots come near full brightness. The scale follows the gas in view, like the exposure of a camera: it is set so that most of the gas on screen shows clearly and only the brightest knots, such as a clump near the hole, run to full brightness, and it shows about three and a half powers of ten below that, so a stream thousands of times fainter than the star stays visible. When gas covers much of the screen the whole of it is dimmed, so it never hides the sky like a sheet. A blob of gas so close to the camera, or so spread out, that it would cover a large part of the screen fades away instead of being drawn. The gas is shown far brighter than it would look.',
    ].join('\n\n'),
    approximations: [
      'The colours of the gas are a display mapping: ratios of temperature are compressed to their fourth root before the shift of the light is applied.',
      'The brightness is a picture of how much gas there is, brightened by the eighth root of its heat; it is not worked out from how hot gas really radiates, and it is lifted by a power-law exposure set by the gas in view (the brighter part of it, not its single brightest spot), below the brightness of a star, and dimmed when gas covers much of the screen.',
      'Gas particles whose glow would spread over a large part of the screen, because they are very close to the camera or very spread out, are faded out rather than drawn; their light is left out of the picture.',
      'The shift of each particle\'s light uses its own motion and a static hole\'s gravity relative to the centre of its gas, whose shift is worked out exactly; the hole\'s spin is left out of that part. Near the hole, where the gas is drawn inside the traced picture, the shift is worked out along each ray instead, spin included, from the average motion of the gas in each box.',
    ],
    sources: [PRICE_2024, PRICE_2018],
  },
  {
    id: 'gas-lensing',
    feature: 'fluid',
    title: 'Why gas behind the hole appears beside it',
    order: 80,
    body: [
      'Light from gas near the hole bends on its way to you, so the gas is seen where its light arrives from, not where it is. Gas directly behind the hole appears as a ring round the shadow, the far side of a ring of gas seems lifted over the hole, and light that swung round the hole shows the same gas a second time, as a thin arc on the other side of the shadow, hugging its edge.',
      'Close to the hole (within about 30 gravitational radii on a desktop, 25 on a laptop) the gas is drawn inside the ray-traced picture itself. Each frame the particles are spread into a grid of small boxes round the hole, each about one gravitational radius across, and every light ray that is traced through that grid picks up the glow of the gas it passes, along its bent path, until it meets the shadow, the disk or a body. That gives the second image, and an edge of the shadow that is right: the gas in front of the hole covers it, the gas behind it does not. The shift of the light is worked out from the ray itself, so the second image, whose light left the gas in another direction, has its own colour. The colours and brightness follow the same rules as the spots farther out, and a particle near the grid\'s edge is shared between the two ways of drawing it, so the gas does not jump where it crosses.',
      'Farther out each particle is drawn as a spot moved to where its first image would be, worked out by the black-hole module\'s light-bending map, the same one the bodies use: the exact angle a ray sweeps round a hole that does not spin, after the approach of Beloborodov. It was checked against light rays followed step by step and agreed to better than a hundredth of a percent from three times the horizon\'s radius outward. There the second image is far fainter and is left out.',
      'The gas is hidden where the shadow, the disk or a body is in front of it.',
    ].join('\n\n'),
    approximations: [
      'Near the hole the gas is smoothed over boxes about one gravitational radius across, so a thin stream looks wider there than farther out; gas too thin and spread out for the boxes, and a star still whole, are drawn as spots, first image only.',
      'Within one box the gas is given one velocity and one temperature, the averages weighted by its glow; where two streams cross in one box, their colours are averaged.',
      'The gas only glows; it does not absorb or block light from behind it.',
      'On a phone the grid is switched off and all the gas is drawn as spots, first image only.',
      'Farther out only the first image of each particle is drawn; the faint second and later images are left out.',
      'The bending map is for a hole that does not spin, and is applied from twice the horizon\'s radius (4 gravitational radii) outward; a spinning hole bends light a little differently. Inside the grid the rays are the full ones of the picture, spin included.',
    ],
    sources: [BELOBORODOV_2002],
  },
  {
    id: 'gas-missing',
    feature: 'fluid',
    title: 'What the gas simulation leaves out',
    order: 90,
    body: [
      'The gas here feels its own pressure, its own gravity and the exact gravity of the hole. It does not feel light: in a real disruption the light of the hot gas pushes on it and can blow much of it away. Its cooling by shining is one of two limits you choose (all the heat of a collision radiated at once, or none), not a model of the light. It has no magnetic fields, which in a real disk let gas fall inwards. And near the hole, where it is drawn inside the traced picture, it glows but does not dim what lies behind it.',
      'So the picture shows how the debris moves, not how a real disruption looks through a telescope, which is a flare of ultraviolet and X-ray light that rises over weeks and fades over months.',
    ].join('\n\n'),
    approximations: [
      'No radiation pressure and no magnetic fields; cooling only as one of two limits.',
      'Gas particles are ray traced as a glowing volume only within about 30 gravitational radii of the hole, on a grid of boxes about one gravitational radius across; farther out they are drawn as spots over the picture.',
    ],
    sources: [PRICE_2024, BONNEROT_2016],
  },
];
