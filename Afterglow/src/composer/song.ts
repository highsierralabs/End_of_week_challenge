/**
 * A sketch is a score of reusable sections. A chorus has one set of clips for
 * the whole song, including its drum fill, so the demo builder can intern it.
 */
import {
  BPM_MAX, BPM_MIN, CLIP_BARS, MAX_SECTIONS, MAX_SECTION_BARS, STEPS_PER_BAR, TICKS_PER_BAR,
  type ArpSettings, type ChordEvent, type Note, type SongKey, type TrackRole,
} from '../contracts';
import { clamp, composeProgression, tonicChord, type PartContext } from './harmony';
import { composeLead } from './lead';
import { composePart } from './parts';
import { composeDrums } from './rhythm';
import { Rng } from './rng';
import { STYLES, type StyleId } from './styles';

export interface SketchSection {
  name: string;
  bars: number;
  energy: number;
  chords: ChordEvent[];
  parts: Partial<Record<TrackRole, Note[]>>;
}

export interface SongSketch {
  title: string;
  style: StyleId;
  bpm: number;
  swing: number;
  key: SongKey;
  roles: TrackRole[];
  arp: Partial<Record<TrackRole, ArpSettings>>;
  sections: SketchSection[];
}

const titleWords: Record<StyleId, string[]> = {
  outrun: ['Slipstream', 'Headlight', 'Horizon', 'Tarmac', 'Tailwind', 'Overpass'],
  dreamwave: ['Halo', 'Petal', 'Ripple', 'Window', 'Feather', 'Mist'],
  darksynth: ['Ember', 'Cinder', 'Quarry', 'Shadow', 'Basalt', 'Furnace'],
  nightdrive: ['Signal', 'Viaduct', 'Crossing', 'Lantern', 'Tunnel', 'Median'],
  arcade: ['Prism', 'Comet', 'Marble', 'Circuit', 'Ribbon', 'Spark'],
};
const endings = ['in flight', 'echo', 'season', 'skies', 'at dusk', 'drift', 'relay', 'after dark',
  'current', 'letters', 'weather', 'in orbit', 'parade', 'hours', 'trails', 'tide', 'bloom', 'in motion'];

export function suggestTitle(seed: number, style: StyleId): string {
  const rng = new Rng(seed).fork('title/' + style);
  return rng.pick(titleWords[style]) + ' ' + rng.pick(endings);
}

const energy = { Intro: 0.23, Verse: 0.53, Build: 0.76, Chorus: 0.95, Break: 0.32, Outro: 0.36 };
type SectionName = keyof typeof energy;
const weights = { Intro: 1, Verse: 2, Build: 1, Chorus: 2, Break: 1, Outro: 1 };

function formFor(target: number): SectionName[] {
  if (target < 5) return ['Intro', 'Chorus', 'Chorus'];
  if (target < 10) return ['Intro', 'Chorus', 'Break', 'Chorus', 'Outro'];
  const form: SectionName[] = ['Intro', 'Verse', 'Build', 'Chorus', 'Break', 'Chorus', 'Outro'];
  const middle: SectionName[] = ['Verse', 'Build', 'Chorus', 'Break', 'Chorus'];
  while (form.length * 8 < target && form.length < MAX_SECTIONS) {
    form.splice(form.length - 1, 0, ...middle.slice(0, MAX_SECTIONS - form.length));
  }
  return form;
}

/** Fit the requested duration while keeping reprises identical and phrases in musical lengths. */
function lengthsFor(form: SectionName[], target: number): Map<SectionName, number> {
  const totalWeight = form.reduce((n, name) => n + weights[name], 0);
  const lengths = target > 8 * MAX_SECTIONS ? [...CLIP_BARS, MAX_SECTION_BARS] : CLIP_BARS;
  let choices = new Map([[0, { cost: 0, bars: new Map<SectionName, number>() }]]);
  for (const name of new Set(form)) {
    const count = form.filter(s => s === name).length;
    const ideal = target * weights[name] / totalWeight;
    const next = new Map<number, { cost: number; bars: Map<SectionName, number> }>();
    for (const [sum, choice] of choices) {
      for (const bars of lengths) {
        const size = sum + count * bars;
        const cost = choice.cost + count * Math.log2(bars / ideal) ** 2;
        if (cost < (next.get(size)?.cost ?? Infinity)) {
          next.set(size, { cost, bars: new Map(choice.bars).set(name, bars) });
        }
      }
    }
    choices = next;
  }
  const best = [...choices].sort(([a, x], [b, y]) => Math.abs(a - target) - Math.abs(b - target) || x.cost - y.cost)[0]!;
  return best[1].bars;
}

