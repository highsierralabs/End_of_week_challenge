// The song grid's dialogs (review findings A6 and A14, 2026-12-03). The first test is the
// reviewer's demonstration from shots/review-ui-a/flows.test.ts, moved here with its imports
// adapted: it calls the real "Edit notes" handler of the clip chooser without mounting it.
import type * as Hooks from 'preact/hooks';
import { expect, test, vi } from 'vitest';
import { isValidElement, toChildArray, type ComponentChildren, type VNode } from 'preact';
import { type Note } from '../../../src/contracts';
import { addClip, addTrack, createStorage, createStore, emptySong, findTrack, setClipNotes, setTrackKind } from '../../../src/state';
import { ClipChooser, TrackDialog } from '../../../src/ui/song/dialogs';
import { kindChangeNotes, kindChangeWarning } from '../../../src/ui/song/edits';

const hooks = vi.hoisted(() => ({ states: [] as unknown[] }));
vi.mock('preact/hooks', async importActual => ({
  ...await importActual<typeof Hooks>(),
  // A queued value stands for a state the visitor has already chosen; otherwise the initial one.
  useState: (value: unknown) => [hooks.states.length ? hooks.states.shift() : value, () => {}],
  useRef: (current: unknown) => ({ current }),
  useEffect: () => {},
}));
vi.mock('../../../src/audio', () => ({ fileNameFor: vi.fn(), saveBlob: vi.fn() }));

// The tree holds elements of many components; their props are read untyped, as the review did.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type El = VNode<any>;

function nodes(children: ComponentChildren): El[] {
  return toChildArray(children).flatMap(child =>
    isValidElement(child) ? [child as El, ...nodes((child as El).props.children)] : []);
}

test('Edit notes opens the clip named by the cell', () => {
  const initial = emptySong();
  const t = initial.tracks[0]!;
  const section = initial.sections[0]!;
  const song = addClip(initial, t.id);
  const store = createStore({ storage: createStorage(), initial: song });
  try {
    store.select({ clipId: song.tracks[0]!.clips[1]!.id });
    // ClipChooser itself has no hooks. Invoke its real footer action without mounting the sheet.
    const sheet = ClipChooser({ app: { store } as Parameters<typeof ClipChooser>[0]['app'],
      trackId: t.id, sectionId: section.id, onClose() {}, onEditNotes() {} });
    const edit = sheet!.props.actions.props.children.find((v: { props: { children: string } }) => v.props.children === 'Edit notes');
    edit.props.onClick();
    expect(store.selection.peek().clipId === section.clips[t.id]).toBe(true);
  } finally { store.dispose(); }
});

/** A melodic track (the second track of an empty song is the bass) with chord notes above the drum lanes. */
function chordSong() {
  const base = emptySong();
  const melodic = base.tracks.find(t => t.kind !== 'drums')!;
  const clip = melodic.clips[0]!;
  const chord: Note[] = [60, 64, 67].map(p => ({ t: 0, d: 24, p, v: 100 }));
  return { song: setClipNotes(base, melodic.id, clip.id, chord), trackId: melodic.id };
}

test('changing a melodic track to the drum machine counts the notes it collapses', () => {
  const { song, trackId } = chordSong();
  const n = kindChangeNotes(song, trackId, 'drums');
  expect(n).toEqual({ change: 'toDrums', clamped: 3, merged: 2 });
  // The count is what the store's own operation does.
  const after = findTrack(setTrackKind(song, trackId, 'drums'), trackId)!;
  expect(after.clips[0]!.notes.length).toBe(1);
  expect(kindChangeWarning(n)).toBe(
    'Its notes become drum hits: 3 notes above the twelve drum lanes all land on the last lane, and 2 notes are lost where hits land on the same step.',
  );
});

test('a change that touches no note warns of nothing; drums to a synth say the hits become low notes', () => {
  const { song, trackId } = chordSong();
  expect(kindChangeWarning(kindChangeNotes(song, trackId, 'fm'))).toBe('');
  expect(kindChangeNotes(song, trackId, findTrack(song, trackId)!.kind).change).toBeNull();
  const drums = song.tracks.find(t => t.kind === 'drums')!;
  expect(kindChangeNotes(song, drums.id, 'sub').change).toBeNull(); // no hits yet
  const hit = setClipNotes(song, drums.id, drums.clips[0]!.id, [{ t: 0, d: 6, p: 0, v: 110 }]);
  expect(kindChangeWarning(kindChangeNotes(hit, drums.id, 'sub'))).toBe('Its drum hits become very low notes.');
  const empty = addTrack(emptySong(), 'lead', 'sub');
  const lead = empty.tracks[empty.tracks.length - 1]!;
  expect(kindChangeNotes(empty, lead.id, 'drums').change).toBeNull();
});

test('the track dialog warns before Apply when the drum machine would collapse chords', () => {
  const { song, trackId } = chordSong();
  const store = createStore({ storage: createStorage(), initial: song });
  try {
    const role = findTrack(song, trackId)!.role;
    // The visitor has chosen the drum machine: role, kind, kindChosen.
    hooks.states.push(role, 'drums', true);
    const sheet = TrackDialog({ app: { store } as Parameters<typeof TrackDialog>[0]['app'], trackId, onClose() {} });
    const all = nodes(sheet.props.children);
    const warn = all.find(n => n.props.class === 'sg-trackform__warn');
    expect(warn).toBeDefined();
    expect(toChildArray(warn!.props.children).join('')).toContain('3 notes above the twelve drum lanes');
    const apply = nodes(sheet.props.actions.props.children).find(n => n.props.children === 'Apply')!;
    expect(apply.props.tone).toBe('warn');
  } finally { store.dispose(); hooks.states.length = 0; }
});
