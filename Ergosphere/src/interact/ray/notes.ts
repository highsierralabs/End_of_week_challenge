// What the "Trace a ray" tool computes and what it approximates, and the photon sub-rings it can
// show, in a visitor's words (plan T20 Rev 5, architecture.md section 5.10). The notes panel
// collects this list through the registry.
//
// The one thing to know before changing anything: the palette's one-line pointer at the
// sub-rings links to `SUBRING_NOTE` by id, and the tool's read-out uses the words "image order
// n (half-orbits)" that the first note defines. Change the definition of the order in trace.ts
// and the sentences below change in the same edit.
import { type PhysicsNote, type Source } from '../../contracts/notes';

export const SUBRING_NOTE = 'ray-photon-subrings';
export const RAY_TOOL_NOTE = 'ray-trace-tool';

// Read on 2026-12-05 on arXiv (abstract page and text of version 2); the journal reference and
// DOI are the ones the arXiv record gives.
const JOHNSON_2020: Source = {
  cite: 'Johnson et al. 2020',
  where: 'Universal interferometric signatures of a black hole\'s photon ring. Science Advances 6, eaaz1310',
  doi: '10.1126/sciadv.aaz1310',
  arxiv: '1907.04329',
};
// As cited by plan T02 (src/physics/kerr/notes.ts and trace.ts) and plan T04.
const LUMINET_1979: Source = { cite: 'Luminet 1979', where: 'Image of a spherical black hole with thin accretion disk. Astronomy and Astrophysics 75, 228', url: 'https://articles.adsabs.harvard.edu/pdf/1979A%26A....75..228L' };
const CARTER_1968: Source = { cite: 'Carter 1968', where: 'Global structure of the Kerr family of gravitational fields. Physical Review 174, 1559', doi: '10.1103/PhysRev.174.1559' };
const BPT_1972: Source = { cite: 'Bardeen, Press and Teukolsky 1972', where: 'Astrophysical Journal 178, 347', url: 'https://articles.adsabs.harvard.edu/pdf/1972ApJ...178..347B' };

export const notes: PhysicsNote[] = [
  {
    id: SUBRING_NOTE,
    feature: 'picture',
    title: 'Photon sub-rings: the hole seen again and again',
    order: 70,
    body: [
      'Light that passes close to a black hole can be swung round it before it escapes. Just outside the edge of the shadow lies a thin *photon ring*, and it is not one ring but a nested sequence of them, called sub-rings. Each is labelled by n, the number of half-orbits its light made round the hole between its source and the camera (Johnson et al. 2020).',
      '- n = 0 is the direct image: the disk and the sky much as they would look without the hole, only bent.\n- n = 1 is light that went half way round first: the underside of the disk, seen over the top of the shadow, and the sky behind the camera.\n- n = 2, 3 and so on went round again each time. Each is a smaller, fainter copy of the whole view, packed closer to the shadow\'s edge.',
      'Each sub-ring is thinner than the one before by a fixed factor, e to the power of a Lyapunov exponent that measures how unstable the orbits of light round the hole are. Without spin that factor is e^(-pi), about 4 percent: so the n = 2 sub-ring is about 23 times thinner than the n = 1, and on this screen usually far thinner than a pixel. Johnson et al. showed that a radio telescope array long enough (a station in Earth orbit for n = 1, on the Moon for n = 2) would see each sub-ring as its own ripple in the data, which would measure the hole\'s mass and spin and test general relativity.',
      'With the "Trace a ray" tool, click just outside the shadow and press "Next sub-ring": the tool steps towards the edge until the ray goes half a turn further round, and shows how little the pixel had to move.',
    ].join('\n\n'),
    approximations: [
      'Johnson et al. count half-orbits between turning points of the light\'s motion in latitude. The tool counts, for light from the disk, the times the ray crossed the disk\'s plane before the crossing it came from, and, for light from the sky or a body, its total bending in half turns. The three agree for a ray that winds round many times, and can differ by one for a ray that only grazes.',
      'This build\'s picture has a step limit per pixel and pixels of finite size, so the sub-rings beyond n = 1 are mostly not resolved in the picture; the tool traces single rays without that limit.',
    ],
    sources: [JOHNSON_2020, LUMINET_1979],
  },
  {
    id: RAY_TOOL_NOTE,
    feature: 'picture',
    title: 'Tracing one ray back',
    order: 71,
    body: [
      'The picture is made by following, for every pixel, the light that arrives there back to where it came from. The "Trace a ray" tool does the same for one pixel and shows the path. It uses the same direction for the pixel as the picture does, through the camera\'s own moving frame, and the same metric; it follows the ray with a more careful integrator (the one the picture is tested against), so in the rare pixel where the two disagree, the tool is the better answer.',
      'The read-out gives where the light came from (the sky with its right ascension and declination, the disk with its radius, its temperature and the shift g, the horizon, or a body), how far round the hole it went, its closest approach, and two numbers that do not change along a ray round one spinning hole: the impact parameter b = L/E, its angular momentum about the spin axis per unit energy, and Carter\'s constant Q, which measures how far it climbs out of the equator (Carter 1968; Bardeen, Press and Teukolsky 1972).',
      'The path is drawn as a diagram: at its coordinate positions, in straight-line perspective, like the other overlays. Seen from the camera it was traced from, it starts at your eye and so looks like a point at first; turn the view, or press "Look from the side".',
    ].join('\n\n'),
    approximations: [
      'Light travel time is ignored, as in the picture: the ray sees the scene frozen as it is now, holes and bodies included.',
      'With several holes, b and Q are given about the hole the ray came closest to; they are then not exactly conserved.',
      'The star named for a sky direction is the nearest one in the bright-star file (magnitude 6.5 and brighter), not a star the ray is known to have hit.',
      'The disk\'s temperature is the thin-disk model\'s (Page and Thorne 1974); the picture may show it at a display temperature instead.',
      'Past about a thousand masses from the holes the rest of the bend is added in closed form, as if all the mass were one hole without spin.',
    ],
    sources: [CARTER_1968, BPT_1972, LUMINET_1979],
  },
];
