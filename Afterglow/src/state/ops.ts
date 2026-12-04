/** Immutable song edits and selectors. Preserve references along untouched paths and on ineffective edits. */
import {
  BPM_MIN, BPM_MAX, CLIP_BARS, DRUM_LANES, MAX_SECTIONS, MAX_SECTION_BARS, MAX_TRACKS, SWING_MAX,
  STEPS_PER_BAR, TICKS_PER_BAR, TICKS_PER_STEP, inScale, snapToScale, type ArpSettings, type ChordEvent, type Clip,
  type InstrumentKind, type Note, type Section, type Song, type SongKey, type Track, type TrackMix, type TrackRole,
} from '../contracts';
import { defaultKind, newClip, newSection, newTrack } from './factory';
import { claimId, newId } from './ids';
import { arpOf, chordsOf, integer, keyOf, mixOf, notesOf, number, paramMap, safeKey, text } from './normalize';

export function findTrack(song: Song, id: string) { return song.tracks.find(t => t.id === id); }
export function findSection(song: Song, id: string) { return song.sections.find(s => s.id === id); }
export function findClip(song: Song, trackId: string, clipId: string) {
  return findTrack(song, trackId)?.clips.find(c => c.id === clipId);
}
export function clipFor(song: Song, sectionId: string, trackId: string) {
  const id = findSection(song, sectionId)?.clips[trackId];
  return id ? findClip(song, trackId, id) : undefined;
}

function sameFields<T extends object>(a: T, b: T): boolean {
  const keys = Object.keys(a) as (keyof T)[];
  return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && a[key] === b[key]);
}

function patch<T extends object>(obj: T, fields: Partial<T>): T {
  return (Object.keys(fields) as (keyof T)[]).every(k => fields[k] === obj[k]) ? obj : { ...obj, ...fields };
}

function update<T extends { id: string }>(list: T[], id: string, fn: (value: T) => T): T[] {
  const i = list.findIndex(item => item.id === id);
  if (i < 0) return list;
  const value = fn(list[i]!);
  if (value === list[i]) return list;
  const copy = list.slice();
  copy[i] = value;
  return copy;
}

function editTrack(song: Song, id: string, fn: (track: Track) => Track) {
  return patch(song, { tracks: update(song.tracks, id, fn) });
}
function editSection(song: Song, id: string, fn: (section: Section) => Section) {
  return patch(song, { sections: update(song.sections, id, fn) });
}
function editClip(song: Song, trackId: string, id: string, fn: (clip: Clip, track: Track) => Clip) {
  return editTrack(song, trackId, track => patch(track, { clips: update(track.clips, id, c => fn(c, track)) }));
}

function move<T extends { id: string }>(list: T[], id: string, toIndex: number) {
  const from = list.findIndex(item => item.id === id);
  const to = integer(toIndex, 0, list.length - 1, from);
  if (from < 0 || to === from) return list;
  const copy = list.slice();
  copy.splice(from, 1);
  copy.splice(to, 0, list[from]!);
  return copy;
}

function freshIds(song: Song) {
  const ids = new Set([song.id, ...song.sections.map(s => s.id)]);
  for (const t of song.tracks) {
    ids.add(t.id);
    for (const c of t.clips) ids.add(c.id);
  }
  return (candidate: string) => claimId(candidate, ids);
}

export function setTitle(song: Song, title: string) {
  return patch(song, { title: text(title, song.title, 80) });
}
export function setBpm(song: Song, bpm: number) {
  return patch(song, { bpm: number(bpm, BPM_MIN, BPM_MAX, song.bpm) });
}
export function setSwing(song: Song, swing: number) {
  return patch(song, { swing: number(swing, 0, SWING_MAX, song.swing) });
}
export function setKey(song: Song, key: SongKey): Song;
export function setKey(song: Song, root: number, scale: SongKey['scale']): Song;
export function setKey(song: Song, key: SongKey | number, scale?: SongKey['scale']) {
  const next = keyOf(typeof key === 'number' ? { root: key, scale } : key);
  return sameFields(song.key, next) ? song : { ...song, key: next };
}
export function setKeyLock(song: Song, keyLock: boolean) { return patch(song, { keyLock }); }

