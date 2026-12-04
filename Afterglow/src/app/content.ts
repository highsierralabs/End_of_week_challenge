// The songs and sounds the studio offers that it did not make from the visitor's own edits: the
// demo songs, the "new song" builder, and the default sound a new track gets for its role.
// CONTENT points at the real modules (src/demos, src/composer) here, and nowhere else.
//
// Before changing it: this is the one app file that imports src/presets, src/demos and
// src/composer. src/state makes tracks with no preset (`preset: ''`, `params: {}`), so every
// place the studio makes a track or an empty song passes it through `soundFor` /
// `withDefaultSounds` here. A preset is never applied to a track of another instrument kind.
// Importing src/demos renders nothing: the demo songs are stored data.

import { STYLES, type StyleId } from '../composer';
import { type InstrumentKind, type Song, type TrackRole } from '../contracts';
import { DEMOS, newSong } from '../demos';
import { type Preset, defaultPreset, presetsFor } from '../presets';
import { emptySong, setArp, setTrackParams } from '../state';

/** One finished song to open. T13's DemoInfo has these fields and more. */
export interface DemoEntry {
  readonly id: string;
  readonly title: string;
  readonly blurb: string;
  readonly song: Song;
}

/** One style the new-song builder can write in. The composer's StyleInfo has these fields and more. */
export interface StyleEntry {
  readonly id: string;
  readonly label: string;
  readonly blurb: string;
}

export interface Content {
  /** The demo songs, first one opened on a first visit. Must be cheap to call. */
  demos(): readonly DemoEntry[];
  /** Styles for "New song". Empty means "New song" makes an empty song. */
  styles(): readonly StyleEntry[];
  /** A new song from a seed in a style, or an empty song when `style` is null. */
  newSong(opts: { seed: number; style: string | null }): Song;
}

/**
 * The sound a new track of this role and instrument starts with: the role's default preset when
 * it is for this instrument, else the first preset for this instrument (role-tagged first), else
 * null.
 */
export function soundFor(role: TrackRole, kind: InstrumentKind): Preset | null {
  const preferred = defaultPreset(role);
  if (preferred && preferred.kind === kind) return preferred;
  return presetsFor(kind, role)[0] ?? null;
}

/** The song with one track given a preset's sound: parameters and name, and its arpeggiator fields if it has any. */
export function applySound(song: Song, trackId: string, preset: Preset): Song {
  const track = song.tracks.find((t) => t.id === trackId);
  if (!track || track.kind !== preset.kind) return song;
  let next = setTrackParams(song, trackId, preset.params, preset.name);
  if (preset.arp && Object.keys(preset.arp).length > 0) next = setArp(next, trackId, preset.arp);
  return next;
}

/** Every track with no preset gets its role's default sound. The same song object when nothing changes. */
export function withDefaultSounds(song: Song): Song {
  let next = song;
  for (const t of song.tracks) {
    if (t.preset !== '') continue;
    const preset = soundFor(t.role, t.kind);
    if (preset) next = applySound(next, t.id, preset);
  }
  return next;
}

export const CONTENT: Content = {
  demos: () => DEMOS,
  styles: () => Object.values(STYLES),
  // A style the composer does not know (a stale choice, a typo upstream) makes an empty song
  // rather than reaching the composer as something it was never written for.
  newSong: ({ seed, style }) =>
    withDefaultSounds(style !== null && Object.hasOwn(STYLES, style) ? newSong({ seed, style: style as StyleId }) : emptySong()),
};
