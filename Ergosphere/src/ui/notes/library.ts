// The physics notes as the panel shows them (plan T18): grouped by feature, searched, and
// assembled into the "About the physics" page, which is the table of architecture.md section
// 5.10 as a visitor sees it. Pure: the notes are an argument, so the tests use their own.
//
// The one thing to know before changing anything: a feature with no note is never dropped from
// the "About the physics" page. It is listed and marked, so the gap shows. Notes are written by
// the plan that owns the physics; this file only arranges them.
import { type PhysicsNote } from '../../contracts/notes';
import { type FeatureDef, FEATURES, featureOf } from './features';
import { plainText } from './markup';

export interface NoteGroup {
  readonly feature: FeatureDef;
  readonly notes: readonly PhysicsNote[];
}

const byOrder = (a: PhysicsNote, b: PhysicsNote): number => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** The notes under their features, features in the table's order, then any the table does not know. */
export function groupNotes(notes: readonly PhysicsNote[]): NoteGroup[] {
  const ids = [...FEATURES.map((f) => f.id), ...notes.map((n) => n.feature)].filter((id, i, all) => all.indexOf(id) === i);
  return ids
    .map((id) => ({ feature: featureOf(id), notes: notes.filter((n) => n.feature === id).sort(byOrder) }))
    .filter((g) => g.notes.length > 0);
}

/** Everything of a note a search looks through: its title, body, approximations and whom it cites. */
function haystack(note: PhysicsNote): string {
  return [note.title, plainText(note.body), ...note.approximations, ...note.sources.map((s) => `${s.cite} ${s.where}`)].join(' ').toLowerCase();
}

/** The notes that contain every word of the search, in any order and any case. A blank search returns them all. */
export function searchNotes(notes: readonly PhysicsNote[], query: string): PhysicsNote[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [...notes];
  return notes.filter((n) => {
    const hay = haystack(n);
    return words.every((w) => hay.includes(w));
  });
}

export const ABOUT_STATES = ['documented', 'undocumented', 'not-built'] as const;
export type AboutState = (typeof ABOUT_STATES)[number];

export interface AboutApproximation {
  readonly text: string;
  /** The note that states it. */
  readonly noteId: string;
  readonly noteTitle: string;
}

export interface AboutRow {
  readonly feature: FeatureDef;
  /**
   * documented: it has at least one note. undocumented: it is in the build and has none.
   * not-built: a build-out feature that is not in this build.
   */
  readonly state: AboutState;
  readonly notes: readonly { readonly id: string; readonly title: string }[];
  /** Every approximation its notes state, in the notes' order. */
  readonly approximations: readonly AboutApproximation[];
}

/**
 * One row for every feature of the table, and one for any other feature a note names. `has`
 * is `AppServices.has`: it says which build-out features are present.
 */
export function aboutPhysics(notes: readonly PhysicsNote[], has: (featureId: string) => boolean): AboutRow[] {
  const extra = notes.map((n) => n.feature).filter((id, i, all) => all.indexOf(id) === i && !FEATURES.some((f) => f.id === id));
  return [...FEATURES, ...extra.map(featureOf)].map((feature) => {
    const own = notes.filter((n) => n.feature === feature.id).sort(byOrder);
    const present = feature.firstVersion || has(feature.id) || feature.presentWhen.some((id) => has(id));
    return {
      feature,
      state: own.length > 0 ? 'documented' : present ? 'undocumented' : 'not-built',
      notes: own.map((n) => ({ id: n.id, title: n.title })),
      approximations: own.flatMap((n) => n.approximations.map((text) => ({ text, noteId: n.id, noteTitle: n.title }))),
    };
  });
}

/** The features that are in the build and have no note: what the orchestrator should see. */
export function undocumented(rows: readonly AboutRow[]): AboutRow[] {
  return rows.filter((r) => r.state === 'undocumented');
}
