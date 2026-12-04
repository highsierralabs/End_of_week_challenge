// What the free camera is and is not, in a visitor's words (architecture.md section 5.10). The
// notes panel (plan T18) collects this list through the registry.
//
// The one thing to know before changing anything: the camera's liberties are approximations
// like any other and must be listed here. If the camera ever gains a velocity that enters the
// picture, or picking starts to follow bent light, the sentences below change in the same edit.
import { type PhysicsNote, type Source } from '../contracts/notes';

// Title, authors and journal reference checked against the arXiv record on 2026-12-04.
const JAMES_2015: Source = {
  cite: 'James, von Tunzelmann, Franklin and Thorne 2015',
  where: 'Gravitational lensing by spinning black holes in astrophysics, and in the movie Interstellar. Classical and Quantum Gravity 32, 065001',
  arxiv: '1502.03808',
};

export const notes: PhysicsNote[] = [
  {
    id: 'camera-free',
    feature: 'picture',
    title: 'Flying the free camera',
    order: 22,
    body: [
      'The free camera is a point of view, not a thing. Gravity does not pull on it, it needs no fuel, and it goes wherever you send it, as fast as you like. Its speed follows how far away the nearest body is: it covers a fixed share of that distance each second, so an approach takes a few seconds whether you start a light year out or just above a horizon.',
      'However you fly it, the picture is the one a real observer at that spot would record: the observer described under *Who is holding the camera*. Moving the camera quickly does not squeeze the view forwards or shift its colours, as it would for a real traveller. The ship is the way to see those effects: it is a body that really moves.',
      'The camera normally stops just outside a horizon and at the surface of a star or a planet. You can choose to let it cross horizons. Inside, the picture is computed exactly as it is outside; the camera stops a little short of the ring at the centre, where the numbers run away.',
      'Labels, the selection ring and the point where a thrown body starts are placed by straight lines from the camera, as if light were not bent. Close to a hole a label can therefore sit beside the bent image of its body, not on it.',
    ].join('\n\n'),
    approximations: [
      'The camera\'s own motion never enters the picture: no aberration and no Doppler shift from flying it.',
      'The camera can outrun light and hover where nothing could; it is not a body of the simulation.',
      'Distances the camera keeps from a hole are in the simulation\'s coordinates, not distances a ruler would measure.',
      'Clicking, labels and the throw tool use straight lines from the camera and ignore the bending of light.',
    ],
    sources: [JAMES_2015],
  },
];
