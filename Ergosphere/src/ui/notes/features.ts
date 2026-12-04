// The features the physics notes are filed under (plan T18): a heading and one line for each
// feature name of the note contract (src/contracts/notes.ts), in the order the notes panel and
// the "About the physics" page show them.
//
// The one thing to know before changing anything: the "About the physics" page flags a feature
// of the first version that has no note as undocumented, in front of the visitor, on purpose:
// the gap is meant to be seen and closed by the plan that owns the physics. A build-out
// feature is flagged only once it is in the build, which the page learns from
// `AppServices.has` with the ids in `presentWhen` (the feature's own id always counts). A plan
// that ships such a feature under another id should add the id here, or simply ship its note.

export interface FeatureDef {
  /** The `feature` of a `PhysicsNote`. */
  readonly id: string;
  readonly title: string;
  /** One line: what the feature is, in a visitor's words. */
  readonly summary: string;
  /** True for what the first version (plans T00 to T18) contains. */
  readonly firstVersion: boolean;
  /** Ids of worker systems or panels whose presence means the feature is in the build. */
  readonly presentWhen: readonly string[];
}

export const FEATURES: readonly FeatureDef[] = [
  { id: 'general', title: 'The basics', summary: 'What a black hole is here, how to read the picture, the units, and what is left out.', firstVersion: true, presentWhen: [] },
  { id: 'picture', title: 'The picture', summary: 'How light is followed around the holes to draw each frame.', firstVersion: true, presentWhen: [] },
  { id: 'sky', title: 'The sky', summary: 'The real stars behind the scene.', firstVersion: true, presentWhen: [] },
  { id: 'disk', title: 'The disk', summary: 'The glowing gas around a hole, and its colours.', firstVersion: true, presentWhen: [] },
  { id: 'overlays', title: 'Overlays', summary: 'The circles and marks drawn over the picture.', firstVersion: true, presentWhen: [] },
  { id: 'motion', title: 'Motion', summary: 'How bodies move under gravity.', firstVersion: true, presentWhen: [] },
  { id: 'data', title: 'The catalog', summary: 'Where the values of real objects come from.', firstVersion: true, presentWhen: [] },
  { id: 'merger', title: 'Mergers', summary: 'What happens when two holes become one.', firstVersion: false, presentWhen: ['merger'] },
  { id: 'waves', title: 'Gravitational waves', summary: 'The ripples a moving pair sends out.', firstVersion: false, presentWhen: ['gw', 'waves'] },
  { id: 'sound', title: 'Sound', summary: 'The waves made audible.', firstVersion: false, presentWhen: ['audio'] },
  { id: 'fluid', title: 'Stars torn apart', summary: 'A star pulled into a stream of gas by a hole’s tide.', firstVersion: false, presentWhen: ['tde', 'sph'] },
  { id: 'ship', title: 'The ship', summary: 'A probe you fly on a true path through curved space.', firstVersion: false, presentWhen: ['probe'] },
];

/** The feature with this id, or a stand-in that shows the id itself, so a note filed under a new name is still shown. */
export function featureOf(id: string): FeatureDef {
  const known = FEATURES.find((f) => f.id === id);
  if (known) return known;
  const words = id.replace(/[-_]+/g, ' ').trim();
  return { id, title: words ? words[0]!.toUpperCase() + words.slice(1) : 'Other', summary: '', firstVersion: false, presentWhen: [] };
}
