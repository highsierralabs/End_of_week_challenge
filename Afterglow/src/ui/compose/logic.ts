// The composer in the studio, without the DOM: what "Write this part" and "Vary this part" do to
// a song, and what they say about it. Everything musical comes from src/composer; this file only
// builds the context the composer needs from the song (its key, the section's chords, a length
// and a seed) and turns the result into one song edit through the state layer's ops.
//
// Before changing it: an action is one `(song) => Song` function, applied in one store.edit, so
// one undo restores everything it did (the notes, the clip's length, the chords it added, the
// arpeggiator). Chords a section already has are never changed: the other tracks' parts were
// written against them. Seeds come from ideaSeed() only, never Math.random, so a visit is
// repeatable from the same state.

import {
  CHORD_SUFFIX, CLIP_BARS, NOTE_NAMES, STEPS_PER_BAR,
  type ChordEvent, type Clip, type Note, type Section, type Song, type Track, type TrackRole,
} from '../../contracts';
import { STYLES, composeArp, composePart, composeProgression, varyPart, type PartContext, type StyleId, type StyleInfo } from '../../composer';
import {
  MAX_CLIP_NOTES, findClip, findSection, findTrack, setArp, setChords, setClipBars, setClipNotes, type Selection,
} from '../../state';

/** The style ids in the composer's own order; ties in defaultStyle() go to the earlier one. */
export const STYLE_IDS = Object.keys(STYLES) as StyleId[];

/** How busy a written part is: the composer's `energy`. */
export const ENERGIES = [
  { value: 0.3, label: 'Calm' },
  { value: 0.6, label: 'Medium' },
  { value: 0.9, label: 'Busy' },
] as const;
export type Energy = (typeof ENERGIES)[number]['value'];
export const DEFAULT_ENERGY: Energy = 0.6;

/** How much Vary changes: the composer's `amount`. */
export const VARY_AMOUNTS = { little: 0.25, lot: 0.6 } as const;
export type VaryAmount = keyof typeof VARY_AMOUNTS;

/**
 * Vary tries this many seeds when one changes nothing. The composer decides per position in a
 * two-bar cell whether to edit, so a clip with few positions (a held chord per bar) and a low
 * amount comes back unchanged for about half of all seeds; 24 tries leave about one in a million.
 */
const VARY_TRIES = 24;

export function isEnergy(x: unknown): x is Energy {
  return ENERGIES.some((e) => e.value === x);
}
export function isStyle(x: unknown): x is StyleId {
  return typeof x === 'string' && Object.hasOwn(STYLES, x);
}

/**
 * The style for a tempo: one whose tempo range holds it (the one whose range is centred nearest
 * when several do), else the one whose range is nearest. The song does not store a style.
 */
export function defaultStyle(bpm: number): StyleId {
  let best: StyleId = STYLE_IDS[0]!;
  let bestScore = Infinity;
  for (const id of STYLE_IDS) {
    const [lo, hi] = STYLES[id].bpm;
    const outside = bpm < lo ? lo - bpm : bpm > hi ? bpm - hi : 0;
    // Distance outside the range dominates; the distance to the centre breaks ties inside.
    const score = outside * 1000 + Math.abs(bpm - (lo + hi) / 2);
    if (score < bestScore) {
      best = id;
      bestScore = score;
    }
  }
  return best;
}

/**
 * The seed for the n-th idea for one clip: a small integer hash (FNV-1a, then a final mix) of the
 * song's seed, the clip's id, the counter and what the seed is for, as an unsigned 32-bit number.
 */
