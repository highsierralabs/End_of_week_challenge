/** Builds editable song parts. Instrument defaults and role-specific sends also serve as import defaults. */
import {
  MAX_SECTION_BARS, SONG_VERSION, type ArpSettings, type Clip, type InstrumentKind,
  type Section, type Song, type Track, type TrackMix, type TrackRole,
} from '../contracts';
import { claimId, newId } from './ids';
import { clipBars, integer, text } from './normalize';

export function defaultMix(role: TrackRole): TrackMix {
  return {
    gain: role === 'drums' ? -6 : role === 'bass' ? -8 : -12, pan: 0, mute: false, solo: false,
    lowCut: 20, chorus: role === 'pad' ? 0.18 : 0, delay: role === 'lead' ? 0.2 : 0,
    reverb: role === 'lead' ? 0.12 : role === 'pad' ? 0.25 : 0,
    duck: role === 'bass' ? 0.25 : role === 'pad' ? 0.4 : 0,
  };
}

export function defaultArp(): ArpSettings {
  return { on: false, mode: 'up', rate: 6, octaves: 1, gate: 0.5 };
}

export function defaultKind(role: TrackRole): InstrumentKind {
  return role === 'drums' ? 'drums' : role === 'keys' ? 'fm' : 'sub';
}

export function roleName(role: TrackRole): string {
  return role[0]!.toUpperCase() + role.slice(1);
}

export function newClip(bars = 1, name?: string): Clip {
  return { id: newId(), name: text(name, 'Pattern'), bars: clipBars(bars), notes: [] };
}

export function newTrack(role: TrackRole, kind = defaultKind(role), name?: string): Track {
  const clip = newClip();
  return {
    id: claimId(newId(), new Set([clip.id])), name: text(name, roleName(role)), role, kind, preset: '', params: {},
    mix: defaultMix(role), arp: defaultArp(), clips: [clip],
  };
}

export function newSection(name: string, bars = 4): Section {
  return { id: newId(), name: text(name, 'Section'), bars: integer(bars, 1, MAX_SECTION_BARS, 4), clips: {}, chords: [] };
}

export function emptySong(title = 'Untitled'): Song {
  const id = newId();
  const tracks = [newTrack('drums'), newTrack('bass')];
  const section = newSection('Section 1');
  const used = new Set([id]);
  section.id = claimId(section.id, used);
  for (const track of tracks) {
    const clip = track.clips[0]!;
    track.id = claimId(track.id, used);
    clip.id = claimId(clip.id, used);
    section.clips[track.id] = clip.id;
  }
  return {
    v: SONG_VERSION, id, title: text(title, 'Untitled', 80), bpm: 120, swing: 0,
    key: { root: 9, scale: 'minor' }, keyLock: true, seed: parseInt(id, 36) >>> 0,
    tracks, sections: [section], fx: {}, viz: { scene: 'horizon', palette: 0 },
  };
}