function setParam(params: Record<string, number>, id: string, value: number) {
  return safeKey(id) && Number.isFinite(value) && params[id] !== value ? { ...params, [id]: value } : params;
}
export function setFx(song: Song, id: string, value: number) {
  return patch(song, { fx: setParam(song.fx, id, value) });
}
export function setViz(song: Song, viz: Partial<Song['viz']>): Song;
export function setViz(song: Song, scene: string, palette?: number): Song;
export function setViz(song: Song, viz: Partial<Song['viz']> | string, palette?: number) {
  const next = typeof viz === 'string' ? { scene: viz, palette } : viz;
  return patch(song, { viz: patch(song.viz, {
    scene: text(next.scene, song.viz.scene), palette: integer(next.palette, 0, Number.MAX_SAFE_INTEGER, song.viz.palette),
  }) });
}

export function addTrack(song: Song, role: TrackRole, kind: InstrumentKind = defaultKind(role)) {
  if (song.tracks.length >= MAX_TRACKS) return song;
  const track = newTrack(role, kind);
  const unique = freshIds(song);
  track.id = unique(track.id);
  track.clips[0]!.id = unique(track.clips[0]!.id);
  return { ...song, tracks: [...song.tracks, track] };
}
function unassign(section: Section, trackId: string): Section {
  if (!Object.hasOwn(section.clips, trackId)) return section;
  const clips = { ...section.clips };
  delete clips[trackId];
  return { ...section, clips };
}
export function removeTrack(song: Song, id: string) {
  if (song.tracks.length <= 1 || !findTrack(song, id)) return song;
  return { ...song, tracks: song.tracks.filter(t => t.id !== id), sections: song.sections.map(s => unassign(s, id)) };
}
export function renameTrack(song: Song, id: string, name: string) {
  return editTrack(song, id, t => patch(t, { name: text(name, t.name) }));
}
export function moveTrack(song: Song, id: string, toIndex: number) {
  return patch(song, { tracks: move(song.tracks, id, toIndex) });
}
export function setTrackRole(song: Song, id: string, role: TrackRole) {
  return editTrack(song, id, t => patch(t, { role }));
}
export function setTrackKind(song: Song, id: string, kind: InstrumentKind) {
  return editTrack(song, id, t => {
    if (t.kind === kind) return t;
    const clips = kind === 'drums' ? t.clips.map(c => withNotes(c, c.notes, kind)) : t.clips;
    return { ...t, kind, params: {}, preset: '', clips };
  });
}
export function setTrackParam(song: Song, id: string, paramId: string, value: number) {
  return editTrack(song, id, t => patch(t, { params: setParam(t.params, paramId, value) }));
}
export function setTrackParams(song: Song, id: string, params: Record<string, number>, presetName: string) {
  return editTrack(song, id, t => {
    const next = paramMap(params);
    return patch(t, { params: sameFields(next, t.params) ? t.params : next, preset: text(presetName, '') });
  });
}
export function setMix(song: Song, id: string, fields: Partial<TrackMix>) {
  return editTrack(song, id, t => {
    const mix = mixOf(fields, t.mix);
    return sameFields(mix, t.mix) ? t : { ...t, mix };
  });
}
export function setArp(song: Song, id: string, fields: Partial<ArpSettings>) {
  return editTrack(song, id, t => {
    const arp = arpOf(fields, t.arp);
    return sameFields(arp, t.arp) ? t : { ...t, arp };
  });
}

