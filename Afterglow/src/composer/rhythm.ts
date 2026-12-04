/**
 * Kick and bass consult the same kick pattern. Ghost strokes and fill
 * orchestration live on separate streams so a fill leaves the earlier bars intact.
 */
import { DRUM_LANES, STEPS_PER_BAR, TICKS_PER_STEP, type DrumLane, type Note } from '../contracts';
import { chordAt, clamp, harmony, nearest, pc, scalePcs, type PartContext } from './harmony';
import { Rng } from './rng';
import { STYLES, type StyleId } from './styles';

type Groove = 'motor' | 'half' | 'toms' | 'claps';
const grooves: Record<StyleId, Groove[]> = {
  outrun: ['motor', 'motor', 'toms', 'claps'],
  dreamwave: ['claps', 'half', 'half', 'toms'],
  darksynth: ['toms', 'toms', 'half', 'motor'],
  nightdrive: ['claps', 'claps', 'toms', 'half'],
  arcade: ['motor', 'motor', 'claps', 'toms'],
};

function kickSteps(ctx: PartContext, bar: number, groove: Groove): number[] {
  const answer = bar % 4 >= 2;
  let steps: number[];
  switch (groove) {
    case 'half': steps = answer ? [0, 7, 10] : [0, 10]; break;
    case 'toms': steps = answer ? [0, 3, 8, 14] : [0, 6, 8]; break;
    default: steps = STYLES[ctx.style].kicks[Number(answer)]!;
  }
  return steps.filter(step => step === 0 || step === 8 || ctx.energy >= (step % 4 === 0 ? 0.28 : 0.45));
}

export function composeDrums(ctx: PartContext & { fill?: boolean }): Note[] {
  const notes: Note[] = [];
  const style = STYLES[ctx.style];
  const rng = new Rng(ctx.seed).fork('drums');
  const groove = new Rng(ctx.seed).fork('groove').pick(grooves[ctx.style]);
  const ending = rng.fork('ending').pick(['roll', 'run', 'stop'] as const);
  const open = rng.pick([6, 10, 14]);
  for (let bar = 0; bar < ctx.bars; bar++) {
    const start = bar * STEPS_PER_BAR;
    const fill = ctx.fill && bar === ctx.bars - 1;
    const stroke = (lane: DrumLane, step: number, accent: number) => {
      notes.push({ t: (start + step) * TICKS_PER_STEP, d: TICKS_PER_STEP, p: DRUM_LANES.indexOf(lane),
        v: clamp(accent + rng.int(-3, 3), 1, 127) });
    };
    const cutoff = fill ? (ending === 'stop' ? 8 : 12) : STEPS_PER_BAR;
    for (const step of kickSteps(ctx, bar, groove)) {
      if (step < cutoff) stroke('kick', step, step % 8 === 0 ? 119 : 103);
    }
    for (const step of [4, 12]) {
      if (step >= cutoff || ctx.energy < (step === 4 ? 0.4 : 0.22)) continue;
      stroke(style.backbeat, step, groove === 'half' ? 62 : 115);
      if (groove === 'claps' && ctx.energy >= 0.5) stroke(style.backbeat === 'snare' ? 'clap' : 'snare', step, 91);
    }
    if (groove === 'half' && cutoff > 8) stroke('snare', 8, 121);
    if (groove === 'toms' && ctx.energy >= 0.4) {
      stroke('tomMid', bar % 2 ? 5 : 3, 82);
      if (cutoff > 11) stroke('tomLow', 11, 96);
    }
    if (ctx.energy >= 0.72 && bar % 2 === 1) stroke('rim', 7, 61);

    const spacing = ctx.energy < 0.28 ? 8 : ctx.energy < 0.52 ? 4 : 2;
    for (let step = 0; step < cutoff; step += spacing) {
      const isOpen = ctx.energy >= 0.6 && step === open && bar % 2 === 1;
      stroke(isOpen ? 'hatOpen' : 'hatClosed', step, step % 4 === 0 ? 91 : 72);
      if (ctx.energy > 0.83 && (groove === 'motor' ? step % 4 === 2 || bar % 2 === 1 : step === 6)) {
        stroke('hatClosed', step + 1, 57);
      }
    }
    if (fill) {
      if (ending === 'stop') {
        stroke('kick', 8, 116);
        stroke('tomLow', 8, 98);
        stroke('crash', 8, 111);
      } else {
        stroke('crash', 0, 106);
        if (ending === 'roll') {
          stroke('tomLow', 12, 94);
          for (let step = 12; step < 16; step++) stroke('snare', step, 77 + (step - 12) * 12);
        } else {
          stroke('tomHigh', 12, 89);
          stroke('tomMid', 14, 96);
          stroke('tomLow', 15, 112);
        }
      }
    }
  }
  return notes.sort((a, b) => a.t - b.t || a.p - b.p);
}

