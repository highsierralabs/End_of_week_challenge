// What a challenge plays as: a synthetic level (src/contracts/level.ts) built from the decoded
// payload and the site. Pure. Nothing here says where the hidden things are: the goal and the hints
// are made from the site (its pads, its rock, its search box) and from the kinds of what was hidden.
import { MATERIALS, type Body, type LevelDef, type SiteDef, type Vec3 } from '../contracts';
import { detectorFrame, opacityAlong } from '../geometry';
import { judge } from '../game/judge';
import { type Challenge, CHALLENGE_HASH, encodeChallengeData, TARGET_ID } from './payload';

/** A challenge level's id is `challenge-` and the link's data, so the address of what is on screen
 *  can always be read back from the level itself. */
export const CHALLENGE_ID_PREFIX = 'challenge-';

export const isChallengeId = (id: string | null | undefined): boolean => typeof id === 'string' && id.startsWith(CHALLENGE_ID_PREFIX);

export const isChallengeLevel = (level: { id: string } | null | undefined): boolean => isChallengeId(level?.id);

/** `#challenge=...` for a challenge level's id, or null for any other id. */
export const challengeHashOf = (levelId: string): string | null =>
  isChallengeId(levelId) ? CHALLENGE_HASH + levelId.slice(CHALLENGE_ID_PREFIX.length) : null;

/** the most telescopes a challenge allows */
export const CHALLENGE_TELESCOPES = 4;

const WORDS = ['no', 'a', 'two', 'three', 'four'];
const kindOf = (b: Body): 'room' | 'dense block' => (b.material === 'air' ? 'room' : 'dense block');
const plural = (kind: string, n: number): string => (n === 1 ? `a ${kind}` : `${WORDS[n] ?? n} ${kind}s`);
/** "the test block" in the middle of a sentence; "Khufu's Pyramid" as it is */
const inSentence = (name: string): string => name.replace(/^The /, 'the ');

/** "a room", "two rooms and a dense block" */
export function describeBodies(bodies: readonly Body[]): string {
  const rooms = bodies.filter((b) => kindOf(b) === 'room').length;
  const dense = bodies.length - rooms;
  return [rooms ? plural('room', rooms) : '', dense ? plural('dense block', dense) : ''].filter(Boolean).join(' and ');
}

/** The mean half-size of a body, m: what "big" means for a tolerance. */
export function bodyScale(body: Body): number {
  const s = body.shape;
  const half: Vec3 = s.kind === 'box' ? [s.size[0] / 2, s.size[1] / 2, s.size[2] / 2] : s.kind === 'ellipsoid' ? s.radii : [1, 1, 1];
  return Math.cbrt(half[0] * half[1] * half[2]);
}

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));
const tenth = (n: number): number => Math.round(n * 10) / 10;

/** A marker is right within this of the target's surface, m: about its own size, never finer than
 *  a voxel and a half (the pictures cannot say) and never wider than 6 m. */
export function toleranceFor(target: Body, site: SiteDef): number {
  return tenth(clamp(0.75 * bodyScale(target), 1.5 * site.analysis.voxelM, 6));
}

/** A marker is precise within this of the target's middle, m. */
export function precisionFor(target: Body, site: SiteDef): number {
  return tenth(Math.max(toleranceFor(target, site), clamp(bodyScale(target), 1.5 * site.analysis.voxelM, 8)));
}

/** The pad whose axis looks through the least rock, with how much, in meters of the site's own rock. */
export function thinnestPad(site: SiteDef): { label: string; rockM: number; rock: string } | null {
  const host = site.known.find((b) => b.material !== 'air');
  if (!host || site.pads.length === 0) return null;
  const rock = MATERIALS[host.material];
  let best: { label: string; opacity: number } | null = null;
  for (const pad of site.pads) {
    const opacity = opacityAlong(pad.position, detectorFrame(pad).n, site.known);
    if (Number.isFinite(opacity) && opacity > 0 && (!best || opacity < best.opacity)) best = { label: pad.label, opacity };
  }
  return best ? { label: best.label, rockM: best.opacity / (rock.density * 100), rock: rock.label } : null;
}

const meters = (m: number): string => `${Math.round(m)} m`;
const eastWest = (x: number): string => `${meters(Math.abs(x))} ${x < 0 ? 'west' : 'east'}`;
const northSouth = (north: number): string => `${meters(Math.abs(north))} ${north < 0 ? 'south' : 'north'}`;

/** The hints a challenge can give. Each is a fact about the site or a way of reading the pictures;
 *  none says where the hidden things are. */
