// What the notes panel says about the accretion disk and its colour (architecture.md section
// 5.10): what is computed, what is approximate, and where it comes from, in a visitor's words.
//
// The one thing to know before changing anything: every number in this text was printed by a
// test in tests/physics/disk/ (the peak radius, the efficiencies, the temperatures, the 1,900 K
// gamut edge, the size of the colour error). If the physics changes, run the tests and bring
// the words back into line; a note that disagrees with the code is a defect. The registry finds
// this file by its name and needs the export to be called `notes`.
import { type PhysicsNote, type Source } from '../../contracts/notes';

const PAGE_THORNE: Source = {
  cite: 'Page and Thorne 1974',
  where: 'Disk-accretion onto a black hole. I. Time-averaged structure of accretion disk. Astrophysical Journal 191, 499',
  url: 'https://ui.adsabs.harvard.edu/abs/1974ApJ...191..499P',
};
const THORNE: Source = {
  cite: 'Thorne 1974',
  where: 'Disk-accretion onto a black hole. II. Evolution of the hole. Astrophysical Journal 191, 507',
  url: 'https://ui.adsabs.harvard.edu/abs/1974ApJ...191..507T',
};
const BARDEEN: Source = {
  cite: 'Bardeen, Press and Teukolsky 1972',
  where: 'Rotating black holes: locally nonrotating frames, energy extraction, and scalar synchrotron radiation. Astrophysical Journal 178, 347',
  url: 'https://ui.adsabs.harvard.edu/abs/1972ApJ...178..347B',
};
// The turbulence of accretion disks (the magnetorotational instability). Cited from memory for
// the streaks' motivation only; no number is taken from it.
const BALBUS_HAWLEY: Source = {
  cite: 'Balbus and Hawley 1991',
  where: 'A powerful local shear instability in weakly magnetized disks. I. Linear analysis. Astrophysical Journal 376, 214',
  url: 'https://ui.adsabs.harvard.edu/abs/1991ApJ...376..214B',
};
const JAMES: Source = {
  cite: 'James, von Tunzelmann, Franklin and Thorne 2015',
  where: 'Gravitational lensing by spinning black holes in astrophysics, and in the movie Interstellar. Classical and Quantum Gravity 32, 065001',
  arxiv: '1502.03808',
};
const WYMAN: Source = {
  cite: 'Wyman, Sloan and Shirley 2013',
  where: 'Simple analytic approximations to the CIE XYZ color matching functions. Journal of Computer Graphics Techniques 2(2), 1',
  url: 'https://jcgt.org/published/0002/02/01/',
};
const CIE: Source = {
  cite: 'CIE 1931 standard colorimetric observer',
  where: 'Colour-matching functions of the CIE 1931 standard colorimetric observer, International Commission on Illumination',
  doi: '10.25039/CIE.DS.xvudnb9b',
};
const SRGB: Source = {
  cite: 'Stokes, Anderson, Chandrasekar and Motta 1996',
  where: 'A standard default color space for the Internet: sRGB (the colour space of IEC 61966-2-1)',
  url: 'https://www.w3.org/Graphics/Color/sRGB.html',
};

