/**
 * Score legal inversions against the previous voicing, matching outer voices
 * even when a chord gains a seventh. Pads also consider spreading an inner voice.
 */
import { TICKS_PER_STEP, STEPS_PER_BAR, type ArpSettings, type Note } from '../contracts';
import { chordPcs, harmony, type PartContext } from './harmony';
import { Rng } from './rng';
import { STYLES } from './styles';

function voice(classes: number[], previous: number[], wide: boolean, centre: number): number[] {
  const pcs = classes.sort((a, b) => a - b);
  let best: number[] = [];
  let cost = Infinity;
  const lo = wide ? 50 : 52;
  const hi = wide ? 83 : 76;
  for (let bottom = lo; bottom <= hi; bottom++) {
    const index = pcs.indexOf(bottom % 12);
    if (index === -1) continue;
    const closed = pcs.map((_, i) => bottom + (pcs[(i + index) % pcs.length]! - bottom % 12 + 12) % 12);
    const shapes = [closed];
    if (wide) shapes.push(closed.map((p, i) => i === 1 ? p + 12 : p).sort((a, b) => a - b));
    for (const pitches of shapes) {
      const top = pitches[pitches.length - 1]!;
      if (top > hi) continue;
      let score = Math.abs((top + bottom) / 2 - centre) * (previous.length ? 0.24 : 1);
      if (wide) score += Math.max(0, 14 - (top - bottom)) * 2;
      for (let i = 0; i < pitches.length && previous.length; i++) {
        const before = previous[Math.round(i * (previous.length - 1) / (pitches.length - 1))]!;
        score += Math.abs(pitches[i]! - before) * (wide && i === pitches.length - 1 ? 3 : 1);
      }
      if (score < cost) {
        best = pitches;
        cost = score;
      }
    }
  }
  return best;
}

type KeyboardRole = 'chords' | 'arp' | 'pad' | 'keys' | 'fx';

export function keyboardPart(ctx: PartContext, role: KeyboardRole): Note[] {
  const rng = new Rng(ctx.seed).fork(role);
  const style = STYLES[ctx.style];
  const wide = role === 'pad';
  const centre = (wide ? 68 : role === 'arp' ? 60 : 64) + rng.int(-2, 2);
  const hold = wide || role === 'arp' || (role === 'chords' && style.comp === 'hold');
  const rhythm = style.comp === 'pulse' ? [2, 6, 10, 14] : rng.pick([[0, 6, 12], [0, 7, 10]]);
  const notes: Note[] = [];
  let previous: number[] = [];
  for (const chord of harmony(ctx)) {
    const start = chord.at;
    const end = Math.min(start + chord.len, ctx.bars * STEPS_PER_BAR);
    previous = voice(chordPcs(chord), previous, wide, centre);
    for (let step = start; step < end; step++) {
      const local = step % STEPS_PER_BAR;
      if (hold && step !== start) continue;
      if (!hold && role === 'fx' && (local !== 14 || Math.floor(step / 16) % 2 === 0)) continue;
      if (!hold && role !== 'fx' && !rhythm.includes(local)) continue;
      if (!hold && ctx.energy < 0.5 && local > 3 && local < 10) continue;
      const length = hold ? end - step : Math.min(end - step, style.comp === 'pulse' ? 2 : 3);
      const pitches = role === 'fx' ? previous.slice(-1) : role === 'keys' ? previous.slice(-3) : previous;
      const accent = wide ? 55 : role === 'arp' ? 79 : step % 8 < 4 ? 87 : 76;
      for (const p of pitches) notes.push({ t: step * TICKS_PER_STEP, d: length * TICKS_PER_STEP, p,
        v: accent + rng.int(-3, 3) + (p === pitches[pitches.length - 1] ? 3 : 0) });
    }
  }
  return notes;
}

export const composeChords = (ctx: PartContext): Note[] => keyboardPart(ctx, 'chords');
export const composePad = (ctx: PartContext): Note[] => keyboardPart(ctx, 'pad');
export const composeArp = (ctx: PartContext): { notes: Note[]; arp: ArpSettings } => ({
  notes: keyboardPart(ctx, 'arp'), arp: { ...STYLES[ctx.style].arp },
});
