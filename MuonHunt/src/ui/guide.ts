// What to do next, in one sentence. Pure: the visitor's state in, words out.
import { SIGNAL_SIGMA, type GameStore } from '../contracts';
import { SIZE_ORDER } from '../game/limits';

const days = (n: number): string => `${n} detector-day${n === 1 ? '' : 's'}`;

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
  /** the level's par and the detector-days spent so far (par 0: no par) */
  par: number;
  spent: number;
  /** the sky's weather is replayed and the visitor has the pressure correction switched off */
  weatherUncorrected: boolean;
  /** a telescope on a pad could be swapped for a bigger one the level allows */
  canGrow: boolean;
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
  if (s.muons === 0) {
    if (s.par <= 0) return { step: 2, text: 'Count muons: try 1 day or 1 week.' };
    // a week costs seven detector-days per telescope: say which button fits the par
    const week = s.par - s.spent >= 7 * s.placed;
    return {
      step: 2,
      text: week
        ? `Count muons: try 1 week. Par is ${days(s.par)} (one per telescope per day).`
        : `Count muons: try 1 day first. Par is ${days(s.par)} (one per telescope per day).`,
    };
  }
  if (s.choose) {
    return { step: 3, text: 'Read the excess picture, then answer the question. Cyan: more muons than expected.' };
  }
  if (s.strongest >= SIGNAL_SIGMA && s.weatherUncorrected) {
    return {
      step: 3,
      text: 'A signal, but air pressure can fake one. Switch on "Correct for air pressure" and look again.',
    };
  }
  if (s.strongest >= SIGNAL_SIGMA) {
    return s.maxDetectors > 1 && s.placed < 2
      ? { step: 3, text: 'A signal. A second telescope elsewhere will tell you how far away it is.' }
      : { step: 3, text: 'A signal. Cyan is emptier, magenta denser. Mark where you think it is.' };
  }
  // Nothing stands out. Counting longer only helps if the telescope can see the target at all, so
  // the suggestion to move or enlarge it never goes away; past twice par it leads.
  const bigger = s.canGrow ? ' or a bigger telescope' : '';
  const spent = Math.round(s.spent);
  if (s.par > 0 && s.spent >= 2 * s.par) {
    return {
      step: 3,
      text: `Still nothing after ${days(spent)}. Some spots cannot see the target: try another spot${bigger}.`,
    };
  }
  if (s.par > 0 && s.spent > s.par) {
    return {
      step: 3,
      text: `Nothing clear yet, and par is used up. Two stars are still possible: count more, or try another spot${bigger}.`,
    };
  }
  if (s.par > 0) {
    const left = Math.round(s.par - s.spent);
    const note = left > 0 ? `${days(left)} left to par` : 'at par now: more counting costs the third star';
    return { step: 3, text: `Nothing clear yet. Count more (${note}), or try another spot${bigger}.` };
  }
  return { step: 3, text: `Nothing clear yet. Count more, or try another spot${bigger}.` };
}

function canGrow(store: GameStore): boolean {
  const level = store.level.value;
  if (!level) return false;
  const allowed = SIZE_ORDER.filter((s) => level.sizes.includes(s));
  const biggest = allowed.length - 1;
  return store.placements.value.some((p) => allowed.indexOf(p.size) < biggest);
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
    par: level?.parDetectorDays ?? 0,
    spent: exposure?.detectorDays ?? 0,
    weatherUncorrected: !!level && !isLab && level.weather && level.barometer.toggle && !store.view.value.barometer,
    canGrow: canGrow(store),
  };
}
