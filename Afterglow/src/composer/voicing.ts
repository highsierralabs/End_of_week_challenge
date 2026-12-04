/**
 * Score legal inversions against the previous voicing, matching outer voices
 * even when a chord gains a seventh. Pads also consider spreading an inner voice.
 */
import { TICKS_PER_STEP, STEPS_PER_BAR, type ArpSettings, type Note } from '../contracts';
import { chordPcs, harmony, type PartContext } from './harmony';
import { Rng } from './rng';
import { STYLES } from './styles';

function voice(classes: number[], previous: number[], wide: boolean, centre: number, topTarget?: number, spread = wide): number[] {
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
    if (spread) shapes.push(closed.map((p, i) => i === 1 ? p + 12 : p).sort((a, b) => a - b));
    for (const pitches of shapes) {
      const top = pitches[pitches.length - 1]!;
      if (top > hi) continue;
      let score = Math.abs((top + bottom) / 2 - centre) * (previous.length ? 0.24 : 1);
      if (spread) score += Math.max(0, 14 - (top - bottom)) * 2;
      if (topTarget !== undefined) score += Math.abs(top - topTarget) * 7;
      for (let i = 0; i < pitches.length && previous.length; i++) {
        const before = previous[Math.round(i * (previous.length - 1) / (pitches.length - 1))]!;
        score += Math.abs(pitches[i]! - before) * (wide && i === pitches.length - 1 ? 2 : 1);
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
  const patterns = {
    pulse: [[2, 6, 10, 14], [2, 6, 11, 14], [0, 6, 10]],
    hold: [[0, 10], [2, 12], [0, 6, 14]],
    stab: [[0, 6, 12], [0, 7, 10], [2, 5, 12, 15]],
  };
  const rhythm = rng.pick(patterns[style.comp]);
  const topArc = rng.pick([[-2, 1, 5, 1], [4, 1, -3, 1]]);
  const spread = wide || role === 'arp' && style.arp.octaves === 1 && rng.next() < 0.65;
  const notes: Note[] = [];
  let previous: number[] = [];
  for (const chord of harmony(ctx)) {
    const start = chord.at;
    const end = Math.min(start + chord.len, ctx.bars * STEPS_PER_BAR);
    const bar = Math.floor(start / STEPS_PER_BAR);
    const topTarget = wide ? centre + 8 + topArc[bar % 4]! : undefined;
    previous = voice(chordPcs(chord), previous, wide, centre, topTarget, spread);
    for (let step = start; step < end; step++) {
      const local = step % STEPS_PER_BAR;
      if (hold && step !== start) continue;
      if (!hold && role === 'fx' && (local !== 14 || Math.floor(step / 16) % 2 === 0)) continue;
      const anticipate = bar % 2 === 1 && ctx.energy >= 0.65 && local === 14;
      if (!hold && role !== 'fx' && !rhythm.includes(local) && !anticipate) continue;
      if (!hold && ctx.energy < 0.5 && local > 3 && local < 10) continue;
      const next = rhythm.find(s => s > local) ?? STEPS_PER_BAR;
      const gate = style.comp === 'hold' ? 5 : style.comp === 'pulse' ? 2 : 3;
      const lift = bar % 2 === 1 && ctx.energy >= 0.65 && local < 14 ? 14 : STEPS_PER_BAR;
      const length = hold ? end - step : Math.min(end - step, Math.min(next, lift) - local, gate);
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
