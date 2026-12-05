// What the overlays are and are not, in a visitor's words (plan T16; architecture.md section
// 5.10). The notes on what the horizon, the ergosphere, the photon orbit, the innermost stable
// orbit and the tidal radius mean are in the Kerr module's and the editor's notes; these three
// are about how they are drawn. The registry finds this file by its name.
//
// The one thing to know before changing anything: the "diagram" tag the shell shows while an
// overlay is on links to the note 'overlays-diagram' by its id (`DIAGRAM_NOTE_ID` in layer.ts).
// Text only: this file imports nothing but the note's type.
import { type PhysicsNote, type Source } from '../../contracts/notes';

const BPT_1972: Source = {
  cite: 'Bardeen, Press and Teukolsky 1972',
  where: 'Astrophysical Journal 178, 347',
  url: 'https://articles.adsabs.harvard.edu/pdf/1972ApJ...178..347B',
};
const VISSER_2007: Source = { cite: 'Visser 2007', where: 'The Kerr spacetime: a brief introduction, arXiv:0706.0622', arxiv: '0706.0622' };
export const notes: PhysicsNote[] = [
  {
    id: 'overlays-diagram',
    feature: 'overlays',
    title: 'Why the overlays do not line up with the picture',
    order: 5,
    body: [
      'The picture of a black hole is what a camera would record: every ray of light that reaches it has been bent on the way. The overlays are not part of that picture. They are *diagrams*, drawn on top of it, that mark where things are: the horizon, the ergosphere, the orbits. Their lines run straight from each place to your eye, as lines on a map would, and they are not bent by the hole.',
      'So the two disagree close to a hole, and that is the point. The horizon of a hole without spin is at 2 M, but the black disk you see, the shadow, has a radius of about 5.2 M, because light passing closer than that is caught. Switch the horizon on and its wireframe sits well inside the shadow. The photon orbit at 3 M also sits inside it. Nothing is wrong: the diagram shows where the surface is, the picture shows where its darkness appears to come from.',
      'A spinning hole is drawn wider than it is tall. That is a property of the coordinates the program works in, in which the surface of constant distance from a spinning hole is a flattened ball; it is not something a camera would see.',
      'Each overlay has its own colour and its own dash pattern, the same as in the list of switches, so that they can be told apart without telling colours apart. The half of a wireframe that is on the far side is drawn fainter.',
    ].join('\n\n'),
    approximations: [
      'Overlays are drawn with straight lines of sight and are not bent by the hole, so near a hole they do not match the lensed picture underneath.',
      'A wireframe is not hidden by what is in front of it: a horizon behind the disk is still drawn.',
      'A hole smaller than about a pixel gets a small ring as a marker and no diagram.',
    ],
    sources: [BPT_1972, VISSER_2007],
  },
  {
    id: 'overlays-orbit-paths',
    feature: 'overlays',
    title: 'Orbit paths and trails',
    order: 70,
    body: [
      'An *orbit path* is where a body would go if only the body it circles pulled on it, by Newton\'s law, from its position and speed right now: an ellipse if it is bound, an open curve if it is passing through. The body it circles is taken to be the one whose pull varies most strongly across the body\'s position, which is why the Moon is drawn circling the Earth and not the Sun. An open curve is drawn only part of the way out. A path much larger than what the camera shows, or an open one, is drawn as a short stretch either side of the body that fades out, so it shows the way the body is going without a line across the whole picture; move the camera out to see more of it.',
      'A *trail* is where the body has actually been. Far from everything the two agree. Where they part, something else is acting: another body, or, close to a hole, relativity. There an orbit does not close: the trail turns into a rosette while the path stays a single ellipse that keeps being redrawn.',
      'A trail is thinned as it is stored, so that a long one costs little. The thinning never moves the line by more than about half a pixel at the zoom it was recorded at; zoom far in on an old trail and you may see its corners.',
    ].join('\n\n'),
    approximations: [
      'An orbit path is the Newtonian two-body curve; near a black hole real paths precess and plunge, and the path drawn there is only a guide.',
      'A trail is a thinned record: accurate to about half a pixel at the zoom it was recorded at, and limited to the last few hundred points.',
      'Trails, like bodies, are drawn at the first image of each point where light bends round a hole; further images are not drawn.',
    ],
    sources: [BPT_1972],
  },
  {
    id: 'overlays-grid-markers',
    feature: 'overlays',
    title: 'Grid, spin axis and markers',
    order: 80,
    body: [
      'The *grid* is a ruler laid in the equatorial plane of the hole the view is centred on, or in the scene\'s own plane when there is no hole: rings at round numbers of the length unit you chose, and spokes. The spacing changes as you move in and out. Like the other overlays it marks coordinate distances; near a hole those are not the distances a tape measure would give.',
      'The *spin axis* arrow points the way the hole turns by the right-hand rule: seen from the arrow\'s tip, the hole and everything it drags turn anticlockwise. A hole without spin has no arrow.',
      'A planet or a hole that would be smaller than a pixel is given a small ring so that it can be found, and a planet is never drawn smaller than about a pixel and a half. A probe is a diamond with a short tick in the direction it is moving. The larger ring marks the body that is selected.',
    ].join('\n\n'),
    approximations: [
      'Grid rings are circles of constant coordinate distance, not of constant measured distance; along a line towards a hole the two differ by about 3 percent at 30 M and by more closer in.',
      'Markers are drawn over everything, also over a body that is in front of them.',
    ],
    sources: [VISSER_2007],
  },
];