function plays(name: SectionName, role: TrackRole): boolean {
  switch (name) {
    case 'Intro': return role === 'pad' || role === 'arp';
    case 'Verse': return ['drums', 'bass', 'chords', 'keys', 'lead'].includes(role);
    case 'Build': return role !== 'lead';
    case 'Break': return role === 'pad' || role === 'lead';
    case 'Outro': return role === 'pad' || role === 'bass';
    case 'Chorus': return true;
  }
}

export function composeSong(opts: { seed: number; style: StyleId; key?: SongKey; bpm?: number; bars?: number }): SongSketch {
  const rng = new Rng(opts.seed);
  const style = STYLES[opts.style];
  const setup = rng.fork('setup');
  const key = opts.key ? { ...opts.key } : { root: setup.int(0, 11), scale: setup.pick(style.scales) };
  const target = clamp(Math.round(opts.bars ?? 64), 3, MAX_SECTIONS * MAX_SECTION_BARS);
  const form = formFor(target);
  const lengths = lengthsFor(form, target);
  const cache = new Map<SectionName, SketchSection>();
  const sections = form.map(name => {
    const reprise = cache.get(name);
    if (reprise) return reprise;
    const bars = lengths.get(name)!;
    const clipBars = Math.min(bars, CLIP_BARS[CLIP_BARS.length - 1]!);
    const chorusHarmony = name === 'Chorus' || name === 'Break' || name === 'Build';
    const chords = composeProgression({ ...opts, bars: clipBars, key, seed: rng.fork(chorusHarmony ? 'refrain' : 'verse').seed });
    if (name === 'Outro') {
      const last = chords[chords.length - 1]!;
      chords[chords.length - 1] = { ...last, ...tonicChord(key) };
    }
    const ctx: PartContext = { style: opts.style, seed: rng.fork(name).seed, key, chords, bars: clipBars, energy: energy[name] };
    const parts: SketchSection['parts'] = {};
    for (const role of style.roles.filter(role => plays(name, role))) {
      if (role === 'drums') parts.drums = composeDrums({ ...ctx, fill: true });
      else if (role === 'lead') {
        const hook = composeLead({ ...ctx, motifSeed: rng.fork('song hook').seed });
        // Leave room at the drop, then let the hook's answer cue the returning drums.
        parts.lead = name === 'Break' ? hook.filter(n => n.t >= clipBars * TICKS_PER_BAR / 2) : hook;
      }
      else parts[role] = composePart(role, ctx);
    }
    if (bars > clipBars) {
      // Sixteen-bar sections play two passes of a legal eight-bar clip.
      chords.push(...chords.map(c => ({ ...c, at: c.at + clipBars * STEPS_PER_BAR })));
      for (const notes of Object.values(parts)) {
        notes.push(...notes.map(n => ({ ...n, t: n.t + clipBars * TICKS_PER_BAR })));
      }
    }
    const section = { name, bars, chords, energy: energy[name], parts };
    cache.set(name, section);
    return section;
  });
  return { title: suggestTitle(opts.seed, opts.style), style: opts.style,
    bpm: clamp(Math.round(opts.bpm ?? setup.int(...style.bpm)), BPM_MIN, BPM_MAX),
    swing: Math.round(100 * (style.swing[0] + setup.next() * (style.swing[1] - style.swing[0]))) / 100,
    key, roles: [...style.roles], arp: { arp: { ...style.arp } }, sections };
}
