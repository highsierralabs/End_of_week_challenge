/**
 * The harmonic timeline stays in contract steps until a player emits a note.
 * A borrowed chord supplied by an editor keeps its spelling and pitch classes.
 */
import { CHORDS, SCALES, STEPS_PER_BAR, inScale, type ChordEvent, type ChordQuality, type SongKey } from '../contracts';
import { Rng } from './rng';
import { STYLES, type StyleId } from './styles';

interface ProgressionOptions {
  seed: number;
  style: StyleId;
  key: SongKey;
  bars: number;
  /** Use parallel-mode mixture on the turnaround when key lock is relaxed. */
  borrowedChords?: boolean;
}

export interface PartContext extends ProgressionOptions {
  chords: ChordEvent[];
  energy: number;
}

export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
export const pc = (pitch: number) => ((pitch % 12) + 12) % 12;

/** Search out from the desired register. Equidistant pitches resolve down. */
export function nearest(target: number, allowed: readonly number[], lo: number, hi: number): number {
  const centre = clamp(Math.round(target), lo, hi);
  for (let distance = 0; distance <= hi - lo; distance++) {
    const lower = centre - distance;
    const upper = centre + distance;
    if (lower >= lo && allowed.includes(pc(lower))) return lower;
    if (upper <= hi && allowed.includes(pc(upper))) return upper;
  }
  return centre;
}

export const chordPcs = (chord: ChordEvent) => CHORDS[chord.quality].map(interval => pc(chord.root + interval));
export const scalePcs = (key: SongKey) => SCALES[key.scale].map(interval => pc(key.root + interval));

const triads: ChordQuality[] = ['maj', 'min', 'dim', 'aug', 'sus4', 'sus2'];

function chordOn(key: SongKey, degree: number, colours: ChordQuality[]): Pick<ChordEvent, 'root' | 'quality'> {
  const scale = SCALES[key.scale];
  // Some pentatonic degrees lack any contract triad. Try the next scale degree.
  for (let i = 0; i < scale.length; i++) {
    const root = pc(key.root + scale[(degree + i) % scale.length]!);
    for (const quality of [...colours, ...triads]) {
      if (CHORDS[quality].every(n => inScale(root + n, key.root, key.scale))) return { root, quality };
    }
  }
  throw new Error('The scale has no supported chord.');
}

export const tonicChord = (key: SongKey) => chordOn(key, 0, []);

export function composeProgression(opts: ProgressionOptions): ChordEvent[] {
  const style = STYLES[opts.style];
  const rng = new Rng(opts.seed).fork('progression');
  const degrees = rng.pick(style.cycles);
  const cycle = degrees.map(degree => chordOn(opts.key, degree, rng.next() < 0.6 ? [rng.pick(style.colours)] : []));
  const turn = rng.next() < style.turnaround || opts.borrowedChords;
  const pickup = opts.borrowedChords
    ? borrowedCadence(opts.key, rng)
    : chordOn(opts.key, rng.pick([1, 3, 4, 6]), []);
  const events: ChordEvent[] = [];
  for (let bar = 0; bar < opts.bars; bar++) {
    let chord = cycle[bar % cycle.length]!;
    if (opts.bars === 2 && bar === 1 && chord.root === cycle[0]!.root) {
      chord = cycle.find(c => c.root !== chord.root) ?? chord;
    }
    const split = turn && bar === opts.bars - 1 && (pickup.root !== chord.root || pickup.quality !== chord.quality);
    const len = split ? STEPS_PER_BAR / 2 : STEPS_PER_BAR;
    events.push({ at: bar * STEPS_PER_BAR, len, ...chord });
    if (split) events.push({ at: bar * STEPS_PER_BAR + len, len, ...pickup });
  }
  return events;
}

/** Minor subdominant or flat VI in major, major IV or the major dominant in minor. */
function borrowedCadence(key: SongKey, rng: Rng): Pick<ChordEvent, 'root' | 'quality'> {
  const choices = inScale(key.root + 4, key.root, key.scale)
    ? [{ root: pc(key.root + 5), quality: 'min' }, { root: pc(key.root + 8), quality: 'maj' }] as const
    : [{ root: pc(key.root + 5), quality: 'maj' }, { root: pc(key.root + 7), quality: 'dom7' }] as const;
  const chromatic = choices.filter(c => CHORDS[c.quality].some(n => !inScale(c.root + n, key.root, key.scale)));
  return rng.pick(chromatic.length ? chromatic : choices);
}

/** Empty harmony is legal in a hand-written section. Give its players a tonic. */
export function harmony(ctx: PartContext): ChordEvent[] {
  return ctx.chords.length ? ctx.chords : [{ at: 0, len: ctx.bars * STEPS_PER_BAR, ...tonicChord(ctx.key) }];
}

export function chordAt(chords: ChordEvent[], step: number): ChordEvent {
  for (let i = chords.length - 1; i > 0; i--) {
    if (chords[i]!.at <= step) return chords[i]!;
  }
  return chords[0]!;
}
