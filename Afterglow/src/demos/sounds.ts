/** Orchestrates the written parts. Attack times come from T12's measured 48 kHz phrases. */
import { type StyleId } from '../composer';
import { secondsPerTick, type Track, type TrackRole } from '../contracts';
import { findPreset } from '../presets';
import { defaultMix } from '../state/factory';

interface Ensemble {
  patches: Partial<Record<TrackRole, string[]>>;
  rack: string;
  scene: string;
  palette: number;
  depth: number;
}

export const ensembles: Record<StyleId, Ensemble> = {
  outrun: { patches: { drums: ['bare-skins', 'long-floor'], bass: ['pocket-spring', 'latch'],
    chords: ['corner-brass', 'sunlit-steps'], arp: ['wick', 'bead-run'], lead: ['wire-song', 'saw-flare'],
    pad: ['silk-thread', 'wool-cloud'] }, rack: 'clear-desk', scene: 'horizon', palette: 0, depth: 0.72 },
  dreamwave: { patches: { drums: ['dust-cloth'], bass: ['well-bottom', 'thumb-string'],
    keys: ['felt-tines', 'bright-hammers'], arp: ['bridge-string', 'felt-pick'], lead: ['broad-wing', 'high-perch'],
    pad: ['silver-mist', 'wool-cloud'] }, rack: 'open-water', scene: 'scope', palette: 1, depth: 0.4 },
  darksynth: { patches: { drums: ['stone-yard'], bass: ['split-tooth', 'double-shadow'],
    chords: ['folded-horn', 'corner-brass'], arp: ['tin-stitch'], lead: ['hollow-reed', 'horn-call'],
    pad: ['buried-light', 'copper-fold'] }, rack: 'unlit-hall', scene: 'lattice', palette: 2, depth: 0.85 },
  arcade: { patches: { drums: ['cut-paper'], bass: ['knuckle', 'rubber-heel'],
    chords: ['little-clapper', 'pin-drop'], arp: ['bead-run', 'tin-stitch'], lead: ['rush-pipe', 'hollow-reed'],
    pad: ['sky-dust', 'silk-thread'] }, rack: 'close-grip', scene: 'lattice', palette: 3, depth: 0.65 },
  nightdrive: { patches: { drums: ['dust-cloth', 'bare-skins'], bass: ['thumb-string', 'rubber-heel'],
    keys: ['bright-hammers', 'slow-fans'], arp: ['felt-pick', 'bridge-string'], lead: ['rush-pipe', 'high-perch'],
    pad: ['copper-fold', 'silver-mist'] }, rack: 'creased-tape', scene: 'horizon', palette: 4, depth: 0.54 },
};

export const attackMs: Record<string, number> = {
  'well-bottom': 0, 'pocket-spring': 5, 'split-tooth': 10, 'rubber-heel': 15, 'double-shadow': 20,
  latch: 10, 'wire-song': 325, 'hollow-reed': 5, 'saw-flare': 55, 'high-perch': 25, 'broad-wing': 315,
  'horn-call': 30, 'wool-cloud': 380, 'silk-thread': 485, 'buried-light': 550, 'sky-dust': 370,
  'copper-fold': 525, 'corner-brass': 5, 'pin-drop': 0, 'felt-pick': 5, 'sunlit-steps': 130,
  'little-clapper': 0, wick: 0, 'bead-run': 0, 'tin-stitch': 0, updraft: 345, 'loose-coil': 5,
  'tide-line': 270, 'felt-tines': 0, 'bright-hammers': 0, 'glass-seed': 5, belfry: 0, 'wood-knot': 0,
  'slow-fans': 0, 'thumb-string': 0, knuckle: 0, 'folded-horn': 30, 'rush-pipe': 0, 'bridge-string': 0,
  'silver-mist': 435,
};

const fallback: Record<TrackRole, string> = { drums: 'bare-skins', bass: 'thumb-string', lead: 'rush-pipe',
  arp: 'wick', keys: 'felt-tines', chords: 'pin-drop', pad: 'sunlit-steps', fx: 'loose-coil' };

export function soundFor(track: Track, style: StyleId, bpm: number, seed: number) {
  const role = track.role;
  const durations = track.clips.flatMap(c => c.notes.map(n => n.d)).sort((a, b) => a - b);
  const middle = Math.floor(durations.length / 2);
  const median = durations.length % 2 ? durations[middle]! :
    ((durations[middle - 1] ?? Infinity) + (durations[middle] ?? Infinity)) / 2;
  const gate = track.arp.on ? track.arp.rate * track.arp.gate : Infinity;
  const articulation = role === 'lead' ? durations[0] ?? median : median;
  const ms = 1000 * secondsPerTick(bpm) * Math.min(gate, articulation);
  const playable = (id: string) => role === 'drums' || attackMs[id]! < ms;
  const options = (ensembles[style].patches[role] ?? [fallback[role]]).filter(playable);
  const spare = playable(fallback[role]) ? fallback[role] : 'pin-drop';
  const id = options.length ? options[seed % options.length]! : spare;
  return findPreset(id)!;
}

export function mixFor(role: TrackRole, style: StyleId, preset: string) {
  const room = style === 'dreamwave' || style === 'nightdrive';
  const parts = {
    drums: { gain: 5, lowCut: 25, reverb: room ? 0.16 : 0.08 },
    bass: { gain: preset === 'split-tooth' ? 1 : -1, lowCut: 25, duck: 0.22 },
    chords: { gain: -5.5, pan: -0.22, lowCut: 140, chorus: 0.33, reverb: 0.13, duck: 0.3 },
    arp: { gain: -6, pan: 0.26, lowCut: 125, delay: room ? 0.25 : 0.13, reverb: 0.12 },
    lead: { gain: -2.5, pan: 0.05, lowCut: 95, delay: room ? 0.3 : 0.21, reverb: 0.16 },
    pad: { gain: -12, pan: -0.08, lowCut: 160, chorus: 0.48, reverb: room ? 0.4 : 0.29, duck: 0.42 },
    keys: { gain: -6.5, pan: -0.24, lowCut: 115, chorus: 0.18, reverb: 0.21 },
    fx: { gain: -6, pan: 0.18, lowCut: 140, delay: 0.16, reverb: 0.29 },
  };
  return { ...defaultMix(role), ...parts[role] };
}
