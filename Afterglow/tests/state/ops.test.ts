/** Exercises the edits through their public entry points. Every transition starts with a deeply frozen song. */
import { expect, it } from 'vitest';
import { type Note, type Song, inScale, TRACK_ROLES, CLIP_BARS, MAX_SECTIONS, MAX_TRACKS } from '../../src/contracts';
import { Rng } from '../../src/dsp/core/rng';
import { emptySong } from '../../src/state/factory';
import * as op from '../../src/state/ops';
import { assertSong, freeze } from './invariants';

const note: Note = { t: 0, d: 8, p: 60, v: 96 };
type Edit = (song: Song) => Song;
function session() {
  let current = emptySong();
  const [drum, bass] = current.tracks;
  function apply(edit: Edit) {
    const old = freeze(current);
    const before = structuredClone(old);
    current = edit(old);
    expect(old).toStrictEqual(before);
    assertSong(current);
    return current;
  }
  return {
    get song() { return current; }, drum: drum!.id, dc: drum!.clips[0]!.id,
    bass: bass!.id, bc: bass!.clips[0]!.id, sid: current.sections[0]!.id,
    apply, unchanged(fn: Edit) { const before = current; expect(apply(fn)).toBe(before); },
  };
}

it('edits global settings and preserves identity for equivalent values', () => {
  const s = session();
  function check(fn: Edit, expected: Partial<Song>) {
    expect(s.apply(fn)).toMatchObject(expected);
    s.unchanged(fn);
  }
  check(x => op.setTitle(x, '  New title  '), { title: 'New title' });
  check(x => op.setBpm(x, 201), { bpm: 200 });
  check(x => op.setSwing(x, 0.3), { swing: 0.3 });
  check(x => op.setKey(x, 2, 'dorian'), { key: { root: 2, scale: 'dorian' } });
  s.unchanged(x => op.setKey(x, { root: 2, scale: 'dorian' }));
  check(x => op.setKeyLock(x, false), { keyLock: false });
  check(x => op.setFx(x, 'reverb.size', 0.45), { fx: { 'reverb.size': 0.45 } });
  check(x => op.setViz(x, 'scope', 2), { viz: { scene: 'scope', palette: 2 } });
  s.unchanged(x => op.setViz(x, { palette: 2 }));
  s.unchanged(x => op.setFx(x, '__proto__', 1));
  s.unchanged(x => op.setFx(x, 'x', Infinity));
});

it('adds, configures, reorders and removes tracks while preserving other strips', () => {
  const s = session();
  const untouched = s.song.tracks[0];
  const id = s.bass;
  const track = () => op.findTrack(s.song, id)!;
  function check(fn: Edit, expected: object) {
    s.apply(fn);
    expect(track()).toMatchObject(expected);
    s.unchanged(fn);
  }
  check(x => op.renameTrack(x, id, ' Low '), { name: 'Low' });
  check(x => op.setTrackRole(x, id, 'pad'), { role: 'pad' });
  check(x => op.setTrackParam(x, id, 'osc.width', 0.4), { params: { 'osc.width': 0.4 } });
  check(x => op.setTrackParams(x, id, { cutoff: 40 }, ' Shade '), { preset: 'Shade', params: { cutoff: 40 } });
  expect(track().params).toEqual({ cutoff: 40 });
  check(x => op.setMix(x, id, { gain: -22, pan: 4, solo: true }), { mix: { gain: -22, pan: 1, solo: true } });
  check(x => op.setArp(x, id, { on: true, mode: 'down', octaves: 3 }), { arp: { on: true, mode: 'down', octaves: 3 } });
  s.apply(x => op.addNote(x, id, s.bc, note));
  check(x => op.setTrackKind(x, id, 'drums'), { kind: 'drums', preset: '', params: {} });
  expect(track().clips[0]!.notes[0]!.p).toBe(11);
  expect(s.song.tracks[0]).toBe(untouched);
  s.apply(x => op.moveTrack(x, id, 0));
  expect(s.song.tracks[0]!.id).toBe(id);
  s.unchanged(x => op.moveTrack(x, id, -9));
  while (s.song.tracks.length < MAX_TRACKS) s.apply(x => op.addTrack(x, 'keys'));
  expect(s.song.tracks.at(-1)!.kind).toBe('fm');
  s.unchanged(x => op.addTrack(x, 'keys'));
  s.apply(x => op.removeTrack(x, id));
  expect(track()).toBeUndefined();
  expect(s.song.sections[0]!.clips).not.toHaveProperty(id);
  s.unchanged(x => op.removeTrack(x, id));
  while (s.song.tracks.length > 1) s.apply(x => op.removeTrack(x, x.tracks[0]!.id));
  s.unchanged(x => op.removeTrack(x, x.tracks[0]!.id));
});

