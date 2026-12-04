// The default-sound seam: new tracks and empty songs get a preset for their role, never one made
// for another instrument, and the result is still a valid song.
import { describe, expect, it } from 'vitest';
import { INSTRUMENT_KINDS, TRACK_ROLES } from '../../src/contracts';
import { PRESETS } from '../../src/presets';
import { addTrack, emptySong, repairSong, setTrackParams } from '../../src/state';
import { CONTENT, applySound, soundFor, withDefaultSounds } from '../../src/app/content';

describe('soundFor', () => {
  it('never returns a preset of another instrument kind', () => {
    for (const role of TRACK_ROLES) {
      for (const kind of INSTRUMENT_KINDS) {
        const p = soundFor(role, kind);
        if (p) expect(p.kind).toBe(kind);
        else expect(PRESETS.some((x) => x.kind === kind)).toBe(false);
      }
    }
  });
  it('prefers a preset tagged with the role', () => {
    for (const role of TRACK_ROLES) {
      for (const kind of INSTRUMENT_KINDS) {
        const p = soundFor(role, kind);
        const tagged = PRESETS.some((x) => x.kind === kind && x.roles.includes(role));
        if (p && tagged) expect(p.roles).toContain(role);
      }
    }
  });
});

describe('applySound', () => {
  it('refuses a preset made for another instrument', () => {
    const song = emptySong();
    const drums = song.tracks.find((t) => t.kind === 'drums')!;
    const synth = PRESETS.find((p) => p.kind !== 'drums')!;
    expect(applySound(song, drums.id, synth)).toBe(song);
  });
});

describe('withDefaultSounds', () => {
  it('gives every track without a preset its sound, of its own kind', () => {
    let song = emptySong();
    for (const role of ['chords', 'arp', 'lead', 'keys'] as const) song = addTrack(song, role);
    const out = withDefaultSounds(song);
    expect(out).not.toBe(song);
    for (const t of out.tracks) {
      const p = soundFor(t.role, t.kind);
      expect(p).not.toBeNull();
      expect(p!.kind).toBe(t.kind);
      expect(t.preset).toBe(p!.name);
      for (const [id, v] of Object.entries(p!.params)) expect(t.params[id]).toBe(v);
      for (const [k, v] of Object.entries(p!.arp ?? {})) expect(t.arp[k as keyof typeof t.arp]).toBe(v);
    }
  });
  it('leaves a track that already has a preset alone', () => {
    const song = emptySong();
    const bass = song.tracks.find((t) => t.role === 'bass')!;
    const mine = setTrackParams(song, bass.id, { 'filter.cutoff': 333 }, 'My own bass');
    const out = withDefaultSounds(mine);
    const after = out.tracks.find((t) => t.id === bass.id)!;
    expect(after.preset).toBe('My own bass');
    expect(after).toBe(mine.tracks.find((t) => t.id === bass.id));
  });
  it('returns the same song when nothing changes', () => {
    const once = withDefaultSounds(emptySong());
    expect(withDefaultSounds(once)).toBe(once);
  });
  it('still passes repairSong unchanged', () => {
    let song = emptySong();
    for (const role of TRACK_ROLES.slice(2)) song = addTrack(song, role);
    const out = withDefaultSounds(song);
    expect(repairSong(JSON.parse(JSON.stringify(out)))).toEqual(out);
  });
  it('makes the empty new song with sounds', () => {
    const s = CONTENT.newSong({ seed: 1, style: null });
    expect(s.tracks.every((t) => t.preset !== '')).toBe(true);
    expect(CONTENT.demos()).toEqual([]);
    expect(CONTENT.styles()).toEqual([]);
  });
});
