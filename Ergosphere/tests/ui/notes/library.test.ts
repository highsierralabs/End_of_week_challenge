// Tests of the notes panel's arrangement (plan T18, Checks): search finds a note by a word in
// its body; the "About the physics" page lists every feature and flags those without a note.
import { describe, expect, it } from 'vitest';
import { type PhysicsNote } from '../../../src/contracts/notes';
import { notes as dataNotes } from '../../../src/data/notes';
import { FEATURES, featureOf } from '../../../src/ui/notes/features';
import { aboutPhysics, groupNotes, searchNotes, undocumented } from '../../../src/ui/notes/library';
import { notes as generalNotes } from '../../../src/ui/notes/notes';

function note(id: string, feature: string, extra: Partial<PhysicsNote> = {}): PhysicsNote {
  return { id, feature, title: `Title of ${id}`, order: 0, body: 'Some text.', approximations: [], sources: [], ...extra };
}

const none = (): boolean => false;

describe('searching the notes', () => {
  const list = [
    note('a', 'picture', { body: 'Rays are followed *backwards* from the camera.\n\n- through the lens\n- to the sky' }),
    note('b', 'disk', { title: 'Why one side is brighter', body: 'Gas moves toward you.', approximations: ['The disk is thin.'] }),
    note('c', 'motion', { body: 'Bodies are stepped by an integrator.', sources: [{ cite: 'Rein and Spiegel 2015', where: 'MNRAS 446, 1424' }] }),
  ];

  it('finds a note by a word in its body, in any case', () => {
    expect(searchNotes(list, 'camera').map((n) => n.id)).toEqual(['a']);
    expect(searchNotes(list, 'INTEGRATOR').map((n) => n.id)).toEqual(['c']);
    // A word inside emphasis and a word inside a list are found too.
    expect(searchNotes(list, 'backwards').map((n) => n.id)).toEqual(['a']);
    expect(searchNotes(list, 'lens').map((n) => n.id)).toEqual(['a']);
  });

  it('also looks in the title, the approximations and the sources', () => {
    expect(searchNotes(list, 'brighter').map((n) => n.id)).toEqual(['b']);
    expect(searchNotes(list, 'thin').map((n) => n.id)).toEqual(['b']);
    expect(searchNotes(list, 'spiegel').map((n) => n.id)).toEqual(['c']);
  });

  it('needs every word, and returns everything for a blank search', () => {
    expect(searchNotes(list, 'gas toward').map((n) => n.id)).toEqual(['b']);
    expect(searchNotes(list, 'gas camera')).toEqual([]);
    expect(searchNotes(list, '  ')).toHaveLength(3);
  });

  it('finds the real notes by words in their bodies', () => {
    const all = [...dataNotes, ...generalNotes];
    expect(searchNotes(all, 'parallax').map((n) => n.id)).toContain('data-companion');
    expect(searchNotes(all, 'neutron stars').map((n) => n.id)).toEqual(['general-not-modelled']);
    expect(searchNotes(all, 'time warp').map((n) => n.id)).toContain('general-time-warp');
  });
});

describe('grouping the notes', () => {
  it('files notes under their features in the table’s order, each in its own order', () => {
    const groups = groupNotes([note('z', 'data', { order: 2 }), note('y', 'data', { order: 1 }), note('x', 'general'), note('w', 'brand-new')]);
    expect(groups.map((g) => [g.feature.title, g.notes.map((n) => n.id)])).toEqual([
      ['The basics', ['x']],
      ['The catalog', ['y', 'z']],
      ['Brand new', ['w']],
    ]);
  });
});

describe('about the physics', () => {
  it('lists every feature of the table, with or without notes', () => {
    const rows = aboutPhysics([], none);
    expect(rows.map((r) => r.feature.id)).toEqual(FEATURES.map((f) => f.id));
    // The note contract's own list of features (src/contracts/notes.ts) is covered.
    for (const id of ['picture', 'disk', 'motion', 'merger', 'fluid', 'ship', 'waves', 'sound', 'data', 'sky', 'overlays', 'general']) {
      expect(rows.some((r) => r.feature.id === id), id).toBe(true);
    }
  });

  it('flags a first-version feature that has no note', () => {
    const rows = aboutPhysics([note('a', 'picture', { approximations: ['Single rays.', 'Float32.'] })], none);
    const state = (id: string) => rows.find((r) => r.feature.id === id)!.state;
    expect(state('picture')).toBe('documented');
    for (const f of FEATURES.filter((x) => x.firstVersion && x.id !== 'picture')) expect(state(f.id), f.id).toBe('undocumented');
    expect(undocumented(rows).map((r) => r.feature.id)).toEqual(FEATURES.filter((x) => x.firstVersion && x.id !== 'picture').map((x) => x.id));
    const picture = rows.find((r) => r.feature.id === 'picture')!;
    expect(picture.approximations).toEqual([
      { text: 'Single rays.', noteId: 'a', noteTitle: 'Title of a' },
      { text: 'Float32.', noteId: 'a', noteTitle: 'Title of a' },
    ]);
  });

  it('does not flag a build-out feature until it is in the build', () => {
    const state = (rows: ReturnType<typeof aboutPhysics>, id: string) => rows.find((r) => r.feature.id === id)!.state;
    const absent = aboutPhysics([], none);
    for (const f of FEATURES.filter((x) => !x.firstVersion)) expect(state(absent, f.id), f.id).toBe('not-built');
    // Present by one of its system ids, or by its own id: now the missing note is a gap.
    const present = aboutPhysics([], (id) => id === 'tde' || id === 'waves');
    expect(state(present, 'fluid')).toBe('undocumented');
    expect(state(present, 'waves')).toBe('undocumented');
    expect(state(present, 'merger')).toBe('not-built');
    // With a note it is documented whether or not `has` knows it.
    expect(state(aboutPhysics([note('m', 'merger')], none), 'merger')).toBe('documented');
  });

  it('lists a feature the table does not know, so no note is hidden', () => {
    const rows = aboutPhysics([note('q', 'quantum-foam')], none);
    const last = rows[rows.length - 1]!;
    expect(last.feature).toEqual(featureOf('quantum-foam'));
    expect(last.feature.title).toBe('Quantum foam');
    expect(last.state).toBe('documented');
    expect(rows).toHaveLength(FEATURES.length + 1);
  });

  it('documents the catalog and the basics with the notes this plan and the data ship', () => {
    const rows = aboutPhysics([...dataNotes, ...generalNotes], none);
    const row = (id: string) => rows.find((r) => r.feature.id === id)!;
    expect(row('data').state).toBe('documented');
    expect(row('general').state).toBe('documented');
    expect(row('general').notes.map((n) => n.id)).toEqual(['general-reading-the-picture', 'general-units', 'general-time-warp', 'general-not-modelled']);
    expect(row('data').approximations.length).toBeGreaterThan(10);
  });
});
