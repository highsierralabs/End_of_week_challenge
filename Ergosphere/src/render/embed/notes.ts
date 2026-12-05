// What the "Shape of space" diagram shows and what it leaves out, in a visitor's words (plan T36;
// architecture.md section 5.10). The registry finds this file by its name.
//
// The one thing to know before changing anything: every shortcut of src/render/embed and
// src/physics/embed has its sentence here (the rim, the added depths, the exaggeration, the
// straight lines of sight, the one slicing of time). A new shortcut gets a new sentence.
import { type PhysicsNote, type Source } from '../../contracts/notes';

/** Id of the note; the panel links to it. */
export const EMBED_NOTE_ID = 'embed-diagram';

const SADEGH: Source = {
  cite: 'Sadegh, Kiani and Nouri-Zonoz 2023',
  where: 'Embedding diagrams in stationary spacetimes (section III.B: equations 29, 30 and 31 for the Kerr slice; equation 11 for Flamm\'s paraboloid)',
  arxiv: '2308.03104',
};
const FLAMM: Source = {
  cite: 'Flamm 1916',
  where: 'Beiträge zur Einsteinschen Gravitationstheorie. Physikalische Zeitschrift 17, 448; English translation in General Relativity and Gravitation 47, 72 (2015)',
  doi: '10.1007/s10714-015-1908-2',
};
const SMARR: Source = {
  cite: 'Smarr 1973',
  where: 'Surface geometry of charged rotating black holes. Physical Review D 7, 289',
  doi: '10.1103/PhysRevD.7.289',
};
const FROLOV: Source = {
  cite: 'Frolov 2006',
  where: 'Embedding of the Kerr-Newman black hole surface in Euclidean space (section I, on Smarr\'s result)',
  arxiv: 'gr-qc/0601104',
};

export const notes: PhysicsNote[] = [
  {
    id: EMBED_NOTE_ID,
    feature: 'overlays',
    title: 'The shape of space: an embedding diagram',
    order: 40,
    body: [
      'Take the flat plane through a black hole\'s equator, at one instant, and measure it: the distance from one circle round the hole to the next, and the length of each circle. Near the hole the circles are farther apart than their lengths say they should be on a flat sheet. No flat sheet has those distances, but a curved funnel does. The funnel drawn below each hole is that surface, set in ordinary flat space so the eye can see it: walk along it and every distance is the true distance in the hole\'s equatorial plane. Without spin it is Flamm\'s paraboloid, found in 1916 and drawn in textbooks ever since (Misner, Thorne and Wheeler\'s Gravitation, section 23.8, is the classic); with spin the funnel is a little deeper and its throat longer.',
      'It is a diagram, not a view. No camera would see a funnel: the light in the picture behind it is bent by the hole, and the funnel is drawn with plain straight lines of sight. Its up-and-down direction is not a direction in space at all; it only gives the curved surface room to curve.',
      'What it shows is only the curvature of *space*, and only half the story. Gravity also slows time near a mass, and far from a hole that is almost everything: the Earth keeps to its orbit because time runs a little slower closer to the Sun, not because of the dip in space, which stretches distances there by only about a part in a hundred million. A ball rolling on a rubber sheet is pulled down by the Earth\'s gravity, which is exactly what is being explained, so it is no explanation; this funnel does not claim to be one. It shows how far apart things are, not why they move as they do.',
      '- The coloured rings are the horizon (solid), the photon orbit (dotted) and the innermost stable orbit (long dashes), in the overlay colours; a spinning hole has a second, fainter pair for orbits against the spin.\n- Every star, planet and probe has a small marker on the surface below it, joined to it by a faint line. A planet\'s marker rides the funnel as it orbits.\n- The horizon is the funnel\'s narrowest circle, 4 pi M round for every spin. The surface ends there: at constant time it does not continue inside.',
    ].join('\n\n'),
    approximations: [
      'The funnel\'s depth has no natural zero: it keeps growing slowly however far out you go. It is measured from a rim one and a half times as far from the hole as you are, so the whole funnel moves up or down as you zoom while its shape stays the same.',
      'With several holes their depths are simply added. The real space round two holes is not two funnels added together, and for a merging pair it is not even still; the drawing is illustrative.',
      'With several holes, or a hole without spin, the funnels hang from the plane of the bodies\' orbits; a tilted spin is not followed.',
      'The deeper settings (10 to 10,000 times) stretch the depth only; they are no longer a surface with the true distances. They exist because at a planet\'s distance the true dip is far too small to see.',
      '"One instant" means one choice of time, the Boyer-Lindquist time of the textbook diagrams. Another choice slices space differently and gives another funnel; the picture elsewhere in this build uses another time (Kerr-Schild).',
      'The surface exists everywhere outside the horizon for every spin this build allows (checked numerically), but not for a spin of exactly 1, whose throat is infinitely long, and the horizon\'s own surface of a hole spinning faster than about 0.87 cannot be set in flat space near its poles at all (Smarr 1973). This diagram draws only the equator.',
      'Markers and lines are drawn where the numbers put them and are not bent by the hole as the picture is.',
    ],
    sources: [FLAMM, SADEGH, SMARR, FROLOV],
  },
];
