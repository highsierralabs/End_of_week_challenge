/**
 * Single-part editing uses the same players as arrangement. Variations operate
 * on the supplied performance so a visitor's hand-written pattern survives.
 */
import { DRUM_LANES, TICKS_PER_BAR, TICKS_PER_BEAT, TICKS_PER_STEP, type ChordEvent, type Note, type TrackRole } from '../contracts';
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

const registers: Record<TrackRole, readonly [number, number]> = {
  drums: [0, DRUM_LANES.length - 1], bass: [28, 52], lead: [60, 88], pad: [50, 83],
  arp: [52, 76], keys: [52, 76], chords: [52, 76], fx: [52, 76],
};

/** A hand-edited clip can have crossing releases, or a new key or role since it was written. */
function fitVariation(role: TrackRole, input: Note[], length: number, chords: ChordEvent[], scale: number[]) {
  const mono = role === 'bass' || role === 'lead';
  const ordered = input.filter(n => n.t >= 0 && n.t < length).sort((a, b) =>
    a.t - b.t || (role === 'lead' ? b.p - a.p : role === 'bass' ? a.p - b.p : 0));
  const notes = mono ? ordered.filter((n, i) => n.t !== ordered[i - 1]?.t) : ordered;
  return notes.map((n, i) => {
    const chord = chordAt(chords, n.t / TICKS_PER_STEP);
    const tones = chordPcs(chord);
    const allowed = scale.includes(n.p % 12) || tones.includes(n.p % 12) ? [n.p % 12] : tones;
    const range = registers[role];
    const p = role === 'drums' ? clamp(n.p, ...range) : nearest(n.p, allowed, ...range);
    let release = mono ? notes[i + 1]?.t ?? length : length;
    if (role !== 'drums' && !scale.includes(p % 12)) release = Math.min(release, (chord.at + chord.len) * TICKS_PER_STEP);
    return { ...n, p, d: clamp(n.d, 1, release - n.t) };
  });
}

export function varyPart(role: TrackRole, input: Note[], ctx: PartContext & { amount: number }): Note[] {
  const amount = clamp(ctx.amount, 0, 1);
  if (amount === 0) return input.map(n => ({ ...n }));
  const rng = new Rng(ctx.seed).fork('variation/' + role);
  const chords = harmony(ctx);
  const scale = scalePcs(ctx.key);
  const notes = fitVariation(role, input, ctx.bars * TICKS_PER_BAR, chords, scale);
  const changed: Note[] = [];
  const direction = rng.pick([-1, 1]);
  const featured = notes.length ? rng.pick(notes).t % (2 * TICKS_PER_BAR) : -1;
  for (let i = 0; i < notes.length;) {
    const first = notes[i]!;
    let end = i + 1;
    while (end < notes.length && notes[end]!.t === first.t) end++;
    // An edit belongs to a position in the two-bar cell. Each return gets the same inflection.
    const position = first.t % (2 * TICKS_PER_BAR);
    const cell = rng.fork(String(position));
    const edit = cell.next() < amount || position === featured;
    const strong = first.t % (2 * TICKS_PER_BEAT) === 0;
    const chord = chordAt(chords, first.t / TICKS_PER_STEP);
    const tones = chordPcs(chord);
    const shift = position < TICKS_PER_BAR ? direction : -direction;
    const accent = (strong ? 1 : shift) * cell.int(5, 12);
    const poly = role === 'chords' || role === 'pad' || role === 'arp' || role === 'keys';
    const pitches = notes.slice(i, end).map(n => n.p);
    if (edit && poly && pitches.length > 1 && cell.next() < 0.65) {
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
        const anchor = strong || n.t === notes[0]!.t;
        const allowed = anchor ? (role === 'bass' ? [chord.root, tones[2]!] : tones) : scale;
        const lastLead = role === 'lead' && end === notes.length;
        p = nearest(p + (anchor ? 0 : shift * cell.int(1, 3)), lastLead ? tones : allowed,
          role === 'bass' ? 28 : 60, role === 'bass' ? 52 : 88);
        d = Math.max(1, Math.round(n.d * (strong ? 0.92 : 0.75)));
      } else if (role === 'drums' && n.p === DRUM_LANES.indexOf('hatClosed')
        && n.t % TICKS_PER_BEAT !== 0 && cell.next() < 0.33 && !pitches.includes(DRUM_LANES.indexOf('hatOpen'))) {
        p = DRUM_LANES.indexOf('hatOpen');
      } else if (role === 'chords' || role === 'keys') {
        d = Math.max(1, Math.round(d * 0.85));
      }
      if (role !== 'drums' && !scale.includes(p % 12)) d = Math.min(d, (chord.at + chord.len) * TICKS_PER_STEP - n.t);
      changed.push({ t: n.t, d, p, v: clamp(n.v + (n.v + accent > 127 || n.v + accent < 1 ? -accent : accent), 1, 127) });
    }
    i = end;
  }
  return changed;
}