const bassRhythms = {
  octaves: [0, 2, 4, 6, 8, 10, 12, 14],
  sustain: [0, 8],
  pedal: [0, 3, 6, 8, 11, 14],
  syncopated: [0, 3, 6, 8, 11, 14],
  eighths: [0, 2, 4, 6, 8, 10, 12, 14],
  displaced: [0, 2, 5, 8, 10, 13],
  answer: [0, 8],
};

export function composeBass(ctx: PartContext): Note[] {
  const rng = new Rng(ctx.seed).fork('bass');
  const chords = harmony(ctx);
  const scale = scalePcs(ctx.key);
  const home = STYLES[ctx.style].bass;
  const choices = home === 'octaves' ? [home, 'displaced'] as const
    : [home, home, 'answer', home === 'sustain' || ctx.energy < 0.5 ? 'sustain' : 'displaced'] as const;
  const feel = rng.pick(choices);
  const groove = new Rng(ctx.seed).fork('groove').pick(grooves[ctx.style]);
  const centre = rng.int(34, 39);
  const roots = new Map<typeof chords[number], number>();
  let previous = centre;
  for (const chord of chords) {
    previous = nearest(0.65 * previous + 0.35 * centre, [chord.root], 28, 45);
    roots.set(chord, previous);
  }
  const fillStep = rng.pick([14, 15]);
  const steps = new Set<number>();
  const end = ctx.bars * STEPS_PER_BAR;
  for (let bar = 0; bar < ctx.bars; bar++) {
    const start = bar * STEPS_PER_BAR;
    for (const step of bassRhythms[feel]) {
      if (ctx.energy >= 0.5 || step % 4 === 0 || step === 6) steps.add(start + step);
    }
    for (const step of kickSteps(ctx, bar, groove)) {
      steps.add(start + step);
      if (feel === 'answer' && step + 3 < 16 && ctx.energy >= 0.4) steps.add(start + step + 3);
    }
    if (ctx.energy >= 0.4 && bar % 2 === 1 && feel !== 'sustain') steps.add(start + fillStep);
  }
  for (const chord of chords) {
    steps.add(chord.at);
    const preceding = chordAt(chords, chord.at - 1);
    if (ctx.energy >= 0.5 && chord.at >= 2 && chord.root !== preceding.root) {
      steps.add(chord.at - 2);
      if (chord.at >= 4 && chord.at % 32 === 0 && feel !== 'sustain') steps.add(chord.at - 4);
    }
  }
  const onsets = [...steps].filter(s => s >= 0 && s < end).sort((a, b) => a - b);
  return onsets.map((step, i) => {
    const chord = chordAt(chords, step);
    const root = roots.get(chord)!;
    const octave = root <= 40 ? root + 12 : root - 12;
    const beat = step % 16;
    const nextChord = chordAt(chords, (step + 2) % end);
    const fifth = pc(chord.root + (chord.quality === 'dim' ? 6 : chord.quality === 'aug' ? 8 : 7));
    let pitch = root;
    if (beat % 8 !== 0 && step !== chord.at) {
      const nextStep = onsets[i + 1] ?? end;
      if (nextChord.root !== chord.root && chordAt(chords, nextStep % end).root === nextChord.root) {
        const destination = roots.get(nextChord)!;
        pitch = nearest(destination + (root > destination ? 1 : -1), scale.filter(n => n !== nextChord.root), 28, 52);
      } else if ((feel === 'displaced' && [2, 5, 10, 13].includes(beat)) || (feel === 'octaves' && beat % 4 === 2)) {
        pitch = octave;
      } else if (beat === 12 && ctx.energy >= 0.5 && chordAt(chords, (step + 4) % end).root !== chord.root) {
        const destination = roots.get(chordAt(chords, (step + 4) % end))!;
        pitch = nearest(destination + (root > destination ? 4 : -4), scale, 28, 52);
      } else if (feel === 'answer' && beat % 4 === 3) {
        pitch = nearest(root + 6, [fifth], 28, 52);
      } else if ((beat === 6 || beat === 11 || beat === 12) && feel !== 'pedal') {
        pitch = nearest(root + 6, [fifth], 28, 52);
      } else if (feel === 'pedal' && beat === 11) {
        pitch = octave;
      }
    }
    const available = ((onsets[i + 1] ?? end) - step) * TICKS_PER_STEP;
    const gate = feel === 'sustain' ? 0.94 : feel === 'pedal' ? 0.52 : 0.76;
    return { t: step * TICKS_PER_STEP, d: Math.max(1, Math.round(available * gate)), p: pitch,
      v: (beat % 8 === 0 ? 109 : beat % 4 === 0 ? 96 : 85) + rng.int(-4, 4) };
  });
}
