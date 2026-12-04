/** Converts a reusable score to editable song data. IDs must survive rebuilding the same seed. */
import { composeSong, type SongSketch, type StyleId } from '../composer';
import { CLIP_BARS, SONG_VERSION, TICKS_PER_BAR, type Clip, type Note, type Section, type Song, type SongKey } from '../contracts';
import { REGISTRY } from '../dsp/registry';
import { FX_PRESETS } from '../presets';
import { newTrack } from '../state/factory';
import { automix } from './mixdown';
import { ensembles, mixFor, soundFor } from './sounds';

function pattern(notes: Note[], length: number, id: string, name: string): Clip {
  const sorted = [...notes].sort((a, b) => a.t - b.t || a.p - b.p);
  for (const bars of CLIP_BARS) {
    const period = bars * TICKS_PER_BAR;
    const phrase = sorted.filter(n => n.t < period);
    if (phrase.some(n => n.t + n.d > period)) continue;
    // A rest at the end of a section is part of the pattern too.
    const repeats = Math.ceil(length / bars);
    let i = 0;
    let matches = true;
    for (let cycle = 0; cycle < repeats && matches; cycle++) {
      for (const n of phrase) {
        const t = n.t + cycle * period;
        if (t >= length * TICKS_PER_BAR) break;
        const other = sorted[i++];
        if (!other || other.t !== t || other.p !== n.p || other.d !== n.d || other.v !== n.v) {
          matches = false;
          break;
        }
      }
    }
    if (matches && i === sorted.length) return { id, name, bars, notes: phrase.map(n => ({ ...n })) };
  }
  throw new Error('The part needs a clip longer than eight bars.');
}

export function buildSong(sketch: SongSketch, opts: { automix?: boolean; seed?: number } = {}): Song {
  const seed = (opts.seed ?? 0) >>> 0;
  const id = sketch.style + '-' + seed.toString(36);
  const sections: Section[] = sketch.sections.map((s, i) => ({
    id: 's' + i, name: s.name, bars: s.bars, chords: s.chords.map(c => ({ ...c })), clips: {},
  }));
  const tracks = sketch.roles.filter(role => sketch.sections.some(s => s.parts[role]?.length)).map((role, i) => {
    const track = newTrack(role);
    // The live engine keeps instruments by track ID when it receives the next song.
    track.id = id + '-t' + i;
    track.clips = [];
    const known = new Map<Note[], Clip>();
    for (const [j, s] of sketch.sections.entries()) {
      const notes = s.parts[role];
      if (!notes?.length) continue;
      let clip = known.get(notes);
      if (!clip) {
        const index = track.clips.length;
        const name = role === 'drums' && s.name === 'Build' ? 'Fill' : String.fromCharCode(65 + index);
        clip = pattern(notes, s.bars, track.id + 'c' + index, name);
        known.set(notes, clip);
        track.clips.push(clip);
      }
      sections[j]!.clips[track.id] = clip.id;
    }
    track.arp = { ...track.arp, ...sketch.arp[role] };
    const preset = soundFor(track, sketch.style, sketch.bpm, (seed + Math.imul(i, 2654435761)) >>> 0);
    track.kind = preset.kind;
    track.preset = preset.name;
    track.params = { ...preset.params };
    track.arp = { ...track.arp, ...preset.arp, ...sketch.arp[role] };
    track.mix = mixFor(role, sketch.style, preset.id);
    return track;
  });
  const { rack, scene, palette, depth } = ensembles[sketch.style];
  const fx = FX_PRESETS.find(p => p.id === rack)!.fx;
  const song: Song = { v: SONG_VERSION, id, title: sketch.title,
    bpm: sketch.bpm, swing: sketch.swing, key: { ...sketch.key }, keyLock: true, seed, tracks, sections,
    fx: { 'duck.release': 0.8, ...fx, 'duck.depth': depth }, viz: { scene, palette } };
  return opts.automix ? automix(song, REGISTRY) : song;
}

export function newSong(opts: { seed: number; style: StyleId; key?: SongKey; bpm?: number; automix?: boolean }): Song {
  return buildSong(composeSong(opts), opts);
}
