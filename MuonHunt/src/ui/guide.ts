// What to do next, in one sentence. Pure: the visitor's state in, words out.
import { SIGNAL_SIGMA, type GameStore } from '../contracts';

export interface Step {
  /** 1..4 along the way: place, count, read, answer */
  step: 1 | 2 | 3 | 4;
  text: string;
}

export interface GuideState {
  isLab: boolean;
  secrets: number;
  placed: number;
  maxDetectors: number;
  running: boolean;
  muons: number;
  claiming: boolean;
  finished: boolean;
  choose: boolean;
  /** the strongest smoothed excess or deficit, sigma */
  strongest: number;
  compact: boolean;
}

export function nextStep(s: GuideState): Step {
  if (s.finished) return { step: 4, text: 'The stone is open. Look around, then try the next one.' };
  if (s.claiming) return { step: 4, text: 'Move the marker onto your find, then dig.' };
  if (s.isLab && s.secrets === 0) {
    return { step: 1, text: 'Hide something first: press "Surprise me", or add a room yourself.' };
  }
  if (s.placed === 0) {
    return {
      step: 1,
      text: s.compact
        ? 'Place a telescope: tap a glowing ring, or use the Telescopes tab.'
        : 'Place a telescope: click a glowing ring, or pick a spot in the field book.',
    };
  }
  if (s.running) return { step: 2, text: 'Counting. Watch the picture sharpen out of the noise.' };
  if (s.muons === 0) return { step: 2, text: 'Count muons: try 1 day or 1 week.' };
  if (s.choose) {
    return { step: 3, text: 'Read the excess picture, then answer the question. Cyan: more muons than expected.' };
  }
  if (s.strongest >= SIGNAL_SIGMA) {
    return s.maxDetectors > 1 && s.placed < 2
      ? { step: 3, text: 'A signal. A second telescope elsewhere will tell you how far away it is.' }
      : { step: 3, text: 'A signal. Cyan is emptier, magenta denser. Mark where you think it is.' };
  }
  return { step: 3, text: 'Nothing clear yet. Count longer, or try another spot.' };
}

export function guideState(store: GameStore, compact: boolean): GuideState {
  const level = store.level.value;
  const exposure = store.exposure.value;
  const isLab = store.screen.value === 'lab';
  return {
    isLab,
    secrets: store.lab.value.secrets.length,
    placed: store.placements.value.length,
    maxDetectors: level?.maxDetectors ?? 1,
    running: store.running.value,
    muons: exposure?.muons ?? 0,
    claiming: store.claim.value !== null && store.result.value === null,
    // a lab with its rooms on show also has `revealed`, so only a level counts as finished here
    finished: !isLab && store.revealed.value !== null,
    choose: level?.answer.kind === 'choose',
    strongest: Math.max(0, ...(exposure?.peaks.map((p) => p.sigma) ?? [])),
    compact,
  };
}
