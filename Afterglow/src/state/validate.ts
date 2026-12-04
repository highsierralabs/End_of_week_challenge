/** Repairs untrusted JSON into the frozen song contract. Resolve clip IDs in their original track's namespace. */
import {
  BPM_MIN, BPM_MAX, INSTRUMENT_KINDS, MAX_SECTIONS, MAX_SECTION_BARS, MAX_TRACKS, SONG_VERSION,
  SWING_MAX, TRACK_ROLES, type Clip, type Section, type Song, type Track,
} from '../contracts';
import { defaultArp, defaultKind, defaultMix, roleName } from './factory';
import { claimId } from './ids';
import {
  arpOf, choice, chordsOf, clipBars, integer, keyOf, mixOf, notesOf, number,
  paramMap, record, safeKey, text,
} from './normalize';

/** A shallow discriminator for already trusted data. Use repairSong on external input. */
export function isSong(x: unknown): x is Song {
  if (!x || typeof x !== 'object') return false;
  const s = x as Partial<Song>;
  return s.v === SONG_VERSION && safeKey(s.id) && typeof s.title === 'string'
    && Number.isFinite(s.bpm) && Number.isFinite(s.swing) && Number.isFinite(s.seed)
    && typeof s.keyLock === 'boolean' && Number.isInteger(s.key?.root) && typeof s.key?.scale === 'string'
    && typeof s.viz?.scene === 'string' && Number.isInteger(s.viz.palette)
    && !!s.fx && typeof s.fx === 'object' && !Array.isArray(s.fx)
    && Array.isArray(s.tracks) && s.tracks.length > 0 && s.tracks.length <= MAX_TRACKS
    && Array.isArray(s.sections) && s.sections.length > 0 && s.sections.length <= MAX_SECTIONS;
}

function objects(x: unknown, limit = Infinity): Record<string, unknown>[] {
  const result: Record<string, unknown>[] = [];
  if (Array.isArray(x)) {
    for (const item of x) {
      if (item && typeof item === 'object' && !Array.isArray(item)) result.push(record(item));
      if (result.length >= limit) break;
    }
  }
  return result;
}

function repair(input: unknown): Song | null {
  const raw = record(input);
  if (!Array.isArray(raw.tracks) && !Array.isArray(raw.sections) && typeof raw.title !== 'string') return null;

  const used = new Set<string>();
  function idFor(rawId: unknown): string {
    return claimId(safeKey(rawId) ? rawId : '', used);
  }

  const id = idFor(raw.id);
  const sources = objects(raw.tracks, MAX_TRACKS);
  if (!sources.length) sources.push({ role: 'drums' });
  const assignments: { original: unknown; id: string; clipIds: Map<unknown, string> }[] = [];
  const tracks = sources.map((t): Track => {
    const id = idFor(t.id);
    const role = choice(t.role, TRACK_ROLES, 'lead');
    const kind = choice(t.kind, INSTRUMENT_KINDS, defaultKind(role));
    const clipIds = new Map<unknown, string>();
    const patterns = objects(t.clips);
    if (!patterns.length) patterns.push({});
    const clips = patterns.map((c): Clip => {
      const id = idFor(c.id);
      if (typeof c.id === 'string' && !clipIds.has(c.id)) clipIds.set(c.id, id);
      const bars = clipBars(c.bars);
      return { id, name: text(c.name, 'Pattern'), bars, notes: notesOf(c.notes, bars, kind) };
    });
    assignments.push({ original: t.id, id, clipIds });
    return {
      id, role, kind, name: text(t.name, roleName(role)), preset: text(t.preset, ''),
      params: paramMap(t.params), mix: mixOf(t.mix, defaultMix(role)), arp: arpOf(t.arp, defaultArp()), clips,
    };
  });

  const parts = objects(raw.sections, MAX_SECTIONS);
  const sections = parts.map((s): Section => {
    const bars = integer(s.bars, 1, MAX_SECTION_BARS, 4);
    const old = record(s.clips);
    const clips: Record<string, string> = {};
    for (const track of assignments) {
      if (typeof track.original !== 'string' || !Object.hasOwn(old, track.original)) continue;
      const target = track.clipIds.get(old[track.original]);
      if (target) clips[track.id] = target;
    }
    return { id: idFor(s.id), name: text(s.name, 'Section'), bars, clips, chords: chordsOf(s.chords, bars) };
  });
  if (!sections.length) {
    sections.push({
      id: idFor(null), name: 'Section 1', bars: 4, chords: [],
      clips: Object.fromEntries(tracks.map(track => [track.id, track.clips[0]!.id])),
    });
  }

  const viz = record(raw.viz);
  return {
    v: SONG_VERSION, id, title: text(raw.title, 'Untitled', 80),
    bpm: number(raw.bpm, BPM_MIN, BPM_MAX, 120), swing: number(raw.swing, 0, SWING_MAX, 0),
    key: keyOf(raw.key), keyLock: typeof raw.keyLock === 'boolean' ? raw.keyLock : true,
    seed: integer(raw.seed, 0, 0xffffffff, parseInt(id, 36) >>> 0),
    tracks, sections, fx: paramMap(raw.fx),
    viz: { scene: text(viz.scene, 'horizon'), palette: integer(viz.palette, 0, Number.MAX_SAFE_INTEGER, 0) },
  };
}

export function repairSong(input: unknown): Song | null {
  try {
    return repair(input);
  } catch {
    // Callers can supply objects with throwing getters as well as plain JSON.
    return null;
  }
}