export function ideaSeed(songSeed: number, clipId: string, counter: number, salt: string): number {
  const text = `${songSeed >>> 0}|${clipId}|${counter}|${salt}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** The clip length to write for a section: the whole section when it is a clip length, else the longest that fits. */
export function writeBars(sectionBars: number): number {
  let best: number = CLIP_BARS[0];
  for (const b of CLIP_BARS) if (b <= sectionBars) best = b;
  return best;
}

/**
 * The section's chords over the first `bars` bars, as the composer wants them: in order, the
 * first from step 0, each lasting until the next begins, the last cut at the span's end. A gap
 * in hand-written chords keeps the chord before it sounding; two at one step keep the later.
 * No chords gives none (the composer then writes over the key's tonic). The section is not changed.
 */
export function chordsForSpan(chords: readonly ChordEvent[], bars: number): ChordEvent[] {
  const span = bars * STEPS_PER_BAR;
  const sorted = chords.filter((c) => c.at < span).slice().sort((a, b) => a.at - b.at);
  const starts: ChordEvent[] = [];
  for (const c of sorted) {
    if (starts.length && starts[starts.length - 1]!.at === c.at) starts[starts.length - 1] = c;
    else starts.push(c);
  }
  return starts.map((c, i) => {
    const at = i === 0 ? 0 : c.at;
    const end = starts[i + 1]?.at ?? span;
    return { at, len: end - at, root: c.root, quality: c.quality };
  });
}

/** "Am", "F#7", "Csus2": the contracts' names, sharps only. */
export function chordName(c: Pick<ChordEvent, 'root' | 'quality'>): string {
  return `${NOTE_NAMES[((c.root % 12) + 12) % 12]}${CHORD_SUFFIX[c.quality]}`;
}

/** The names of the chords in order of first appearance, each once. */
export function chordNames(chords: readonly ChordEvent[]): string[] {
  const seen: string[] = [];
  for (const c of chords) {
    const name = chordName(c);
    if (!seen.includes(name)) seen.push(name);
  }
  return seen;
}

/** "A", "A and B", "A, B and C". */
export function listWords(words: readonly string[]): string {
  if (words.length <= 1) return words[0] ?? '';
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/**
 * What the composer writes for a track: drums on a drum machine, whatever the role says; a synth
 * whose role is drums cannot play drum lanes, so it gets a bass line, the part that locks to the
 * kick; otherwise the track's role.
 */
export function composerRole(track: Pick<Track, 'role' | 'kind'>): TrackRole {
  if (track.kind === 'drums') return 'drums';
  if (track.role === 'drums') return 'bass';
  return track.role;
}

const PART_NAMES: Record<TrackRole, string> = {
  drums: 'drum part', bass: 'bass part', chords: 'chord part', arp: 'arpeggio part',
  lead: 'lead part', pad: 'pad part', keys: 'keys part', fx: 'effects part',
};
export function partName(role: TrackRole): string {
  return PART_NAMES[role];
}
const BASS_FEEL: Record<StyleInfo['bass'], string> = {
  octaves: 'A bass that jumps between octaves on the beat.',
  sustain: 'Long, held bass notes under each chord.',
  pedal: 'Short, low bass notes that hammer one pitch.',
  syncopated: 'A loping bass that plays off the beat.',
  eighths: 'A bass line in steady eighth notes.',
};
const CHORD_FEEL: Record<StyleInfo['comp'], string> = {
  pulse: 'Short chords that pulse off the beat.',
  hold: 'Slow, long chords with space between them.',
  stab: 'Short, clipped chord stabs.',
};
const ARP_MODE: Record<string, string> = { up: 'climbs', down: 'falls', upDown: 'climbs and falls' };

/**
 * One sentence on what Write gives this role in this style, for the panel under the style choice.
 * The composer's own blurb describes a whole song (bass and kick for Outrun), which misleads on any
 * other track; this reads the same style fields the composer plays from (src/composer/styles.ts:
 * backbeat, bass, comp, arp, leadDensity), so it stays true when a style's settings change.
 */
export function styleHint(role: TrackRole, styleId: StyleId): string {
  const style = STYLES[styleId];
  switch (role) {
    case 'drums':
      return `Kick, ${style.backbeat === 'snare' ? 'snare' : 'claps'} and hats in the ${style.label.toLowerCase()} style.`;
    case 'bass':
      return BASS_FEEL[style.bass];
    case 'chords':
    case 'keys':
      return CHORD_FEEL[style.comp];
    case 'pad':
      return 'Wide chords, each held until the next.';
    case 'arp': {
      const speed = style.arp.rate <= 6 ? 'A quick' : 'An easy';
      const span = style.arp.octaves > 1 ? `over ${style.arp.octaves} octaves` : 'within an octave';
      return `${speed} arpeggio that ${ARP_MODE[style.arp.mode] ?? 'moves'} ${span}.`;
    }
    case 'lead':
      return style.leadDensity >= 0.6 ? 'A busy melody full of notes.'
        : style.leadDensity < 0.3 ? 'A sparse melody with room between phrases.'
          : 'A melody with short phrases and rests.';
    case 'fx':
      return 'A single note at the end of every second bar.';
  }
}

function withArticle(words: string): string {
  return (/^[aeiou]/i.test(words) ? 'an ' : 'a ') + words;
}

/** The track, clip and section an action works on. */
export interface Target {
  track: Track;
  clip: Clip;
  /** The section written against: the selected one when the clip plays there. */
  section: Section;
  /** Every section the clip plays in. */
  playsIn: Section[];
}

/**
 * The selected clip and the section to write it against: the selected section when the clip
 * plays there, else the first section it plays in, else (a clip no section uses) the selected one.
 */
export function findTarget(song: Song, sel: Selection): Target | null {
  const track = findTrack(song, sel.trackId);
  const clip = track ? findClip(song, track.id, sel.clipId) : undefined;
  if (!track || !clip) return null;
  const playsIn = song.sections.filter((s) => s.clips[track.id] === clip.id);
  const selected = findSection(song, sel.sectionId);
  const section = selected && playsIn.includes(selected) ? selected : playsIn[0] ?? selected ?? song.sections[0];
  if (!section) return null;
  return { track, clip, section, playsIn };
}

/** What Write would do now, for the popover to say before the press. */
export interface WritePreview {
  role: TrackRole;
  sectionName: string;
  /** Names of the chords it will follow; empty when the section has none and some will be added. */
  chords: string[];
  addsChords: boolean;
  bars: number;
  changesLength: boolean;
  otherSections: string[];
  empty: boolean;
}

export function previewWrite(song: Song, sel: Selection): WritePreview | null {
  const target = findTarget(song, sel);
  if (!target) return null;
  const { track, clip, section, playsIn } = target;
  const bars = writeBars(section.bars);
  return {
    role: composerRole(track),
    sectionName: section.name,
    chords: chordNames(chordsForSpan(section.chords, bars)),
    addsChords: section.chords.length === 0,
    bars,
    changesLength: bars !== clip.bars,
    otherSections: otherSectionNames(playsIn, section),
    empty: clip.notes.length === 0,
  };
}

/** The result of an action: the song to commit (the same object when nothing changed) and what to say. */
export type Outcome =
  | { ok: true; song: Song; message: string; notes: number }
  | { ok: false; song: Song; message: string; reason: 'missing' | 'empty' | 'refused' };

export interface WriteOptions {
  style: StyleId;
  energy: number;
  /** Which idea for this clip: 0 for the first press of the visit, then 1, 2, ... */
  counter: number;
  /** Earlier ideas for this clip this visit (their ideaKey()): a new idea is looked for among the others. */
  avoid?: readonly string[];
}

/**
 * The names of the other sections a clip plays in. Songs repeat names (two choruses), so one that
 * shares the written section's name is "the other Chorus"; the same name twice is said once.
 */
export function otherSectionNames(playsIn: readonly Section[], section: Section): string[] {
  return unique(playsIn.filter((s) => s !== section).map((s) => (s.name === section.name ? `the other ${s.name}` : s.name)));
}

function sharedSentence(others: readonly string[]): string {
  if (!others.length) return '';
  const where = others.length > 3 ? `${others.length} other sections` : listWords(unique(others));
  return ` It also plays in ${where}, so it changed there too.`;
}
function unique(words: readonly string[]): string[] {
  return words.filter((w, i) => words.indexOf(w) === i);
}

/** Notes equal as values, in order (both sides come sorted from the state layer). */
function sameNotes(a: readonly Note[], b: readonly Note[]): boolean {
  return a.length === b.length && a.every((n, i) => n.t === b[i]!.t && n.d === b[i]!.d && n.p === b[i]!.p && n.v === b[i]!.v);
}

const REFUSED = 'That part could not be written: the clip would hold too many notes. Nothing was changed.';

/**
 * Write tries this many seeds for an idea whose notes differ from the clip's in pitch, time or
 * length, not only in how hard they are played. Against fixed chords a chord, pad or arpeggio part
 * has few voicings to choose from, so several seeds can give the same shape.
 */
const WRITE_TRIES = 12;

/** A Write outcome also says which counter it used, so the next press starts after it. */
export type WriteOutcome = Outcome & { used: number };

/**
 * What makes an idea for the selected clip sound different: its notes' pitches, times and lengths
 * (not how hard they are played), the clip's length and, on an arpeggio track, the arpeggiator's
 * settings, which change the run the held notes make. Empty when nothing is selected.
 */
export function ideaKey(song: Song, sel: Selection): string {
  const target = findTarget(song, sel);
  if (!target) return '';
  const { track, clip } = target;
  const notes = clip.notes.map((n) => `${n.t}.${n.d}.${n.p}`).join(' ');
  const arp = composerRole(track) === 'arp' ? JSON.stringify(track.arp) : '';
  return `${clip.bars}|${notes}|${arp}`;
}

/**
 * Write the selected part: compose by the track's role against the section's chords (writing a
 * progression for the section first when it has none), set the clip to the length the section
 * calls for, replace the notes, and on an arpeggio track apply the composer's arpeggiator
 * settings. All in one returned song. A press is meant to give a new idea, so while a seed writes
 * the shape the clip already holds, the next seeds are tried; when none differs, the first is
 * kept and the message says so.
 */
export function writePart(song: Song, sel: Selection, opts: WriteOptions): WriteOutcome {
  const target = findTarget(song, sel);
  const avoid = opts.avoid ?? [];
  const current = ideaKey(song, sel);
  let first: WriteOutcome | null = null;
  let repeat: WriteOutcome | null = null;
  for (let n = opts.counter; n < opts.counter + WRITE_TRIES; n++) {
    const out = writeOnce(song, sel, { ...opts, counter: n });
    if (!out.ok || out.song.sections !== song.sections) return { ...out, used: n };
    const key = ideaKey(out.song, sel);
    if (key === current) first ??= { ...out, used: n };
    else if (avoid.includes(key)) repeat ??= { ...out, used: n };
    else return { ...out, used: n };
  }
  const role = target ? composerRole(target.track) : 'chords';
  const part = withArticle(partName(role));
  const [chosen, note] = repeat
    ? [repeat, ` It is one of the earlier ideas again: these chords leave ${part} few choices. Another style or how busy gives new ones.`]
    : [first!, ` It sounds much like the last one: these chords leave ${part} little room. Another style or how busy changes it more.`];
  return { ...chosen, message: chosen.message.replace(/ Undo /, `${note} Undo `) };
}

function writeOnce(song: Song, sel: Selection, opts: WriteOptions): Outcome {
  const target = findTarget(song, sel);
  if (!target) return { ok: false, song, reason: 'missing', message: 'Pick a clip first, then write a part for it.' };
  const { track, clip, section, playsIn } = target;
  const role = composerRole(track);
  const bars = writeBars(section.bars);
  const style = isStyle(opts.style) ? opts.style : defaultStyle(song.bpm);
  let next = song;

  let added: ChordEvent[] = [];
  if (section.chords.length === 0) {
    const progression = composeProgression({
      seed: ideaSeed(song.seed, section.id, opts.counter, 'chords'), style, key: song.key, bars: section.bars,
    });
    next = setChords(next, section.id, progression);
    added = findSection(next, section.id)?.chords ?? [];
  }
  const sectionChords = added.length ? added : section.chords;

  const ctx: PartContext = {
    seed: ideaSeed(song.seed, clip.id, opts.counter, 'write'),
    style, key: song.key, bars, energy: opts.energy, chords: chordsForSpan(sectionChords, bars),
  };
  let notes: Note[];
  if (role === 'arp') {
    const arp = composeArp(ctx);
    notes = arp.notes;
    next = setArp(next, track.id, arp.arp);
  } else {
    notes = composePart(role, ctx);
  }
  if (!notes.length || notes.length > MAX_CLIP_NOTES) return { ok: false, song, reason: 'refused', message: REFUSED };

  if (bars !== clip.bars) {
    // Empty the clip first: lengthening a full clip repeats its old notes and could hit the cap.
    next = setClipNotes(next, track.id, clip.id, []);
    next = setClipBars(next, track.id, clip.id, bars);
  }
  next = setClipNotes(next, track.id, clip.id, notes);
  const written = findClip(next, track.id, clip.id);
  if (!written || written.bars !== bars || written.notes.length === 0 || written.notes.length > notes.length) {
    return { ok: false, song, reason: 'refused', message: REFUSED };
  }

  const styleName = STYLES[style].label.toLowerCase();
  // After the first idea for this clip, say "another": the visitor asked for a different one.
  const what = opts.counter > 0 ? `another ${partName(role)}` : withArticle(partName(role));
  let message = `Wrote ${what} in the ${styleName} style.`;
  if (added.length) message += ` ${section.name} had no chords, so it now has ${listWords(chordNames(added))}.`;
  if (bars !== clip.bars) {
    message += bars === section.bars
      ? ` The clip is now ${bars} ${bars === 1 ? 'bar' : 'bars'} long, like ${section.name}.`
      : ` The clip is now ${bars} bars long, the most that fits ${section.name}.`;
  }
  message += sharedSentence(otherSectionNames(playsIn, section));
  message += clip.notes.length ? ' Undo brings the old one back.' : ' Undo takes it away again.';
  return { ok: true, song: next, message, notes: written.notes.length };
}

export interface VaryOptions {
  style: StyleId;
  energy: number;
  amount: VaryAmount;
  counter: number;
}

/** A Vary outcome also says which counter it used, so the next press starts after it. */
export type VaryOutcome = Outcome & { used: number };

/**
 * Vary the selected part: the composer changes some of the notes that are there, keeping the
 * part's character. When a seed changes nothing (it can on a short clip), the next few are tried.
 * The clip's length, the chords and the arpeggiator stay as they are.
 */
export function varyNotes(song: Song, sel: Selection, opts: VaryOptions): VaryOutcome {
  const target = findTarget(song, sel);
  if (!target) return { ok: false, song, used: opts.counter, reason: 'missing', message: 'Pick a clip first, then vary it.' };
  const { track, clip, section, playsIn } = target;
  if (!clip.notes.length) {
    return { ok: false, song, used: opts.counter, reason: 'empty', message: 'This clip has no notes to vary yet. Write a part first.' };
  }
  const role = composerRole(track);
  const style = isStyle(opts.style) ? opts.style : defaultStyle(song.bpm);
  const base = {
    style, key: song.key, bars: clip.bars, energy: opts.energy,
    chords: chordsForSpan(section.chords, clip.bars), amount: VARY_AMOUNTS[opts.amount],
  };
  // "A little" takes the first variation that changes at most half the notes, else the one that
  // changes fewest: the composer edits whole positions of a two-bar cell, and on a part with few
  // positions (a held chord per bar) one edit can touch every note. "A lot" takes the first change.
  let best: { n: number; song: Song; changed: number; of: number } | null = null;
  for (let n = opts.counter; n < opts.counter + VARY_TRIES; n++) {
    const notes = varyPart(role, clip.notes, { ...base, seed: ideaSeed(song.seed, clip.id, n, 'vary/' + opts.amount) });
    const next = setClipNotes(song, track.id, clip.id, notes);
    const varied = findClip(next, track.id, clip.id);
    if (!varied || next === song || sameNotes(varied.notes, clip.notes)) continue;
    const changed = countChanged(clip.notes, varied.notes);
    const candidate = { n, song: next, changed, of: varied.notes.length };
    if (opts.amount === 'lot' || changed * 2 <= candidate.of) {
      best = candidate;
      break;
    }
    if (!best || changed < best.changed) best = candidate;
  }
  if (!best) {
    return {
      ok: false, song, used: opts.counter + VARY_TRIES - 1, reason: 'refused',
      message: 'The composer found nothing to change in this part. Try "a lot", or write a new one.',
    };
  }
  const { changed, of } = best;
  let message = `Changed ${changed} of the ${of} ${of === 1 ? 'note' : 'notes'} in the ${partName(role)}.`;
  message += sharedSentence(otherSectionNames(playsIn, section));
  message += ' Undo brings the old one back.';
  return { ok: true, song: best.song, used: best.n, message, notes: of };
}

/** How many notes of `after` are not in `before` (as values, counting repeats). */
function countChanged(before: readonly Note[], after: readonly Note[]): number {
  const left = new Map<string, number>();
  for (const x of before) left.set(noteId(x), (left.get(noteId(x)) ?? 0) + 1);
  let changed = 0;
  for (const x of after) {
    const k = noteId(x);
    const count = left.get(k) ?? 0;
    if (count > 0) left.set(k, count - 1);
    else changed++;
  }
  return changed;
}

function noteId(n: Note): string {
  return `${n.t},${n.d},${n.p},${n.v}`;
}

/** Storage preference keys: the style per song (by its id) and how busy, for every song. */
export function stylePrefKey(songId: string): string {
  return `compose.style.${songId}`;
}
export const ENERGY_PREF = 'compose.energy';