export const notes: PhysicsNote[] = [
  {
    id: 'disk-light',
    feature: 'disk',
    title: 'How bright each ring of the disk is',
    order: 10,
    body: [
      'Gas does not fall straight into a black hole. It circles, and friction inside the gas lets it drift inward a little on each turn. The energy it loses on the way heats the gas, and the gas glows. The disk here is the standard model of that: thin, flat, steady, and so dense that each ring shines like a hot solid surface.',
      'For that model there is an exact formula for the light leaving each ring, found by Page and Thorne in 1974. It depends on three things only: the mass of the hole, its spin, and how fast gas is being fed in. Around a hole that does not spin, the brightest ring is at about 9.5 times the hole\'s gravitational radius, and the brightness falls to nothing at the inner edge.',
      'The feeding rate is given as a fraction of the *Eddington rate*, the rate at which the light itself would push hard enough on the gas to stop more from falling in. How much of the gas\'s mass comes out as light depends on the spin: about 5.7 percent for no spin, about 32 percent at the fastest spin allowed here, 0.998. Nuclear fusion manages 0.7 percent.',
    ].join('\n\n'),
    approximations: [
      'The disk is treated as perfectly thin and steady; a real disk flickers, has thickness, and near the Eddington rate puffs up.',
      'Nothing shines inside the inner edge, where real gas still glows a little as it plunges.',
      'Each ring sends its light equally in all directions as the gas sees it, and light that falls back onto the disk does not heat it.',
      'The total brightness shown counts all the light the disk gives off, including the few percent the hole swallows.',
    ],
    sources: [PAGE_THORNE, THORNE],
  },
  {
    id: 'disk-inner-edge',
    feature: 'disk',
    title: 'Why the disk has a gap in the middle',
    order: 20,
    body: [
      'Close to a black hole, circular orbits stop being stable. Inside a certain radius the smallest nudge sends gas spiralling in, and it crosses the horizon in a moment, with no time to shine. That radius, the *innermost stable circular orbit*, is the inner edge of the disk.',
      'For a hole that does not spin it is at 6 gravitational radii, three times the size of the horizon. Spin drags space round with the hole and lets gas that orbits the same way come closer: at spin 0.998 the edge is at about 1.24 gravitational radii, almost touching the horizon. That is why a fast-spinning hole gets so much more light out of the same gas.',
      'The dark gap between the inner edge and the black shadow is real, not a drawing choice.',
    ].join('\n\n'),
    approximations: ['The disk always turns the same way as the hole and lies in the plane of its equator; a real disk can be tilted, and then it warps.'],
    sources: [BARDEEN, PAGE_THORNE],
  },
  {
    id: 'disk-brighter-side',
    feature: 'disk',
    title: 'Why one side of the disk is brighter',
    order: 30,
    body: [
      'The gas at the inner edge moves at about half the speed of light. On the side where it comes towards you its light is squeezed to shorter waves and beamed forward, so that side looks bluer and much brighter. On the side going away the light is stretched, redder and dimmer. On top of that, all the light loses energy climbing away from the hole.',
      'Both effects are one number, the ratio of the energy a photon arrives with to the energy it left with. It is computed exactly for every pixel, from the path the light took and the orbit of the gas it left. A glowing surface seen through such a shift still looks like a glowing surface, only hotter or cooler by that ratio, so the colour and the brightness both follow from one temperature.',
      'Seen from straight above there is no bright side: the gas moves across your line of sight everywhere, and only the reddening remains.',
    ].join('\n\n'),
    approximations: ['With two or more holes on screen the shift is worked out from the gas moving around its own hole only, as if the others were not pulling on it.'],
    sources: [PAGE_THORNE, BARDEEN, JAMES],
  },
  {
    id: 'disk-over-the-top',
    feature: 'disk',
    title: 'Why the far side of the disk arches over the hole',
    order: 40,
    body: [
      'The disk is flat. The arch you see above the black shadow is the part of the disk *behind* the hole: its light sets off upward, is bent over the top of the hole and comes down to you. The thinner arc under the shadow is the underside of the same far part, with its light bent round the bottom.',
      'Closer to the shadow there are fainter, thinner rings: light that went all the way round the hole once, or more, before leaving. Nothing is painted in. Each pixel follows one ray of light backwards until it meets the disk, the hole or the sky.',
    ].join('\n\n'),
    approximations: ['Each pixel traces a single ray, so the thinnest rings are only as sharp as the pixels.'],
    sources: [JAMES],
  },
  {
    id: 'disk-colour',
    feature: 'disk',
    title: 'What colour the disk really is, and why it is shown differently',
    order: 50,
    body: [
      'The colour of a glowing surface depends only on its temperature: dull red near 1,000 kelvin, yellow-white like the Sun near 5,800, blue-white above 10,000. The disk of a black hole ten times the Sun\'s mass, fed at the Eddington rate, peaks at about 7 million kelvin. Around a hole of 4 million solar masses the same disk peaks at about 280,000 kelvin. Both shine mostly in X-rays or ultraviolet, and to the eye both would be the same blue-white all over.',
      'So by default the picture rescales the temperatures: the hottest ring is shown at a temperature you choose, and every other part keeps its exact ratio to it, including the shifts from motion and gravity. The pattern of colour and brightness is the real one; the scale is not. *True colour* removes the rescaling. The makers of the film Interstellar met the same problem and chose a cool, 4,500 kelvin disk.',
      'The chosen temperature is the one at a tenth of the Eddington rate, the rate the scenes use where no rate is measured. A disk fed faster or slower than that keeps the real proportions: ten times the feeding makes it ten times as bright and about 1.8 times as hot (the fourth root of ten), as it would be. So the flare of gas after a star is torn apart, or a change of the rate in the editor, shows in the picture, not only in true colour.',
      'The colour for each temperature comes from one table: the spectrum of a hot surface, weighed by the standard measurements of how human eyes respond to each wavelength, and converted to the colours a screen can show.',
    ].join('\n\n'),
    approximations: [
      'The eye\'s response curves are a published formula fitted to the standard table, not the table itself; colours are off by about 0.001 to 0.004 in the usual colour coordinates, too little to see.',
      'Below about 1,900 kelvin a glowing surface is a deeper red than a screen can show; it is drawn as the nearest red the screen has, at the right brightness.',
      'The disk is treated as a perfect glowing surface; real disks are somewhat bluer than their temperature suggests because of how light scatters in their hot outer layer.',
      'Brightness on screen is set by the exposure, as in a camera; a real disk would be blindingly bright.',
    ],
    sources: [CIE, WYMAN, SRGB, JAMES],
  },
  {
    id: 'disk-pattern',
    feature: 'disk',
    title: 'The streaks on the disk: illustration on a true average',
    order: 60,
    body: [
      'A real accretion disk is not smooth. Its gas is stirred by magnetic turbulence, and because the inner gas orbits faster than the outer, every clump is sheared into a thin streak that trails behind. Computer simulations of disks show fine spiral filaments, tightly wound.',
      'The disk here shows streaks of that kind. Each is carried round at the true orbital speed of the gas at its radius, so when time runs the inner rings overtake the outer ones. A brighter streak is also a little hotter, and so a little bluer, as a hotter patch of gas would be.',
      'The streaks themselves are made up: they are not computed from a simulation of the gas, and their shapes, sizes and contrast (typically about a fifth brighter or dimmer, the brightest filaments up to about two and a half times) are chosen to look like simulated disks. What is real is the average. Round every ring the streaks add up to exactly the brightness of Page and Thorne\'s formula, so the disk as a whole sends out what it would without them. They are switched off in true colour, and with the "Disk pattern" setting.',
    ].join('\n\n'),
    approximations: [
      'The streaks are illustration, not a simulation of turbulence. Each set of them lives for about half an orbit and fades as the next appears, so that they do not wind up into ever finer lines.',
      'Streaks finer than a pixel fade out instead of flickering. Where the disk is seen very slanted this can move the brightness of a ring on screen by up to about 3 percent.',
    ],
    sources: [BARDEEN, BALBUS_HAWLEY, PAGE_THORNE],
  },
];