export function challengeHints(c: Challenge, site: SiteDef): string[] {
  const target = c.bodies[0]!;
  const room = kindOf(target) === 'room';
  const hints: string[] = [];

  const thin = thinnestPad(site);
  if (thin) {
    hints.push(
      `Start where the rock is thinnest. ${thin.label} looks through about ${meters(thin.rockM)} of ${thin.rock} along its axis, the least of any spot here. More muons get through, so its picture builds faster.`,
    );
  }

  const others = c.bodies.length > 1 ? ` There is more than one hidden thing, so other patches may show: the one you want is ${room ? 'cyan' : 'magenta'}.` : '';
  hints.push(
    room
      ? `Count for a week, then read the Excess picture. A room is empty space, so it shows as a cyan patch: more muons than expected.${others}`
      : `Count for a week, then read the Excess picture. A dense block stops more muons, so it shows as a magenta patch: fewer muons than expected.${others}`,
  );

  hints.push(
    'One telescope tells you which way, not how far. Put a second one on a spot far from the first, switch on the sight lines in the 3D view, and look where the two lines cross.',
  );

  const { min, max } = site.analysis;
  hints.push(
    `The middles of the hidden things lie between ${eastWest(min[0])} and ${eastWest(max[0])}, between ${northSouth(-max[2])} and ${northSouth(-min[2])} of the middle of the site, and between ${meters(min[1])} and ${meters(max[1])} above the ground.`,
  );
  return hints;
}

/** The level a challenge plays as. */
export function challengeLevel(c: Challenge, site: SiteDef): LevelDef {
  const target = c.bodies[0]!;
  const kind = kindOf(target);
  const total = c.bodies.length;
  const sameKind = c.bodies.filter((b) => kindOf(b) === kind).length;
  const place = inSentence(site.name);
  const data = encodeChallengeData(c) ?? 'x';
  return {
    id: CHALLENGE_ID_PREFIX + data,
    order: 0,
    title: c.title || `The hidden ${kind}`,
    siteId: site.id,
    briefing: [
      `Someone made this puzzle for you and sent you a link. They hid ${describeBodies(c.bodies)} in ${place}.`,
      'Place up to 4 telescopes on any spot, count for as long as you like, and read the pictures. When you think you know where it is, mark it and dig. You get one answer.',
      'There is no par and no stars here. You are told how far your marker was from the middle, and how many detector-days you spent.',
    ],
    goal: total === 1
      ? `Someone hid ${describeBodies(c.bodies)} in ${place}. Find it.`
      : sameKind > 1
        ? `Someone hid ${describeBodies(c.bodies)} in ${place}. Find the ${kind} they hid first.`
        : `Someone hid ${describeBodies(c.bodies)} in ${place}. Find the ${kind}.`,
    hints: challengeHints(c, site),
    lesson: '',
    // a copy: the level is the store's to keep, the challenge it came from stays as it was
    secrets: c.bodies.map((b) => structuredClone(b)),
    pads: [],
    maxDetectors: CHALLENGE_TELESCOPES,
    sizes: ['small', 'standard', 'large'],
    parDetectorDays: 0,
    weather: false,
    barometer: { toggle: false, offByDefault: false },
    meter: 'after',
    answer: {
      kind: 'locate',
      targetId: TARGET_ID,
      sign: target.material === 'air' ? 'void' : 'dense',
      toleranceM: toleranceFor(target, site),
      preciseM: precisionFor(target, site),
    },
  };
}

/** How a challenge is judged: right within the tolerance, precise within the precision. With no par
 *  the most it gives is two stars (right, and precise); nothing is saved, so they only color the card. */
export function judgeChallenge(level: LevelDef, claim: Parameters<typeof judge>[0]['claim'], detectorDays: number, claimSigma: number | null) {
  return judge({ level, claim, detectorDays, claimSigma, ceiling: 2 });
}

/** What the lab shows a maker before the link is made: the level a friend would get. */
export function previewChallenge(
  c: Challenge,
  site: SiteDef,
): { level: LevelDef; warnings: string[] } {
  const level = challengeLevel(c, site);
  const warnings: string[] = [];
  const kind = kindOf(c.bodies[0]!);
  if (c.bodies.filter((b) => kindOf(b) === kind).length > 1) {
    warnings.push(`Your friend cannot tell which ${kind} is the first one. Make the others a different kind (a dense block among rooms, or a room among dense blocks).`);
  }
  return { level, warnings };
}
