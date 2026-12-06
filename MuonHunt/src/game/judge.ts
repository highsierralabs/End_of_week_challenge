// Claim judging, as src/contracts/level.ts documents it. Pure: no DOM, no clocks.
import { SIGNAL_SIGMA, type Body, type Claim, type ClaimSign, type LevelDef, type LevelResult, type Vec3 } from '../contracts';
import { distance } from '../geometry';
import { effectivePart } from './effective';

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

/** Distances come out of floating-point arithmetic: a marker the claim slider put exactly on a
 *  limit can measure 1.5000000000000004 m against 1.5 m. A limit is inclusive and is met within a
 *  millionth of itself (and a nanometer, for a limit of nothing). */
export const within = (value: number, limit: number): boolean => value <= limit * (1 + 1e-6) + 1e-9;

/** A distance as the player is told it: the arithmetic's last digits rounded away (a micrometer). */
export const snapDistance = (m: number): number => Math.round(m * 1e6) / 1e6;

const metres = (m: number): string => `${m < 10 ? m.toFixed(1) : Math.round(m).toString()} m`;

/** "0.4 m from the middle", or "on the middle" when the marker could not be closer. */
const fromMiddle = (m: number): string => (m < 0.05 ? 'right on the middle' : `${metres(m)} from the middle`);

const signWords = (sign: ClaimSign): string => (sign === 'void' ? 'empty space' : 'something denser');