export function addClip(song: Song, trackId: string, bars = 1) {
  return editTrack(song, trackId, t => {
    const clip = newClip(bars);
    clip.id = freshIds(song)(clip.id);
    return { ...t, clips: [...t.clips, clip] };
  });
}
export function duplicateClip(song: Song, trackId: string, clipId: string) {
  return editTrack(song, trackId, t => {
    const i = t.clips.findIndex(c => c.id === clipId);
    if (i < 0) return t;
    const clip = t.clips[i]!;
    const copy = { ...clip, id: freshIds(song)(newId()), name: text(clip.name.slice(0, 35).trimEnd() + ' copy', 'Pattern copy') };
    return { ...t, clips: [...t.clips.slice(0, i + 1), copy, ...t.clips.slice(i + 1)] };
  });
}
export function removeClip(song: Song, trackId: string, clipId: string) {
  const track = findTrack(song, trackId);
  if (!track || track.clips.length <= 1 || !track.clips.some(c => c.id === clipId)) return song;
  const next = editTrack(song, trackId, t => ({ ...t, clips: t.clips.filter(c => c.id !== clipId) }));
  return { ...next, sections: song.sections.map(s => s.clips[trackId] === clipId ? unassign(s, trackId) : s) };
}
export function renameClip(song: Song, trackId: string, clipId: string, name: string) {
  return editClip(song, trackId, clipId, c => patch(c, { name: text(name, c.name) }));
}
function withNotes(clip: Clip, input: readonly Note[], kind: InstrumentKind): Clip {
  const notes = notesOf(input, clip.bars, kind);
  return notes.length === clip.notes.length && notes.every((n, i) => sameFields(n, clip.notes[i]!))
    ? clip : { ...clip, notes };
}
export function setClipBars(song: Song, trackId: string, clipId: string, bars: number) {
  return editClip(song, trackId, clipId, (c, track) => {
    if (c.bars === bars || !CLIP_BARS.some(b => b === bars)) return c;
    const notes: Note[] = [];
    for (let offset = 0; offset < bars * TICKS_PER_BAR; offset += c.bars * TICKS_PER_BAR) {
      for (const n of c.notes) {
        if (n.t + offset < bars * TICKS_PER_BAR) notes.push({ ...n, t: n.t + offset });
      }
    }
    return { ...c, bars, notes: notesOf(notes, bars, track.kind) };
  });
}
export function setClipNotes(song: Song, trackId: string, clipId: string, notes: readonly Note[]) {
  return editClip(song, trackId, clipId, (c, t) => withNotes(c, notes, t.kind));
}
function lockedPitch(song: Song, track: Track, pitch: number) {
  if (track.kind === 'drums' || !song.keyLock) return pitch;
  const p = integer(pitch, 0, 127, 60);
  const snapped = snapToScale(p, song.key.root, song.key.scale);
  if (snapped >= 0 && snapped <= 127) return snapped;
  // At the keyboard edge the nearest pitch in the infinite scale can lie outside MIDI.
  let edge = p;
  while (!inScale(edge, song.key.root, song.key.scale)) edge += snapped < 0 ? 1 : -1;
  return edge;
}
export function addNote(song: Song, trackId: string, clipId: string, note: Note) {
  return editClip(song, trackId, clipId, (c, t) => withNotes(c, [...c.notes, { ...note, p: lockedPitch(song, t, note.p) }], t.kind));
}
type Indices = readonly number[] | ReadonlySet<number>;
function editNotes(song: Song, trackId: string, clipId: string, indices: Indices, fn: (n: Note, t: Track) => Note | null) {
  return editClip(song, trackId, clipId, (c, t) => {
    const selected = new Set(indices);
    if (!selected.size) return c;
    const notes: Note[] = [];
    c.notes.forEach((n, i) => {
      const next = selected.has(i) ? fn(n, t) : n;
      if (next) notes.push(next);
    });
    return withNotes(c, notes, t.kind);
  });
}
export function removeNotes(song: Song, trackId: string, clipId: string, indices: Indices) {
  return editNotes(song, trackId, clipId, indices, () => null);
}
export function moveNotes(song: Song, trackId: string, clipId: string, indices: Indices, dTicks: number, dPitch: number) {
  if ((!dTicks && !dPitch) || !Number.isFinite(dTicks) || !Number.isFinite(dPitch)) return song;
  return editClip(song, trackId, clipId, (clip, track) => {
    const selected = new Set(indices);
    let offset = Math.round(dTicks);
    const end = clip.bars * TICKS_PER_BAR;
    // Clamp the whole gesture together to retain note lengths and the spacing of a chord or phrase.
    clip.notes.forEach((n, i) => {
      if (selected.has(i)) offset = Math.max(-n.t, Math.min(offset, end - n.t - n.d));
    });
    const notes = clip.notes.map((n, i) => selected.has(i)
      ? { ...n, t: n.t + offset, p: lockedPitch(song, track, n.p + dPitch) } : n);
    return withNotes(clip, notes, track.kind);
  });
}
export function resizeNotes(song: Song, trackId: string, clipId: string, indices: Indices, dTicks: number) {
  if (!Number.isFinite(dTicks)) return song;
  return editNotes(song, trackId, clipId, indices, n => ({ ...n, d: n.d + dTicks }));
}
export function setNoteVelocity(song: Song, trackId: string, clipId: string, indices: Indices | number, velocity: number) {
  if (!Number.isFinite(velocity)) return song;
  return editNotes(song, trackId, clipId, typeof indices === 'number' ? [indices] : indices, n => ({ ...n, v: velocity }));
}
export function toggleStep(song: Song, trackId: string, clipId: string, lane: number, step: number, velocity = 100) {
  return editClip(song, trackId, clipId, (c, track) => {
    const t = step * TICKS_PER_STEP;
    if (track.kind !== 'drums' || !Number.isInteger(lane) || lane < 0 || lane >= DRUM_LANES.length ||
      !Number.isInteger(step) || step < 0 || t >= c.bars * TICKS_PER_BAR) return c;
    const notes = c.notes.filter(n => n.p !== lane || n.t !== t);
    if (notes.length === c.notes.length) notes.push({ t, p: lane, d: TICKS_PER_STEP, v: velocity });
    return withNotes(c, notes, track.kind);
  });
}
export function transposeClip(song: Song, trackId: string, clipId: string, semitones: number) {
  if (!Number.isFinite(semitones)) return song;
  return editClip(song, trackId, clipId, (c, t) => withNotes(c, c.notes.map(n => ({ ...n, p: n.p + semitones })), t.kind));
}
export function clearClip(song: Song, trackId: string, clipId: string) {
  return setClipNotes(song, trackId, clipId, []);
}

