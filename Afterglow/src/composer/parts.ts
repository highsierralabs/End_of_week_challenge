/**
 * Single-part editing uses the same players as arrangement. Variations operate
 * on the supplied performance so a visitor's hand-written pattern survives.
 */
import { DRUM_LANES, TICKS_PER_BEAT, TICKS_PER_STEP, type Note, type TrackRole } from '../contracts';
import { chordAt, chordPcs, clamp, harmony, nearest, scalePcs, type PartContext } from './harmony';
import { composeLead } from './lead';
import { composeBass, composeDrums } from './rhythm';
import { Rng } from './rng';
import { keyboardPart } from './voicing';

export function composePart(role: TrackRole, ctx: PartContext): Note[] {
  switch (role) {
    case 'drums': return composeDrums(ctx);
    case 'bass': return composeBass(ctx);
    case 'lead': return composeLead(ctx);
    default: return keyboardPart(ctx, role);
  }
}

export function varyPart(role: TrackRole, notes: Note[], ctx: PartContext & { amount: number }): Note[] {
  const rng = new Rng(ctx.seed).fork('variation/' + role);
  const chords = harmony(ctx);
  const scale = scalePcs(ctx.key);
  const amount = clamp(ctx.amount, 0, 1);
  const changed: Note[] = [];
  for (let i = 0; i < notes.length;) {
    const first = notes[i]!;
    let end = i + 1;
    while (end < notes.length && notes[end]!.t === first.t) end++;
    const edit = rng.next() < amount;
    const strong = first.t % (2 * TICKS_PER_BEAT) === 0;
    const chord = chordAt(chords, first.t / TICKS_PER_STEP);
    const tones = chordPcs(chord);
    const shift = rng.pick([-1, 1]);
    const accent = (strong ? 1 : shift) * rng.int(5, 12);
    const poly = role === 'chords' || role === 'pad' || role === 'arp' || role === 'keys';
    const pitches = notes.slice(i, end).map(n => n.p);
    if (edit && poly && pitches.length > 1 && rng.next() < 0.55) {
      // Open or invert one voice without doubling a pitch already held here.
      const from = shift > 0 ? Math.min(...pitches) : Math.max(...pitches);
      const to = from + shift * 12;
      if (to >= (role === 'pad' ? 50 : 52) && to <= (role === 'pad' ? 83 : 76) && !pitches.includes(to)) {
        pitches[pitches.indexOf(from)] = to;
      }
    }
    for (let j = i; j < end; j++) {
      const n = notes[j]!;
      if (!edit) {
        changed.push({ ...n });
        continue;
      }
      let p = pitches[j - i]!;
      let d = n.d;
      if (role === 'bass' || role === 'lead') {
        const allowed = strong ? (role === 'bass' ? [chord.root, tones[2]!] : tones) : scale;
        const lastLead = role === 'lead' && end === notes.length;
        p = nearest(p + (strong ? 0 : shift * rng.int(2, 5)), lastLead ? tones : allowed,
          role === 'bass' ? 28 : 60, role === 'bass' ? 52 : 88);
        d = Math.max(1, Math.round(n.d * (strong ? 0.92 : 0.75)));
      } else if (role === 'drums' && n.p === DRUM_LANES.indexOf('hatClosed')
        && n.t % TICKS_PER_BEAT !== 0 && rng.next() < 0.33 && !pitches.includes(DRUM_LANES.indexOf('hatOpen'))) {
        p = DRUM_LANES.indexOf('hatOpen');
      } else if (role === 'chords' || role === 'keys') {
        d = Math.max(1, Math.round(d * 0.85));
      }
      if (role !== 'drums' && !scale.includes(p % 12) && !tones.includes(p % 12)) {
        p = nearest(p, tones, role === 'pad' ? 50 : 52, role === 'pad' ? 83 : 76);
      }
      changed.push({ t: n.t, d, p, v: clamp(n.v + (n.v + accent > 127 || n.v + accent < 1 ? -accent : accent), 1, 127) });
    }
    i = end;
  }
  return changed;
}
