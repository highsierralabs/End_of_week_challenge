// Claim judging, as src/contracts/level.ts documents it. Pure: no DOM, no clocks.
import type { Body, Claim, ClaimSign, LevelDef, LevelResult, Vec3 } from '../contracts';
import { distance, distanceToShape, shapeCentre } from '../geometry';

export interface JudgeInput {
  level: LevelDef;
  claim: Claim;
  /** detector-days spent in this attempt */
  detectorDays: number;
  /** the confidence of a marker claim given the data, if it was computed */
  claimSigma: number | null;
  /** the most stars this attempt can earn (2 after a wrong claim on this level) */
  ceiling: 2 | 3;
}

const metres = (m: number): string => `${m < 10 ? m.toFixed(1) : Math.round(m).toString()} m`;

/** "0.4 m from the middle", or "on the middle" when the marker could not be closer. */
const fromMiddle = (m: number): string => (m < 0.05 ? 'right on the middle' : `${metres(m)} from the middle`);

const signWords = (sign: ClaimSign): string => (sign === 'void' ? 'empty space' : 'something denser');

/** One star for right, two for right and precise, three for right, precise and at or under par. */
export function starsFor(
  correct: boolean,
  precise: boolean,
  detectorDays: number,
  par: number,
  ceiling: 2 | 3,
): 0 | 1 | 2 | 3 {
  if (!correct) return 0;
  const raw = !precise ? 1 : detectorDays <= par ? 3 : 2;
  return Math.min(raw, ceiling) as 0 | 1 | 2 | 3;
}

interface Verdict { correct: boolean; precise: boolean; distanceM: number | null; message: string }

function judgeAnswer(level: LevelDef, claim: Claim): Verdict {
  const answer = level.answer;
  const miss = (message: string, distanceM: number | null = null): Verdict =>
    ({ correct: false, precise: false, distanceM, message });

  if (answer.kind === 'nothing') {
    if (claim.kind === 'nothing') {
      return { correct: true, precise: true, distanceM: null, message: 'Right. There is nothing hidden there.' };
    }
    return miss('There was nothing to find. Check whether the pattern could be weather or chance.');
  }

  if (answer.kind === 'choose') {
    if (claim.kind !== 'choice') return miss('This one is answered by picking a statement.');
    const label = answer.options.find((o) => o.id === answer.correct)?.label ?? '';
    if (claim.optionId === answer.correct) {
      return { correct: true, precise: true, distanceM: null, message: `Right: ${label}` };
    }
    return miss(`Not that. The answer was: ${label}`);
  }

  const target = level.secrets.find((b) => b.id === answer.targetId);
  if (!target) return miss('This level has no target to compare with.');
  if (claim.kind === 'nothing') return miss('There was something there after all.');
  if (claim.kind !== 'sphere') return miss('This one is answered with a marker.');

  const distanceM = distance(claim.center, shapeCentre(target.shape));
  const fromSurface = distanceToShape(claim.center, target.shape);
  const near = fromSurface <= answer.toleranceM;
  if (!near) {
    return miss(`Not there. The middle of the target is ${metres(distanceM)} from your marker.`, distanceM);
  }
  if (claim.sign !== answer.sign) {
    return miss(`Right place, wrong kind: it is ${signWords(answer.sign)}, not ${signWords(claim.sign)}.`, distanceM);
  }
  const precise = distanceM <= answer.preciseM;
  return {
    correct: true,
    precise,
    distanceM,
    message: precise
      ? `Found it, and precisely: your marker is ${fromMiddle(distanceM)}.`
      : `Found it. Your marker is ${fromMiddle(distanceM)}; within ${metres(answer.preciseM)} counts as precise.`,
  };
}

export function judge(input: JudgeInput): LevelResult {
  const { level, claim, detectorDays, claimSigma, ceiling } = input;
  const v = judgeAnswer(level, claim);
  const stars = starsFor(v.correct, v.precise, detectorDays, level.parDetectorDays, ceiling);
  let message = v.message;
  const uncapped = starsFor(v.correct, v.precise, detectorDays, level.parDetectorDays, 3);
  if (stars < uncapped) message += ' An earlier wrong claim caps this level at two stars.';
  // say the price of a wrong claim when it is paid (levels that keep stars)
  if (!v.correct && ceiling === 3) message += ' From now on this level tops out at two stars.';
  return {
    correct: v.correct,
    precise: v.precise,
    stars,
    distanceM: v.distanceM,
    detectorDays,
    parDetectorDays: level.parDetectorDays,
    claimSigma,
    message,
  };
}

/** What a lab body is, in claim terms. The lab hides only air (rooms) and dense blocks. */
export const signOfBody = (body: Body): ClaimSign => (body.material === 'air' ? 'void' : 'dense');

/** The lab: a marker is right when it is within tolerance of any hidden body of the same kind;
 *  "nothing" is right when nothing is hidden. No stars. */
export function judgeLab(
  secrets: Body[],
  claim: Claim,
  toleranceM: number,
  detectorDays: number,
  claimSigma: number | null,
): LevelResult {
  const base = { stars: 0 as const, detectorDays, parDetectorDays: 0, claimSigma };
  if (claim.kind !== 'sphere') {
    const correct = claim.kind === 'nothing' && secrets.length === 0;
    return {
      ...base,
      correct,
      precise: correct,
      distanceM: null,
      message: correct ? 'Right. Nothing is hidden.' : 'Something is hidden there after all.',
    };
  }
  if (secrets.length === 0) {
    return { ...base, correct: false, precise: false, distanceM: null, message: 'Nothing is hidden in this lab yet.' };
  }
  const ranked = secrets
    .map((b) => ({
      body: b,
      surface: distanceToShape(claim.center, b.shape),
      centre: distance(claim.center, shapeCentre(b.shape)),
    }))
    .sort((a, b) => a.surface - b.surface || a.centre - b.centre);
  const hit = ranked.find((r) => r.surface <= toleranceM && signOfBody(r.body) === claim.sign);
  if (hit) {
    return {
      ...base,
      correct: true,
      precise: hit.centre <= toleranceM,
      distanceM: hit.centre,
      message: `Found it. Your marker is ${fromMiddle(hit.centre)}.`,
    };
  }
  const nearest = ranked[0]!;
  const wrongKind = nearest.surface <= toleranceM;
  return {
    ...base,
    correct: false,
    precise: false,
    distanceM: nearest.centre,
    message: wrongKind
      ? `Right place, wrong kind: it is ${signWords(signOfBody(nearest.body))}.`
      : `Not there. The nearest hidden thing is ${metres(nearest.centre)} away.`,
  };
}

export const midpoint = (min: Vec3, max: Vec3): Vec3 => [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