export function addSection(song: Song, afterIndex = song.sections.length - 1) {
  if (song.sections.length >= MAX_SECTIONS) return song;
  const at = integer(afterIndex, -1, song.sections.length - 1, song.sections.length - 1) + 1;
  const section = newSection('Section ' + (song.sections.length + 1));
  section.id = freshIds(song)(section.id);
  return { ...song, sections: [...song.sections.slice(0, at), section, ...song.sections.slice(at)] };
}
export function duplicateSection(song: Song, id: string) {
  const i = song.sections.findIndex(s => s.id === id);
  if (i < 0 || song.sections.length >= MAX_SECTIONS) return song;
  const section = song.sections[i]!;
  const copy = { ...section, id: freshIds(song)(newId()), name: section.name.slice(0, 35).trimEnd() + ' copy' };
  return { ...song, sections: [...song.sections.slice(0, i + 1), copy, ...song.sections.slice(i + 1)] };
}
export function removeSection(song: Song, id: string) {
  if (song.sections.length <= 1 || !findSection(song, id)) return song;
  return { ...song, sections: song.sections.filter(s => s.id !== id) };
}
export function moveSection(song: Song, id: string, toIndex: number) {
  return patch(song, { sections: move(song.sections, id, toIndex) });
}
export function renameSection(song: Song, id: string, name: string) {
  return editSection(song, id, s => patch(s, { name: text(name, s.name) }));
}
export function setSectionBars(song: Song, id: string, bars: number) {
  return editSection(song, id, s => {
    const next = integer(bars, 1, MAX_SECTION_BARS, s.bars);
    if (next === s.bars) return s;
    return { ...s, bars: next, chords: chordsOf(s.chords.filter(c => c.at < next * STEPS_PER_BAR), next) };
  });
}
export function assignClip(song: Song, sectionId: string, trackId: string, clipId: string | null) {
  return editSection(song, sectionId, s => {
    if (clipId === null) return unassign(s, trackId);
    if (s.clips[trackId] === clipId || !findClip(song, trackId, clipId)) return s;
    return { ...s, clips: { ...s.clips, [trackId]: clipId } };
  });
}
export function setChords(song: Song, sectionId: string, chords: readonly ChordEvent[]) {
  return editSection(song, sectionId, s => {
    const next = chordsOf(chords, s.bars);
    return s.chords.length === next.length && next.every((c, i) => sameFields(c, s.chords[i]!)) ? s : { ...s, chords: next };
  });
}
