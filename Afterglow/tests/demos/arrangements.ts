/** Source scores for the stored masters. Repeated sections retain their clip identities during edits. */
import { composeSong, type SketchSection, type StyleId } from '../../src/composer';
import { TICKS_PER_BAR, type SongKey, type TrackRole } from '../../src/contracts';
import { buildSong } from '../../src/demos/build';
import { findPreset, FX_PRESETS } from '../../src/presets';

export interface Brief {
  id: string; title: string; blurb: string; style: StyleId; seed: number; bpm: number; key: SongKey; bars: number;
}

export const briefs: Brief[] = [
  { id: 'slant-light', title: 'Slant light', blurb: 'An octave bass catches the falling hook as the drums come in.',
    style: 'outrun', seed: 26, bpm: 118, key: { root: 9, scale: 'minor' }, bars: 48 },
  { id: 'water-folds', title: 'Water folds', blurb: 'Soft piano fills the spaces between long, rising notes.',
    style: 'dreamwave', seed: 65, bpm: 86, key: { root: 5, scale: 'major' }, bars: 40 },
  { id: 'kiln-steps', title: 'Kiln steps', blurb: 'A low clipped pulse presses against a heavy snare.',
    style: 'darksynth', seed: 26, bpm: 100, key: { root: 4, scale: 'phrygian' }, bars: 44 },
  { id: 'pocket-kite', title: 'Pocket kite', blurb: 'Quick bright stabs send a high climbing phrase into flight.',
    style: 'arcade', seed: 26, bpm: 132, key: { root: 2, scale: 'lydian' }, bars: 52 },
  { id: 'passing-windows', title: 'Passing windows', blurb: 'A swung bass drops away for a long drifting middle passage.',
    style: 'nightdrive', seed: 15, bpm: 104, key: { root: 7, scale: 'dorian' }, bars: 44 },
  { id: 'tin-procession', title: 'Tin procession', blurb: 'Glass bells and a gated half-time backbeat trade short answers.',
    style: 'nightdrive', seed: 23, bpm: 94, key: { root: 10, scale: 'mixolydian' }, bars: 40 },
];

function arrange(brief: Brief, section: SketchSection, verse: SketchSection): SketchSection {
  const parts = { ...section.parts };
  if (brief.id === 'slant-light' && section.name === 'Intro') {
    // The verse and intro share harmony. Quote the verse call in bars three and four.
    parts.lead = verse.parts.lead!.filter(n => n.t >= 2 * TICKS_PER_BAR && n.t < 4 * TICKS_PER_BAR);
  }
  if (brief.id === 'water-folds' && section.name === 'Verse') delete parts.lead;
  if (brief.id === 'kiln-steps' && section.name === 'Intro') {
    delete parts.arp;
    parts.bass = verse.parts.bass!.filter(n => n.t % TICKS_PER_BAR === 0);
  }
  if (brief.id === 'pocket-kite' && section.name === 'Break') {
    parts.arp = section.parts.pad!.map(n => ({ ...n, v: n.v + 12 }));
    delete parts.pad;
  }
  if (brief.id === 'passing-windows' && section.name === 'Break') {
    // Keep the harmonic cycle, sustain the first half without the lead, then answer late.
    const offset = section.bars * TICKS_PER_BAR;
    parts.pad = [...parts.pad!, ...parts.pad!.map(n => ({ ...n, t: n.t + offset }))];
    parts.lead = parts.lead!.map(n => ({ ...n, t: n.t + offset }));
    return { ...section, bars: section.bars * 2, parts,
      chords: [...section.chords, ...section.chords.map(c => ({ ...c, at: c.at + section.bars * 16 }))] };
  }
  if (brief.id === 'tin-procession') {
    if (parts.drums) {
      // One gated snare on beat three. Keep the kit's pickups, hats and phrase-end toms.
      parts.drums = parts.drums.filter(n => n.p !== 2 && !(n.p === 0 && n.t % 96 === 48));
      for (let bar = 0; bar < section.bars; bar++) parts.drums.push({ t: bar * 96 + 48, d: 6, p: 1, v: 116 });
    }
    if (parts.keys) parts.keys = parts.keys.filter((n, i, a) => a[i + 1]?.t !== n.t && n.t % 96 < 48);
    if (section.name === 'Intro') delete parts.arp;
  }
  return { ...section, parts };
}

export function score(brief: Brief) {
  const sketch = composeSong(brief);
  const verse = sketch.sections.find(s => s.name === 'Verse')!;
  const arranged = new Map([...new Set(sketch.sections)].map(s => [s, arrange(brief, s, verse)]));
  const song = buildSong({ ...sketch, title: brief.title, sections: sketch.sections.map(s => arranged.get(s)!) }, brief);
  const overrides: Partial<Record<TrackRole, string>> = brief.id === 'tin-procession'
    ? { drums: 'shut-door', bass: 'well-bottom', keys: 'belfry', lead: 'glass-seed', arp: 'wood-knot' }
    : brief.id === 'slant-light' ? { bass: 'pocket-spring', lead: 'saw-flare' }
    : brief.id === 'water-folds' ? { keys: 'felt-tines', lead: 'high-perch' } : {};
  return { ...song, tracks: song.tracks.map(t => {
    const preset = findPreset(overrides[t.role] ?? '');
    return preset ? { ...t, preset: preset.name, params: { ...preset.params }, kind: preset.kind } : t;
  }), ...(brief.id === 'tin-procession' ? {
    fx: { ...FX_PRESETS.find(p => p.id === 'clear-desk')!.fx, 'duck.depth': 0.4, 'duck.release': 1.2 },
    viz: { scene: 'scope', palette: 5 },
  } : {}) };
}