it('edits notes by index and repeats or cuts patterns at bar boundaries', () => {
  const s = session();
  const { bass: t, bc: c } = s;
  const notes = () => op.findClip(s.song, t, c)!.notes;
  s.apply(x => op.renameClip(x, t, c, 'Pulse'));
  expect(op.findClip(s.song, t, c)!.name).toBe('Pulse');
  s.unchanged(x => op.renameClip(x, t, c, 'Pulse'));
  const end = { t: 90, p: 64, d: 20, v: 50 };
  s.apply(x => op.setClipNotes(x, t, c, [end, note, note]));
  expect(notes()).toEqual([note, { ...end, d: 6 }]);
  s.unchanged(x => op.setClipNotes(x, t, c, [note, end]));
  s.apply(x => op.setClipBars(x, t, c, 2));
  expect(notes().map(n => n.t)).toEqual([0, 90, 96, 186]);
  s.unchanged(x => op.setClipBars(x, t, c, 2));
  s.apply(x => op.resizeNotes(x, t, c, [1], 10));
  expect(notes()[1]!.d).toBe(16);
  s.apply(x => op.setClipBars(x, t, c, 1));
  expect(notes()[1]!.d).toBe(6);
  s.unchanged(x => op.resizeNotes(x, t, c, [1], 4));
  s.apply(x => op.setNoteVelocity(x, t, c, [0], 120));
  expect(notes()[0]!.v).toBe(120);
  s.unchanged(x => op.setNoteVelocity(x, t, c, [0], 120));
  s.unchanged(x => op.setNoteVelocity(x, t, c, 0, 120));
  s.unchanged(x => op.moveNotes(x, t, c, [0, 1], 500, 0));
  s.apply(x => op.transposeClip(x, t, c, 12));
  expect(notes().map(n => n.p)).toEqual([72, 76]);
  s.unchanged(x => op.transposeClip(x, t, c, 0));
  s.apply(x => op.removeNotes(x, t, c, new Set([1])));
  expect(notes()).toHaveLength(1);
  s.unchanged(x => op.removeNotes(x, t, c, [50]));
  s.apply(x => op.clearClip(x, t, c));
  expect(notes()).toEqual([]);
  s.unchanged(x => op.clearClip(x, t, c));
});

it('snaps melodic edits including MIDI edges, and treats each drum lane literally', () => {
  const s = session();
  const { bass: t, bc: c, drum, dc } = s;
  const first = () => op.findClip(s.song, t, c)!.notes[0]!;
  s.apply(x => op.addNote(x, t, c, { ...note, p: 61 }));
  expect(first().p).toBe(60);
  s.unchanged(x => op.addNote(x, t, c, { ...note, p: 61 }));
  s.apply(x => op.moveNotes(x, t, c, [0], 3, 3));
  expect(first()).toMatchObject({ p: 62, t: 3 });
  s.unchanged(x => op.moveNotes(x, t, c, [0], 0, 0));
  s.apply(x => op.setKey(x, 3, 'majorPentatonic'));
  for (const delta of [-200, 200]) {
    s.apply(x => op.moveNotes(x, t, c, [0], 0, delta));
    expect(inScale(first().p, 3, 'majorPentatonic')).toBe(true);
  }
  s.apply(x => op.setKeyLock(x, false));
  s.apply(x => op.addNote(x, t, c, { ...note, t: 9, p: 61 }));
  expect(op.findClip(s.song, t, c)!.notes[1]!.p).toBe(61);
  s.apply(x => op.setKeyLock(x, true));
  s.apply(x => op.addNote(x, drum, dc, { ...note, p: 1 }));
  s.apply(x => op.moveNotes(x, drum, dc, [0], 0, 1));
  expect(op.findClip(s.song, drum, dc)!.notes[0]!.p).toBe(2);
  s.apply(x => op.toggleStep(x, drum, dc, 3, 4, 115));
  expect(op.findClip(s.song, drum, dc)!.notes).toContainEqual({ t: 24, d: 6, p: 3, v: 115 });
  s.apply(x => op.toggleStep(x, drum, dc, 3, 4));
  expect(op.findClip(s.song, drum, dc)!.notes).toHaveLength(1);
  s.unchanged(x => op.toggleStep(x, drum, dc, 12, 0));
});