/** `text` as a sentence: it ends in a full stop (or ! or ?) whatever it ended in before. */
const sentence = (text: string): string => (/[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

/** Where the target lies from the marker, in the words of the field book: "about 20 m south of your
 *  marker and 9 m lower". Only the two biggest offsets of a meter or more; east is +x, north is -z,
 *  up is +y. The compass words take "of <where>" once, after the last of them. */
export function whereFrom(marker: Vec3, target: Vec3, of = 'your marker'): string {
  const d: [number, string, string, boolean][] = [
    [target[1] - marker[1], 'higher', 'lower', false],
    [target[0] - marker[0], 'east', 'west', true],
    [-(target[2] - marker[2]), 'north', 'south', true],
  ];
  const biggest = Math.max(...d.map(([n]) => Math.abs(n)));
  const parts = d
    .filter(([n]) => Math.abs(n) >= 1 && Math.abs(n) >= biggest / 4)
    .sort((a, b) => Math.abs(b[0]) - Math.abs(a[0]))
    .slice(0, 2)
    .map(([n, plus, minus, compass]) => ({ text: `${Math.round(Math.abs(n))} m ${n > 0 ? plus : minus}`, compass }));
  if (!parts.length) return 'very close by';
  const lastCompass = parts.map((p) => p.compass).lastIndexOf(true);
  return `about ${parts.map((p, i) => (i === lastCompass ? `${p.text} of ${of}` : p.text)).join(' and ')}`;
}

/** When the evidence number was high but the place was wrong: why that is no contradiction. */
const WHY_HIGH =
  'The evidence number was high because the counts can also be explained by other places along the same lines of sight. More viewpoints, or a different pad, are needed to pin the place down.';

/** One star for right, two for right and precise, three for right, precise and at or under par. */
export function starsFor(
  correct: boolean,
  precise: boolean,
  detectorDays: number,
  par: number,
  ceiling: 2 | 3,
): 0 | 1 | 2 | 3 {
  if (!correct) return 0;
  const raw = !precise ? 1 : within(detectorDays, par) ? 3 : 2;
  return Math.min(raw, ceiling) as 0 | 1 | 2 | 3;
}

interface Verdict { correct: boolean; precise: boolean; distanceM: number | null; message: string }

function judgeAnswer(level: LevelDef, claim: Claim, claimSigma: number | null): Verdict {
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
      return { correct: true, precise: true, distanceM: null, message: `Right: ${sentence(label)}` };
    }
    return miss(`Not that. The answer was: ${sentence(label)}`);
  }

  const at = level.secrets.findIndex((b) => b.id === answer.targetId);
  const target = level.secrets[at];
  if (!target) return miss('This level has no target to compare with.');
  if (claim.kind === 'nothing') return miss('There was something there after all.');
  if (claim.kind !== 'sphere') return miss('This one is answered with a marker.');

  // a later body lies over an earlier one: the target is what is left of it
  const left = effectivePart(target, level.secrets.slice(at + 1));
  if (!left.present) return miss('The target is buried under another body, so nothing can be found there.');
  const middle = left.centre;
  const distanceM = snapDistance(distance(claim.center, middle));
  const fromSurface = left.distanceFrom(claim.center);
  const near = within(fromSurface, answer.toleranceM);
  const kindRight = claim.sign === answer.sign;
  if (!near) {
    // say which part was wrong: the place, and the kind when that was wrong too
    const where = `the middle of the target is ${metres(distanceM)} from your marker, ${whereFrom(claim.center, middle, 'it')}`;
    // a marker that is on another hidden thing of the kind it said: the right idea, the wrong one
    const other = level.secrets.find((b, i) => {
      if (i === at) return false;
      const rest = effectivePart(b, level.secrets.slice(i + 1));
      return rest.present && within(rest.distanceFrom(claim.center), answer.toleranceM) && (b.material === 'air' ? 'void' : 'dense') === claim.sign;
    });
    if (other) {
      const name = other.label ? ` (${/^(a|an|the)\s/i.test(other.label) ? other.label : `the ${other.label}`})` : '';
      return miss(`That is a different hidden thing${name}, not the one you were after. The one you were after is ${metres(distanceM)} from your marker, ${whereFrom(claim.center, middle, 'it')}.`, distanceM);
    }
    const high = claimSigma !== null && claimSigma >= SIGNAL_SIGMA ? ` ${WHY_HIGH}` : '';
    const text = kindRight
      ? `Not there. You were right that it is ${signWords(answer.sign)}, but the place was wrong: ${where}.${high}`
      : `Not there, and the kind was wrong too. It is ${signWords(answer.sign)}, not ${signWords(claim.sign)}, and ${where}.${high}`;
    return miss(text, distanceM);
  }
  if (!kindRight) {
    return miss(
      `The place was right, but the kind was wrong: it is ${signWords(answer.sign)}, not ${signWords(claim.sign)}.`,
      distanceM,
    );
  }
  const precise = within(distanceM, answer.preciseM);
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
  const v = judgeAnswer(level, claim, claimSigma);
  const stars = starsFor(v.correct, v.precise, detectorDays, level.parDetectorDays, ceiling);
  let message = v.message;
  const uncapped = starsFor(v.correct, v.precise, detectorDays, level.parDetectorDays, 3);
  if (stars < uncapped) message += ' An earlier wrong claim caps this level at two stars.';
  // two stars for a right, precise answer that cost more than par: say why it is not three
  if (v.correct && v.precise && stars === 2 && uncapped === 2 && level.parDetectorDays > 0) {
    const what = level.answer.kind === 'locate' ? 'right and precise' : 'right';
    message += ` Two stars: ${what}, but ${Math.round(detectorDays)} detector-days against par ${Math.round(level.parDetectorDays)}.`;
  }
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
  // what is still there of each body once the later ones are laid over it: a room buried under a
  // later block is not hidden any more, and is not judged
  const ranked = secrets
    .map((body, i) => {
      const left = effectivePart(body, secrets.slice(i + 1));
      return {
        body,
        middle: left.centre,
        present: left.present,
        surface: left.present ? left.distanceFrom(claim.center) : Infinity,
        centre: left.present ? snapDistance(distance(claim.center, left.centre)) : Infinity,
      };
    })
    .filter((r) => r.present)
    .sort((a, b) => a.surface - b.surface || a.centre - b.centre);
  const hit = ranked.find((r) => within(r.surface, toleranceM) && signOfBody(r.body) === claim.sign);
  if (hit) {
    return {
      ...base,
      correct: true,
      precise: within(hit.centre, toleranceM),
      distanceM: hit.centre,
      message: `Found it. Your marker is ${fromMiddle(hit.centre)}.`,
    };
  }
  const nearest = ranked[0]!;
  const wrongKind = within(nearest.surface, toleranceM);
  const high = claimSigma !== null && claimSigma >= SIGNAL_SIGMA ? ` ${WHY_HIGH}` : '';
  return {
    ...base,
    correct: false,
    precise: false,
    distanceM: nearest.centre,
    message: wrongKind
      ? `The place was right, but the kind was wrong: it is ${signWords(signOfBody(nearest.body))}, not ${signWords(claim.sign)}.`
      : `Not there. The nearest hidden thing is ${metres(nearest.centre)} from your marker; it lies ${whereFrom(claim.center, nearest.middle)}.${high}`,
  };
}

export const midpoint = (min: Vec3, max: Vec3): Vec3 => [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
