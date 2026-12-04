/**
 * A hook has an attack, an answering peak and a space to breathe. Its rhythm
 * and contour are sampled once, then the anchors are harmonized at each return.
 */
import { STEPS_PER_BAR, TICKS_PER_STEP, type Note } from '../contracts';
import { chordAt, chordPcs, harmony, nearest, scalePcs, type PartContext } from './harmony';
import { Rng } from './rng';
import { STYLES } from './styles';

export function composeLead(ctx: PartContext & { motifSeed?: number }): Note[] {
  const motif = new Rng(ctx.motifSeed ?? ctx.seed).fork('lead motif/' + ctx.style);
  const touch = new Rng(ctx.seed).fork('lead touch');
  const style = STYLES[ctx.style];
  const chords = harmony(ctx);
  const scale = scalePcs(ctx.key);
  const centre = style.leadCentre + motif.int(-3, 3);
  const leap = motif.pick([-5, -3, 4, 7]);
  const pickup = motif.pick([5, 6, 7]);
  const attack = motif.pick([0, 0, 2]);
  const extra = motif.next() < style.leadDensity * (0.5 + ctx.energy / 2);
  const tail = motif.pick([11, 12, 14]);
  const spacious = style.bass === 'sustain';
  const call = [attack, ...(!spacious || extra ? [pickup] : []), 8, ...(!spacious && extra ? [tail] : [])];
  const reply = [0, ...(!spacious && extra ? [3] : []), 8, tail];
  const sequence = motif.pick([3, 5, -3]);
  // Keep the identifying attack and beat three when the second phrase changes rhythm.
  const echo = call.map(step => step === pickup ? pickup - 2 : step === tail ? tail - 1 : step);
  const resolution = reply.filter(step => step !== tail);
  const notes: Note[] = [];
  for (let bar = 0; bar < ctx.bars; bar++) {
    const answering = bar % 2 === 1;
    const cadence = bar % 4 === 3 || bar === ctx.bars - 1;
    const phraseBar = bar % 8;
    const shape = cadence && answering ? resolution : answering ? reply : phraseBar >= 4 ? echo : call;
    const lift = [0, 0, 2, 0, sequence, sequence, 2, -2][phraseBar]!;
    let last = centre;
    for (let i = 0; i < shape.length; i++) {
      const step = shape[i]!;
      const time = bar * STEPS_PER_BAR + step;
      const chord = chordAt(chords, time);
      const tones = chordPcs(chord);
      const final = cadence && i === shape.length - 1;
      let target = centre + lift + (answering ? leap : 0);
      if (step === 8) target += answering ? -leap : leap;
      let pitch: number;
      if (final) {
        pitch = nearest(centre - 2, [chord.root, tones[2]!], 60, 88);
      } else if (i === 0 || step === 8) {
        pitch = nearest(target, tones, 60, 88);
      } else {
        const direction = (step < 8 ? leap : -leap) * (answering ? -1 : 1);
        pitch = nearest(last + Math.sign(direction), scale.filter(c => c !== last % 12), 60, 88);
      }
      const gap = Math.min((shape[i + 1] ?? STEPS_PER_BAR) - step, chord.at + chord.len - time);
      const length = Math.min(gap * TICKS_PER_STEP, final ? 30 : step === 8 ? 22 : i === 0 ? (spacious ? 29 : 18) : 8);
      notes.push({ t: time * TICKS_PER_STEP, d: length, p: pitch,
        v: (final ? 98 : i === 0 || step === 8 ? 103 : 84) + touch.int(-4, 4) });
      last = pitch;
    }
  }
  return notes;
}