it('manages clip and section assignments, copies and progression lengths', () => {
  const s = session();
  const { bass: t, bc: c, sid } = s;
  s.apply(x => op.addNote(x, t, c, note));
  s.apply(x => op.addClip(x, t, 2));
  expect(op.findTrack(s.song, t)!.clips.at(-1)!.bars).toBe(2);
  s.unchanged(x => op.addClip(x, 'missing'));
  s.apply(x => op.duplicateClip(x, t, c));
  const copy = op.findTrack(s.song, t)!.clips[1]!;
  expect(copy.id).not.toBe(c);
  expect(copy.notes).toEqual([note]);
  s.unchanged(x => op.duplicateClip(x, t, 'missing'));
  s.apply(x => op.assignClip(x, sid, t, copy.id));
  expect(op.clipFor(s.song, sid, t)).toBe(copy);
  s.unchanged(x => op.assignClip(x, sid, t, copy.id));
  s.unchanged(x => op.assignClip(x, sid, t, s.dc));
  const progression = [{ at: 8, len: 16, root: 7, quality: 'sus4' } as const, { at: 32, len: 8, root: 2, quality: 'min' } as const];
  s.apply(x => op.setChords(x, sid, progression));
  expect(op.findSection(s.song, sid)!.chords).toEqual(progression);
  s.unchanged(x => op.setChords(x, sid, progression));
  s.apply(x => op.setSectionBars(x, sid, 1));
  expect(op.findSection(s.song, sid)!.chords).toEqual([{ ...progression[0], len: 8 }]);
  s.unchanged(x => op.setSectionBars(x, sid, 1));
  s.apply(x => op.renameSection(x, sid, 'Break'));
  expect(op.findSection(s.song, sid)!.name).toBe('Break');
  s.unchanged(x => op.renameSection(x, sid, 'Break'));
  s.apply(x => op.duplicateSection(x, sid));
  expect(s.song.sections[1]!.clips[t]).toBe(copy.id);
  s.apply(x => op.removeClip(x, t, copy.id));
  expect(s.song.sections.every(p => p.clips[t] === undefined)).toBe(true);
  s.unchanged(x => op.removeClip(x, t, copy.id));
  s.unchanged(x => op.removeClip(x, s.drum, s.dc));
  s.apply(x => op.assignClip(x, sid, t, c));
  s.apply(x => op.assignClip(x, sid, t, null));
  expect(op.clipFor(s.song, sid, t)).toBeUndefined();
  s.apply(x => op.addSection(x, -1));
  expect(s.song.sections[1]!.id).toBe(sid);
  s.apply(x => op.moveSection(x, sid, 0));
  expect(s.song.sections[0]!.id).toBe(sid);
  s.unchanged(x => op.moveSection(x, sid, 0));
  while (s.song.sections.length < MAX_SECTIONS) s.apply(x => op.addSection(x));
  s.unchanged(x => op.addSection(x));
  s.unchanged(x => op.duplicateSection(x, sid));
  while (s.song.sections.length > 1) s.apply(x => op.removeSection(x, x.sections.at(-1)!.id));
  expect(s.song.sections).toHaveLength(1);
  s.unchanged(x => op.removeSection(x, sid));
});

it('preserves the contract after each of 500 seeded edits', () => {
  const random = new Rng(0x80cc);
  const s = session();
  for (let i = 0; i < 500; i++) {
    const track = s.song.tracks[random.int(s.song.tracks.length)]!;
    const clip = track.clips[random.int(track.clips.length)]!;
    const section = s.song.sections[random.int(s.song.sections.length)]!;
    const t = track.id, c = clip.id, p = section.id;
    const index = random.int(clip.notes.length);
    const edits: Edit[] = [
      x => op.addNote(x, t, c, { t: random.int(800), d: random.int(60), p: random.int(128), v: random.int(130) }),
      x => op.moveNotes(x, t, c, [index], random.int(40) - 20, random.int(20) - 10),
      x => op.removeNotes(x, t, c, [index]), x => op.resizeNotes(x, t, c, [index], random.int(50) - 25),
      x => op.toggleStep(x, t, c, random.int(12), random.int(16)),
      x => op.addTrack(x, TRACK_ROLES[random.int(TRACK_ROLES.length)]!), x => op.removeTrack(x, t),
      x => op.setTrackKind(x, t, random.int(2) ? 'fm' : 'drums'), x => op.setClipBars(x, t, c, CLIP_BARS[random.int(4)]!),
      x => op.addSection(x), x => op.removeSection(x, p), x => op.duplicateSection(x, p),
      x => op.assignClip(x, p, t, random.int(2) ? c : null), x => op.setSectionBars(x, p, random.int(20)),
      x => op.duplicateClip(x, t, c), x => op.removeClip(x, t, c),
      x => op.transposeClip(x, t, c, random.int(24) - 12), x => op.setMix(x, t, { pan: random.bipolar() * 3 }),
      x => op.setTrackParam(x, t, 'tone', random.next()), x => op.setKeyLock(x, !x.keyLock),
    ];
    s.apply(edits[random.int(edits.length)]!);
  }
});
