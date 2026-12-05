// How stars, planets and probes are drawn when they are away from a hole, and what that leaves
// out, in a visitor's words (plan T16; architecture.md section 5.10). The registry finds this
// file by its name.
//
// The one thing to know before changing anything: every shortcut in this folder has its
// sentence here (the made-up brightness of planets, the one limb-darkening number, the rigid
// first image, the straight lines of sight). A new shortcut gets a new sentence in the same
// change. Text only: this file imports nothing but the note's type.
import { type PhysicsNote, type Source } from '../../contracts/notes';

const BELOBORODOV_2002: Source = { cite: 'Beloborodov 2002', where: 'Astrophysical Journal 566, L85', doi: '10.1086/339511', arxiv: 'astro-ph/0201117' };
const WYMAN_2013: Source = {
  cite: 'Wyman, Sloan and Shirley 2013',
  where: 'Simple analytic approximations to the CIE XYZ color matching functions. Journal of Computer Graphics Techniques 2(2), 1',
  url: 'https://jcgt.org/published/0002/02/01/',
};

export const notes: PhysicsNote[] = [
  {
    id: 'bodies-stars',
    feature: 'picture',
    title: 'Stars as bodies',
    order: 70,
    body: [
      'A star you place in the scene is a glowing ball. Its colour is that of a hot body at its surface temperature: about 3,000 kelvin is orange-red, the Sun\'s 5,772 kelvin is close to white, and above 10,000 kelvin a star is blue-white. Hotter also means much brighter for the same size: a star at 30,000 kelvin is drawn about 66 times as bright, patch for patch, as one like the Sun. In the display view (not true colour) a star hotter than the Sun is held at the brightness of the Sun at its middle, so that its colour still shows instead of burning out to white beside a disk drawn at its own scale; true colour keeps the full brightness.',
      'The edge of a star\'s disc is dimmer than its middle, because at the edge you look into its outer, cooler layers at a slant. The middle is drawn two and a half times as bright as the very edge.',
      'When you move away, a star shrinks to less than a pixel. It is then drawn as a small soft point carrying the same total light as its disc, so it fades smoothly with distance and never drops out between pixels. The glow round a bright star is added by the camera model (bloom), not by the star.',
      'A star\'s light is shifted on its way to you, the same way the ray-traced part of the picture shifts it: redder and dimmer when the star moves away from you or sits deep in a hole\'s pull, bluer and brighter when it comes towards you or when you fall towards it. A Sun-like star moving straight away from you at a little under a fifth of the speed of light is drawn as a star of about 4,800 kelvin, and so with about half the light. The same shift brightens or dims planets and clouds, by the fourth power of how much their light is shifted.',
    ].join('\n\n'),
    approximations: [
      'The shift of a star\'s light is worked out along the straight line from the star to you, not along the bent path the light really takes. Close to the ray-traced zone that makes a star moving at a fifth of the speed of light about 2 percent too bright.',
      'The darkening towards a star\'s edge uses one textbook number for every star and every colour (the edge at 40 percent of the middle). It was written from memory of the standard result and not checked against a source.',
      'A star is a sphere of one temperature: no spots, no flattening by rotation, no corona.',
      'The brightness scale is chosen so that the Sun\'s surface is a few times brighter than white on screen; against a real exposure for an accretion disk, stars would be shown differently.',
    ],
    sources: [WYMAN_2013],
  },
  {
    id: 'bodies-planets',
    feature: 'picture',
    title: 'Planets and probes',
    order: 75,
    body: [
      'A planet is lit by the nearest star, on the side that faces it; the other side is nearly black. Where a scene has no star, the glow of the nearest hole\'s disk is used as the lamp, and with neither the planet is lit from over your shoulder so that it can be seen at all.',
      'The brightness of a planet is not real. A white surface at the Earth\'s distance from the Sun is about 46,000 times dimmer than the Sun\'s own surface, far too dark to share a picture with it. So every planet is shown as if the camera were exposed for it, however far it is from its star.',
      'The bands and blotches are made up. They are worked out from the planet\'s name so that each planet looks the same every time and different from the others; heavy planets get bands, light ones a mottled surface. They are not maps of real planets. A probe has no size on this scale and is drawn as a dot.',
    ].join('\n\n'),
    approximations: [
      'A planet\'s brightness does not fall with distance from its star, and only one lamp lights it: no second star, no reflected light, no shadows of other bodies.',
      'Surfaces are invented patterns, not maps.',
      'A cloud that has not yet been turned into gas particles is drawn as a dim ball with a soft edge.',
    ],
    sources: [WYMAN_2013],
  },
  {
    id: 'bodies-first-image',
    feature: 'picture',
    title: 'Bodies seen past a hole',
    order: 80,
    body: [
      'Bodies close to a hole are part of the ray-traced picture and are bent exactly. Bodies farther out are drawn the ordinary way, with straight lines of sight, which is far cheaper, and are then *moved* to where their light would really arrive from. A star passing behind a hole therefore does not vanish behind it: it slides round the edge of the shadow, as its image truly would.',
      'The move uses a short formula for the bending of light by a hole without spin. It gives the position of the first image, the one whose light took the short way round. It is good to a few percent for a body in front of a hole or beside it, as long as it is farther than 4 M from it. For a body almost exactly behind a hole it puts the image too far out, by up to twice the right distance from the hole\'s centre. It applies wherever the line of sight passes within about 20,000 M of a hole; farther out the bending is less than a pixel.',
      'What is drawn there is a round body in the new place, made larger or smaller so that it covers as much of the sky as the real image does; since lensing does not change how bright each patch of a surface looks, that also gives it the image\'s extra light. A real image this close to a hole would be stretched into an arc rather than enlarged, and a second, fainter image would appear on the other side of the hole. Those are only in the ray-traced part of the picture.',
      'Your own motion and your place near a hole change where things appear, too: a camera moving fast sees everything crowded towards the direction it is moving in. Bodies, trails and labels are drawn with that same view as the ray-traced picture, so a star keeps its place when it crosses into the ray-traced zone. The diagrams of the horizon and the orbits are not: they are drawn as plain diagrams.',
    ].join('\n\n'),
    approximations: [
      'Away from the ray-traced zone a body is moved to its first lensed image and drawn at that image\'s size, but stays round: no stretching into arcs, no second image.',
      'The bending formula ignores the hole\'s spin and is used only for points at least 4 M from the hole.',
      'For a body almost exactly behind a hole and far from it, the moved image is drawn up to twice as far from the hole\'s centre as it should be. Close to the ray-traced zone, a body well behind the hole is drawn a few pixels too far out.',
      'A planet behind a hole shows the side that faces you along a straight line; the bent light really shows a side turned towards the hole, so the lit part can differ from the ray-traced picture.',
      'With several holes the shifts each would cause are simply added.',
      'Bodies and trails are drawn as the scene is now: the time light takes to arrive is ignored.',
    ],
    sources: [BELOBORODOV_2002],
  },
];
