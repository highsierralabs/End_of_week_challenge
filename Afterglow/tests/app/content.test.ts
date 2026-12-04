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
  });
});

// CONTENT pointed at the real demos and the new-song builder (the orchestrator's integration
// step once T13 landed; before that this file asserted that both lists were empty).
describe('CONTENT', () => {
  it('offers the demo songs as stored, already carrying their sounds', () => {
    const demos = CONTENT.demos();
    expect(demos.length).toBeGreaterThanOrEqual(6);
    expect(new Set(demos.map((d) => d.id)).size).toBe(demos.length);
    expect(new Set(demos.map((d) => d.title)).size).toBe(demos.length);
    expect(CONTENT.demos()).toBe(demos); // the same list each call: nothing is built on demand
    for (const d of demos) {
      expect(d.title.length).toBeGreaterThan(0);
      expect(d.blurb.length).toBeGreaterThan(0);
      expect(d.song.tracks.every((t) => t.preset !== '')).toBe(true);
      // Opening a demo goes through no default-sound pass: it plays as it was mixed.
      expect(withDefaultSounds(d.song)).toBe(d.song);
    }
    const first = demos[0]!.song;
    expect(repairSong(JSON.parse(JSON.stringify(first)))).toEqual(first);
  });

  it('lists the styles and writes a new song in each', () => {
    const styles = CONTENT.styles();
    expect(styles.length).toBeGreaterThanOrEqual(5);
    expect(new Set(styles.map((s) => s.id)).size).toBe(styles.length);
    for (const style of styles) {
      expect(style.label.length).toBeGreaterThan(0);
      expect(style.blurb.length).toBeGreaterThan(0);
      const a = CONTENT.newSong({ seed: 7, style: style.id });
      expect(a.tracks.length).toBeGreaterThanOrEqual(4);
      expect(a.sections.length).toBeGreaterThanOrEqual(3);
      expect(a.tracks.every((t) => t.preset !== '')).toBe(true);
      expect(a.tracks.some((t) => t.clips.some((c) => c.notes.length > 0))).toBe(true);
      expect(repairSong(JSON.parse(JSON.stringify(a)))).toEqual(a);
    }
  });

  it('writes the same song for the same seed and another for another', () => {
    const style = CONTENT.styles()[0]!.id;
    const notes = (seed: number): string => JSON.stringify(CONTENT.newSong({ seed, style }).tracks.map((t) => t.clips.map((c) => c.notes)));
    expect(notes(3)).toBe(notes(3));
    expect(notes(3)).not.toBe(notes(4));
  });

  it('makes an empty song, with sounds, for a style the composer does not know', () => {
    const s = CONTENT.newSong({ seed: 1, style: 'no-such-style' });
    const empty = CONTENT.newSong({ seed: 1, style: null });
    expect(s.tracks.map((t) => [t.role, t.kind, t.preset])).toEqual(empty.tracks.map((t) => [t.role, t.kind, t.preset]));
    expect(s.tracks.every((t) => t.clips.every((c) => c.notes.length === 0))).toBe(true);
    // A key of Object.prototype is not a style either.
    expect(CONTENT.newSong({ seed: 1, style: 'toString' }).tracks.every((t) => t.clips.every((c) => c.notes.length === 0))).toBe(true);
  });
});
