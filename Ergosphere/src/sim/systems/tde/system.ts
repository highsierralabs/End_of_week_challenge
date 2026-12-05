// The worker half of tidal disruption (plan T22, architecture.md section 5.7): it watches every
// star and cloud against every hole and heavy star, decides once per approach what the pass
// will do (T21's `fate`), asks the main thread to turn the body into gas (`resolve-star`), and
// from then on keeps a *ghost* body where the gas's reports say its mass is, so that planets
// and other stars still feel it. It never sees a particle.
//
// The one thing to know before changing anything: a ghost is claimed (taken out of the ordinary
// laws and out of capture and collision) from the moment it is asked for (Rev 2, 2026-12-05).
// Until its first report it flies on in a straight line from the state it had then, which is
// the state the gas is seeded from (`TdeExtra.resolving`); before Rev 2 it stayed an ordinary
// point until the first report and one advance could capture it first. Mass a hole swallows
// does not pass through here: the main-thread
// half sends the contract's `accrete` command for that, and this file only handles what the
// contract has no command for (a star or planet the gas fell onto, the core that becomes a
// star again, the pool that is gone). `afterStep` allocates nothing unless a body has just
// crossed a watch radius. No star becomes a ghost until a main-thread fluid has said `ready`
// since the scene was loaded: without one the fate is still judged and shown, and the star
// flies on as a point.
import { mat3MulVec, type Vec3 } from '../../../contracts/math';
import { lawWeights, type DiskSpec } from '../../../contracts/physics';
import { type BodyMeta, type SimCommand, type SimSystem, type SimSystemDef, type World } from '../../../contracts/sim';
import { eddingtonAccretionRate } from '../../../physics/disk/flux';
import { holeFrame } from '../../../physics/kerr/field';
import { betaThresholds, fate, penetrationFactor, tidalApplies, tidalRadius, type Fate } from '../../../physics/tidal/index';
import { geodesicPeriapsis, newtonPeriapsis } from './encounter';
import { TDE_SYSTEM_ID, type TdeEncounter, type TdeExtra, type TdePayload, type TdePoolReport, type TdeResolving, type TdeState } from './protocol';

/** A star is looked at when it comes within this many tidal radii of something heavy. */
export const WATCH_RADII = 3;
/** ...and may be looked at again only after it has gone back out beyond this many. */
export const REARM_RADII = 3.6;
/**
 * A hole is watched from at least this many of its gravitational radii, however small the tidal
 * radius: above the Hills mass three tidal radii are inside the horizon, and the star must be
 * judged (swallowed whole) before the core's capture rule takes it at the horizon.
 */
export const WATCH_MIN_M = 8;
/** Something that is not a hole pulls a star apart only if it is at least this many times heavier. */
export const HEAVY_RATIO = 10;
/** The system's place among the worker's systems: after the probe's, before nothing that needs it. */
export const TDE_ORDER = 60;

/**
 * The disk is fed by the gas (Rev 2, backlog B4): a hole gains a disk, or its own disk brightens,
 * once the gas it swallows, smoothed over one orbit at the ring, reaches this many times its
 * Eddington rate...
 */
export const FEED_ON = 0.01;
/** ...and loses what it gained when the smoothed rate has fallen below this. */
export const FEED_OFF = 0.003;
/** The disk is rewritten only when its rate has changed by more than this factor (each rewrite is a new revision of the bodies). */
export const FEED_STEP = 1.1;
/** The display temperature of a disk the gas made (the editor's default for a new disk is about this; a display choice, not physics). */
export const FED_DISK_KELVIN = 6500;
/**
 * A disk the gas made ends at this share of the ring the gas settles into (about twice the closest
 * approach, `Feed.ring`), never inside FED_DISK_MIN_M gravitational radii: the disk stands for the
 * gas that has left the ring and spirals in, so the ring stays visible outside it (Rev 5; before,
 * the disk reached the ring itself and covered it in tde-tight-orbit). A display choice, not physics.
 */
export const FED_DISK_RING_SHARE = 0.65;
export const FED_DISK_MIN_M = 8;
/** The largest accretion rate a scene may hold (contracts/scene.ts's validator), Eddington units. */
const MDOT_MAX = 100;
/**
 * Rev 9: the fed rate falls with the measured rate over this share of its rising time (one orbit
 * at the ring): from the cap to gone in about five orbits once the gas stops falling in. Not
 * shorter: the rate measured over a sixteenth of an orbit is noisy while the debris trickles back,
 * and at an eighth (tried in the app, tde-star-torn-apart) the disk came and went from one ten
 * seconds to the next. A display choice: a real disk's viscous time would keep it longer.
 */
export const FEED_FALL_SHARE = 0.5;
/** Rev 9: orbits at the ring the fed rate must stay below FEED_OFF before the disk it made is taken away. */
export const FEED_OFF_HOLD = 1;
/**
 * Rev 11 (release-candidate test, 2026-12-05): the share of an orbit at the ring over which a fed
 * disk comes up to the rate it is fed at, in FEED_RISE_TICKS steps. Before, it appeared at once at
 * the full rate, which after a burst of returning gas is the cap of 100 Eddington rates: in
 * tde-tight-orbit a white disk switched on between two frames, and the picture's mean brightness
 * went from about 4.4 to 7.5. A quarter orbit is about two seconds there at the scene's own speed.
 * The rise is geometric, from FEED_RISE_FROM Eddington rates (a hundredth of the light of the
 * reference disk of a tenth, src/physics/disk/flux.ts), because the disk's light goes as the rate
 * and the eye and the tone curve go about as its logarithm: an even rise in the rate was white
 * after its first step. A display choice, not physics.
 */
export const FEED_RISE_SHARE = 0.25;
export const FEED_RISE_TICKS = 24;
export const FEED_RISE_FROM = 1e-3;

/** What a hole has been fed. Sim units. */
interface Feed {
  /** Smoothed rate at which it swallows gas, rest mass per sim time. */
  rate: number;
  /** Swallowed since `since`, not yet in `rate`. */
  pending: number;
  since: number;
  /** Smoothing time: one orbit at `ring`. */
  readonly tau: number;
  /** Where the gas settles: about twice the closest approach (Bonnerot et al. 2016, eq. 12: (1 + e) r_p). */
  readonly ring: number;
  /** The hole's own disk before the gas came, and the disk shown now (null: none of the feed's). */
  own: DiskSpec | null;
  shown: DiskSpec | null;
  /** Rev 9: since when the shown disk's rate has been below FEED_OFF (null: it is not); it goes after FEED_OFF_HOLD orbits of that. */
  lowSince: number | null;
  /** Rev 11: when the shown disk appeared, for its rise (FEED_RISE_SHARE); null while none is shown. */
  onSince: number | null;
  /** Rev 11: true until the shown disk's rise has been written out to its last step. */
  rising: boolean;
}

interface Watch {
  heavyId: string;
  tidalRadius: number;
  periapsis: number;
  beta: number;
  fate: Fate;
  state: TdeState;
  t: number;
  /** Rev 7: the hole is not TIDAL_MASS_RATIO_MIN times heavier than the star: no tidal disruption, no gas. */
  comparable?: boolean;
}

interface Ghost {
  /** True once a report has said where the gas is. */
  reported: boolean;
  readonly com: [number, number, number];
  readonly vel: [number, number, number];
  t: number;
  /** The star's state when it was turned into gas, for the main thread (`TdeExtra.resolving`). */
  readonly start: TdeResolving;
}

/**
 * A pass with no closest approach outside the horizon (Rev 9): T21's `fate` says `disrupted` (the
 * tidal radius is outside the horizon) but the orbit falls straight in. Swallowed whole, no gas.
 */
export const isPlunge = (w: { readonly fate: Fate; readonly periapsis: number }): boolean => w.fate === 'disrupted' && !(w.periapsis > 0);

/** 2 for a pass that acted on the star, 1 for one still pending, 0 for one that passed (snapshot order). */
const acted = (w: Watch): number => (w.state === 'resolved' || w.state === 'swallowed' ? 2 : w.state === 'approaching' ? 1 : 0);

const finite3 = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x));

/** Systems made so far in this worker: each load of a scene makes a new one, with the next number. */
let scenesMade = 0;

function createTdeSystem(world: World): SimSystem {
  const scene = ++scenesMade;
  /**
   * Encounters by the star's id, then by the heavy body's id (Rev 8, final review finding 1): one
   * per star and perturber, so that a pass by one body (a comparable hole, say) cannot hide a real
   * disruption by another.
   */
  const watches = new Map<string, Map<string, Watch>>();
  const watchOf = (bodyId: string, heavyId: string): Watch | undefined => watches.get(bodyId)?.get(heavyId);
  const setWatch = (bodyId: string, w: Watch): void => {
    let mine = watches.get(bodyId);
    if (!mine) {
      mine = new Map();
      watches.set(bodyId, mine);
    }
    mine.set(w.heavyId, w);
  };
  const ghosts = new Map<string, Ghost>();
  /** Holes the gas is feeding, by id (Rev 2). */
  const feeds = new Map<string, Feed>();
  /** The earliest time any feed is due for an update, so that most steps do not look at them. */
  let feedsDue = Infinity;
  /** A main-thread fluid has said it can take stars (a `ready` report), and whether anything has said anything. */
  let fluidReady = false;
  let heard = false;

  const setGhost = (i: number, ghost: boolean): void => {
    const meta: BodyMeta = world.meta[i]!;
    if (meta.ghost !== ghost) world.meta[i] = { ...meta, ghost };
  };

  /** Decide what the pass of star `i` by heavy body `j` will do. Runs once per approach. */
  function decide(i: number, j: number, rt: number): Watch {
    const x: Vec3 = [world.pos[3 * i]! - world.pos[3 * j]!, world.pos[3 * i + 1]! - world.pos[3 * j + 1]!, world.pos[3 * i + 2]! - world.pos[3 * j + 2]!];
    const v: Vec3 = [world.vel[3 * i]! - world.vel[3 * j]!, world.vel[3 * i + 1]! - world.vel[3 * j + 1]!, world.vel[3 * i + 2]! - world.vel[3 * j + 2]!];
    const mi = world.mass[i]!;
    const mj = world.mass[j]!;
    const meta = world.meta[i]!;
    const heavy = world.meta[j]!;
    const d = Math.hypot(x[0], x[1], x[2]);
    // A cloud has no stellar model; it comes apart like the less centrally packed of the two.
    const polytrope = meta.kind === 'star' && meta.polytrope === 3 ? 3 : 1.5;
    const star = { mass: mi, radius: world.radius[i]!, polytrope } as const;
    let periapsis: number;
    let outcome: Fate;
    if (heavy.kind === 'blackhole') {
      const frame = holeFrame({ mass: mj, chi: [world.chi[3 * j]!, world.chi[3 * j + 1]!, world.chi[3 * j + 2]!], pos: [0, 0, 0], vel: [0, 0, 0] });
      const xh = mat3MulVec(frame.rot, x);
      const vh = mat3MulVec(frame.rot, v);
      const onGeodesics = lawWeights(mi, meta.kind, mj, 'blackhole', d).geodesic > 0.5;
      periapsis = onGeodesics ? geodesicPeriapsis(xh, vh, frame.hole.mass, frame.hole.a) : newtonPeriapsis(x, v, mi + mj);
      const sense = xh[0] * vh[1] - xh[1] * vh[0] >= 0 ? 1 : -1;
      // On geodesics the integration itself says whether the orbit plunges (periapsis 0) or
      // turns round: an unbound orbit may turn inside the marginally bound radius (Rev 2).
      outcome = fate(star, frame.hole, periapsis, sense, onGeodesics ? !(periapsis > 0) : undefined);
    } else {
      // A heavy star: Newton's orbit and the same thresholds; a pass that would hit its surface is a collision, which is the core's business.
      periapsis = newtonPeriapsis(x, v, mi + mj);
      const beta = penetrationFactor(rt, periapsis);
      const { onset, full } = betaThresholds(polytrope);
      const collides = periapsis <= world.radius[j]! + world.radius[i]!;
      outcome = collides || beta < onset ? 'untouched' : beta < full ? 'partial' : 'disrupted';
    }
    return { heavyId: heavy.id, tidalRadius: rt, periapsis, beta: penetrationFactor(rt, periapsis), fate: outcome, state: 'approaching', t: world.t };
  }

  /**
   * Of two passes that would both turn a star into gas in the same step, the one that does (Rev 8):
   * a complete disruption over a partial one, then the deeper pass (larger penetration factor),
   * then the heavy body whose id sorts first. It compares only the passes, never their order in
   * the body array, so the choice does not depend on which body the scene lists first. Rev 10: the
   * same order chooses between two holes that would both swallow the star whole (a plunge, whose
   * fate is `disrupted`, before a pass inside the horizon above the Hills mass).
   */
  function stronger(a: Watch | null, b: Watch): Watch {
    if (a === null) return b;
    const rank = (w: Watch): number => (w.fate === 'disrupted' ? 1 : 0);
    if (rank(a) !== rank(b)) return rank(a) > rank(b) ? a : b;
    if (a.beta !== b.beta) return a.beta > b.beta ? a : b;
    return a.heavyId < b.heavyId ? a : b;
  }

  /** Turn star `i` into gas: a ghost from now on, and the event the main thread acts on. */
  function resolve(i: number, w: Watch, heavyId: string): void {
    const id = world.meta[i]!.id;
    w.state = 'resolved';
    setGhost(i, true);
    const start: TdeResolving = {
      bodyId: id, anchorId: heavyId, t: world.t,
      pos: [world.pos[3 * i]!, world.pos[3 * i + 1]!, world.pos[3 * i + 2]!],
      vel: [world.vel[3 * i]!, world.vel[3 * i + 1]!, world.vel[3 * i + 2]!],
    };
    ghosts.set(id, { reported: false, com: [0, 0, 0], vel: [0, 0, 0], t: world.t, start });
    world.emit({ type: 'resolve-star', t: world.t, bodyId: id, anchorId: heavyId });
  }

  function watch(): void {
    const n = world.count;
    for (let i = 0; i < n; i++) {
      const meta = world.meta[i]!;
      if ((meta.kind !== 'star' && meta.kind !== 'cloud') || meta.ghost) continue;
      const mi = world.mass[i]!;
      const ri = world.radius[i]!;
      if (!(mi > 0) || !(ri > 0)) continue;
      const mine = watches.get(meta.id);
      // The pass that turns the star into gas this step, if several heavy bodies would (Rev 8).
      let pick: Watch | null = null;
      // The pass that swallows it whole this step, if any would (Rev 10): chosen below with `pick`,
      // so that one star gets one event and one state change per step.
      let swallow: Watch | null = null;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const heavy = world.meta[j]!;
        const mj = world.mass[j]!;
        const isHole = heavy.kind === 'blackhole';
        if (!isHole && !(heavy.kind === 'star' && !heavy.ghost && mj >= HEAVY_RATIO * mi)) continue;
        const dx = world.pos[3 * i]! - world.pos[3 * j]!;
        const dy = world.pos[3 * i + 1]! - world.pos[3 * j + 1]!;
        const dz = world.pos[3 * i + 2]! - world.pos[3 * j + 2]!;
        const d2 = dx * dx + dy * dy + dz * dz;
        const rt = tidalRadius(mj, mi, ri);
        const reach = isHole ? Math.max(rt, (WATCH_MIN_M / WATCH_RADII) * mj) : rt;
        const near = WATCH_RADII * reach;
        if (d2 > near * near) {
          // Outside: forget the pair once it is well clear, so the next approach is judged afresh.
          const far = REARM_RADII * reach;
          if (d2 > far * far && mine !== undefined && mine.delete(heavy.id) && mine.size === 0) watches.delete(meta.id);
          continue;
        }
        const approaching = dx * (world.vel[3 * i]! - world.vel[3 * j]!) + dy * (world.vel[3 * i + 1]! - world.vel[3 * j + 1]!) + dz * (world.vel[3 * i + 2]! - world.vel[3 * j + 2]!) < 0;
        const seen = mine?.get(heavy.id);
        if (seen) {
          // A pass judged before any fluid had said it was ready (the first frames after a load):
          // it becomes gas as soon as one does, if the star is still on its way in.
          if (seen.state === 'approaching') {
            if (!approaching || (heard && !fluidReady)) seen.state = 'passed';
            else if (fluidReady) pick = stronger(pick, seen);
          }
          continue;
        }
        if (!approaching) continue;
        if (isHole && !tidalApplies(mj, mi)) {
          // Rev 7 (visitor QA): a star at least a tenth of the hole's mass is not a small body in
          // the hole's field, and the tidal radius and the fates assume it is (T21 tidal.ts,
          // TIDAL_MASS_RATIO_MIN). Not turned into gas: the two move as the point bodies they are,
          // and the encounter says why.
          const x: Vec3 = [dx, dy, dz];
          const v: Vec3 = [world.vel[3 * i]! - world.vel[3 * j]!, world.vel[3 * i + 1]! - world.vel[3 * j + 1]!, world.vel[3 * i + 2]! - world.vel[3 * j + 2]!];
          const periapsis = newtonPeriapsis(x, v, mi + mj);
          // Rev 9 (visitor QA 3): said only of a pass that comes within the tidal radius (or the
          // two touch). A companion on a wide orbit, Cygnus X-1's supergiant, is inside the watch
          // radius for good, and the notice ("if they meet...") covered its opening picture.
          const close = !(periapsis > Math.max(rt, ri + world.radius[j]!));
          setWatch(meta.id, { heavyId: heavy.id, tidalRadius: rt, periapsis, beta: penetrationFactor(rt, periapsis), fate: 'untouched', state: 'passed', t: world.t, ...(close ? { comparable: true } : {}) });
          continue;
        }
        const w = decide(i, j, rt);
        setWatch(meta.id, w);
        // Rev 9 (visitor QA): a plunge (fate `disrupted` with no closest approach outside the
        // horizon, beta infinite) is swallowed whole, as the throw tool says (T20 Rev 7's `plunge`
        // verdict): the star is stretched on the way in, but the hole takes it before a stream can
        // form, so no gas is made and no disk is fed. The fate stays T21's `disrupted` (the panel's
        // plunge wording keys on it); the state and the event are those of a star swallowed whole.
        if (w.fate === 'swallowed-whole' || isPlunge(w)) swallow = stronger(swallow, w);
        else if (w.fate === 'partial' || w.fate === 'disrupted') {
          // Nobody has said yet whether there is a fluid: wait (above). A fluid that cannot take it: a point it stays.
          if (fluidReady) pick = stronger(pick, w);
          else w.state = heard ? 'passed' : 'approaching';
        } else w.state = 'passed';
      }
      // Rev 10 (final review finding 1): before, a swallow was emitted inside the loop and a
      // disruption by another hole after it, so one star could be both swallowed whole and turned
      // into gas in the same step. Now one pass acts: a swallow before a disruption, and among
      // several of a kind `stronger`'s order (fate, depth, id), never the body array's order. Each
      // pass is judged in one hole's field alone, so which would come first is not known here; the
      // swallow is a labelled choice because it puts nothing on screen that the other could contradict.
      const chosen = swallow ?? pick;
      if (chosen) {
        // Every other pass that would have acted on the star this step is not acted on.
        for (const w of watches.get(meta.id)!.values()) if (w !== chosen && w.state === 'approaching') w.state = 'passed';
      }
      if (swallow) {
        swallow.state = 'swallowed';
        world.emit({ type: 'swallowed-whole', t: world.t, bodyId: meta.id, holeId: swallow.heavyId });
      } else if (pick) {
        resolve(i, pick, pick.heavyId);
        // One star becomes gas at a time in this loop: its entry in `meta` was just replaced.
        return;
      }
    }
  }

  /**
   * Put each ghost where its gas is now: the reported centre of mass, carried forward in a
   * straight line; before the first report, the star's state at the moment it was turned into
   * gas, carried forward the same way (the gas starts from that state, whatever the point did).
   */
  function moveGhosts(): void {
    for (const [id, g] of ghosts) {
      const i = world.indexOf(id);
      if (i < 0) continue;
      const lag = world.t - (g.reported ? g.t : g.start.t);
      const pos = g.reported ? g.com : g.start.pos;
      const vel = g.reported ? g.vel : g.start.vel;
      for (let c = 0; c < 3; c++) {
        world.pos[3 * i + c] = pos[c]! + vel[c]! * lag;
        world.vel[3 * i + c] = vel[c]!;
      }
    }
  }

  /** Set the state of the pass that turned `bodyId` into gas (the ghost's anchor). */
  const stateOf = (bodyId: string, state: TdeState): void => {
    const g = ghosts.get(bodyId);
    const w = g ? watchOf(bodyId, g.start.anchorId) : undefined;
    if (w) w.state = state;
  };

  function release(id: string): void {
    ghosts.delete(id);
    const i = world.indexOf(id);
    if (i >= 0) setGhost(i, false);
  }

  /** Note what a hole swallowed; the first time, remember its own disk and where the gas will settle. */
  function feed(holeId: string, mass: number, poolId: string): void {
    const j = world.indexOf(holeId);
    if (j < 0 || world.meta[j]!.kind !== 'blackhole' || !(mass > 0)) return;
    const w = watchOf(poolId, holeId) ?? watchOf(poolId.replace(/~gas$/, ''), holeId);
    // Rev 9: gas of a pass that falls straight in never forms a ring and feeds no disk (its light
    // falls in with it). Since Rev 9 such a pass makes no gas; this keeps it so for any pool.
    if (w && isPlunge(w)) return;
    let f = feeds.get(holeId);
    if (!f) {
      const m = world.mass[j]!;
      const ring = Math.max(w && w.periapsis > 0 ? 2 * w.periapsis : 20 * m, 6 * m);
      f = { rate: 0, pending: 0, since: world.t, tau: 2 * Math.PI * Math.sqrt((ring * ring * ring) / m), ring, own: world.meta[j]!.disk, shown: null, lowSince: null, onSince: null, rising: false };
      feeds.set(holeId, f);
    }
    f.pending += mass;
    feedsDue = Math.min(feedsDue, f.since + f.tau / 16);
  }

  /**
   * Fold what each fed hole swallowed into its smoothed rate (an exponential average over one
   * orbit at the ring: the disk's own response time, which a thin disk's viscosity would make far
   * longer; a labelled choice, Rev 2) and show it as the hole's disk.
   */
  function updateFeeds(): void {
    if (!(world.t >= feedsDue)) return;
    feedsDue = Infinity;
    for (const [holeId, f] of feeds) {
      const dt = world.t - f.since;
      const fold = dt >= f.tau / 16;
      // Rev 11: while a shown disk is still coming up, it is rewritten between the folds as well.
      const riseTime = FEED_RISE_SHARE * f.tau;
      const rising = f.shown !== null && f.rising;
      if (!fold && !rising) {
        feedsDue = Math.min(feedsDue, f.since + f.tau / 16);
        continue;
      }
      const j = world.indexOf(holeId);
      if (j < 0) {
        feeds.delete(holeId);
        continue;
      }
      const m = world.mass[j]!;
      const chi = Math.hypot(world.chi[3 * j]!, world.chi[3 * j + 1]!, world.chi[3 * j + 2]!);
      const edd = eddingtonAccretionRate(m, chi);
      if (fold) {
        // Rev 9 (visitor QA): the rate rises over one orbit at the ring, as before, but follows the
        // measured rate down over FEED_FALL_SHARE of that, and is never held above what the largest
        // disk shows (MDOT_MAX): a burst of hundreds of thousands of Eddington rates used to keep the
        // disk at the cap for a dozen smoothing times after the gas had stopped falling in.
        const measured = f.pending / dt;
        const tau = measured < f.rate ? FEED_FALL_SHARE * f.tau : f.tau;
        f.rate += (measured - f.rate) * (1 - Math.exp(-dt / tau));
        if (edd > 0) f.rate = Math.min(f.rate, MDOT_MAX * edd);
        f.pending = 0;
        f.since = world.t;
      }
      feedsDue = Math.min(feedsDue, f.since + f.tau / 16);
      const fed = edd > 0 ? f.rate / edd : 0;
      const meta = world.meta[j]!;
      if (f.shown === null && !(fed >= FEED_ON)) {
        if (!(fed > 0.01 * FEED_OFF)) feeds.delete(holeId);
        continue;
      }
      if (f.shown !== null && fed < FEED_OFF) {
        // Rev 9: below the floor for a whole orbit, not one noisy reading, before it goes: the
        // debris trickles back in bursts, and a disk that went and came back flickered.
        // Meanwhile it goes on dimming with the rate (below).
        if (f.lowSince === null) f.lowSince = world.t;
        if (world.t - f.lowSince >= FEED_OFF_HOLD * f.tau) {
          // The meal is over: the hole goes back to the disk it had (none, or its own).
          world.meta[j] = { ...meta, disk: f.own };
          f.shown = null;
          f.lowSince = null;
          f.onSince = null;
          f.rising = false;
          continue;
        }
      } else f.lowSince = null;
      // Rev 11: the fed rate shown rises geometrically from FEED_RISE_FROM over riseTime after the
      // disk appears, so that its light fades in rather than switching on. Every step of the rise
      // is written, its last one too; after it, only changes of FEED_STEP are.
      if (f.shown === null || f.onSince === null) {
        f.onSince = world.t;
        f.rising = true;
      }
      const rise = riseTime > 0 ? Math.min(1, (world.t - f.onSince) / riseTime) : 1;
      const exact = f.rising;
      f.rising = rise < 1;
      if (f.rising) feedsDue = Math.min(feedsDue, world.t + riseTime / FEED_RISE_TICKS);
      // Never zero (a scene's disk must have a positive rate): the held disk can reach a rate of none.
      const from = Math.min(fed, FEED_RISE_FROM);
      const shownFed = rise >= 1 || !(from > 0) ? fed : from * Math.pow(fed / from, rise);
      const mdot = Math.min(MDOT_MAX, Math.max(1e-6, (f.own ? f.own.mdot : 0) + shownFed));
      if (f.shown && !exact && mdot < FEED_STEP * f.shown.mdot && mdot > f.shown.mdot / FEED_STEP) continue;
      const disk: DiskSpec = f.own
        ? { ...f.own, mdot }
        : { mdot, outer: Math.min(1e6, Math.max(FED_DISK_MIN_M, (FED_DISK_RING_SHARE * f.ring) / m)), displayKelvin: FED_DISK_KELVIN };
      world.meta[j] = { ...meta, disk };
      f.shown = disk;
    }
  }

  function applyPool(r: TdePoolReport): void {
    // The disk is fed by the rest mass that fell in (Rev 5): the energy at infinity can be negative
    // for gas from a spinning hole's ergosphere, and the hole's own mass is the accrete command's.
    for (const a of r.accreted ?? []) {
      if (!a || typeof a.holeId !== 'string') continue;
      const rest = typeof a.rest === 'number' && Number.isFinite(a.rest) ? a.rest : a.mass;
      if (Number.isFinite(rest)) feed(a.holeId, rest, r.poolId);
    }
    for (const a of r.absorbed ?? []) {
      const i = world.indexOf(a.bodyId);
      if (i < 0 || !(a.mass > 0) || !finite3(a.momentum)) continue;
      const m = world.mass[i]!;
      // The gas that fell onto a star or planet brings its mass and its momentum.
      for (let c = 0; c < 3; c++) world.vel[3 * i + c] = (m * world.vel[3 * i + c]! + a.momentum[c]!) / (m + a.mass);
      world.mass[i] = m + a.mass;
    }
    const g = ghosts.get(r.poolId);
    if (!g) return;
    const i = world.indexOf(r.poolId);
    if (i < 0) {
      ghosts.delete(r.poolId);
      return;
    }
    if (r.condensed && r.condensed.mass > 0 && finite3(r.condensed.pos) && finite3(r.condensed.vel)) {
      // The core came through: the body is that star again, a point from here on.
      const lag = world.t - r.t;
      world.mass[i] = r.condensed.mass;
      for (let c = 0; c < 3; c++) {
        world.pos[3 * i + c] = r.condensed.pos[c]! + r.condensed.vel[c]! * lag;
        world.vel[3 * i + c] = r.condensed.vel[c]!;
      }
      stateOf(r.poolId, 'passed');
      release(r.poolId);
      return;
    }
    if (r.retired) {
      // Nothing is left of it but what the holes took and what flew away.
      ghosts.delete(r.poolId);
      watches.delete(r.poolId);
      world.removeBody(i);
      return;
    }
    if (!finite3(r.com) || !finite3(r.comVel)) return;
    g.reported = true;
    g.t = Number.isFinite(r.t) ? r.t : world.t;
    for (let c = 0; c < 3; c++) {
      g.com[c] = r.com[c]!;
      g.vel[c] = r.comVel[c]!;
    }
    const left = r.bound + r.unbound;
    if (left > 0 && Number.isFinite(left)) world.mass[i] = left;
    moveGhosts();
  }

  return {
    afterStep(): void {
      if (ghosts.size > 0) moveGhosts();
      if (feeds.size > 0) updateFeeds();
      watch();
    },

    claims(w: World, index: number): boolean {
      // From the moment it is asked for (Rev 2): an unclaimed ghost could be captured or collide
      // in the same advance, before the main thread has seeded its gas from `resolving`.
      return ghosts.size > 0 && ghosts.has(w.meta[index]!.id);
    },

    onCommand(cmd: SimCommand): void {
      if (cmd.type === 'load') {
        watches.clear();
        ghosts.clear();
        feeds.clear();
        feedsDue = Infinity;
      } else if (cmd.type === 'editBody' && cmd.patch.disk !== undefined) {
        // The visitor set this hole's disk: that is its own disk from now on, fed or not.
        const f = feeds.get(cmd.id);
        if (f) {
          f.own = cmd.patch.disk;
          f.shown = null;
          f.lowSince = null;
          f.onSince = null;
          f.rising = false;
        }
      } else if (cmd.type === 'removeBody') {
        feeds.delete(cmd.id);
        ghosts.delete(cmd.id);
        watches.delete(cmd.id);
        for (const [id, mine] of [...watches]) if (mine.delete(cmd.id) && mine.size === 0) watches.delete(id);
      }
    },

    onReport(payload: unknown): void {
      const p = payload as TdePayload | null;
      if (!p || typeof p !== 'object') return;
      // A report about gas of a scene loaded before this one: its pool ids may be this scene's body ids.
      if ((p.kind === 'pools' || p.kind === 'refused') && p.scene !== scene) return;
      if (p.kind === 'ready') {
        heard = true;
        fluidReady = p.available === true;
      } else if (p.kind === 'refused') {
        if (typeof p.bodyId !== 'string' || !ghosts.has(p.bodyId)) return;
        stateOf(p.bodyId, 'passed');
        release(p.bodyId);
      } else if (p.kind === 'pools' && Array.isArray(p.reports)) {
        for (const r of p.reports) if (r && typeof r.poolId === 'string') applyPool(r);
      }
    },

    snapshot(_w: World, extras: Record<string, unknown>): void {
      const encounters: TdeEncounter[] = [];
      for (const [bodyId, mine] of watches) {
        // A star's encounter that acted (turned into gas, swallowed) is listed first, so that a
        // reader who takes the first one for a body (`find`) gets it (Rev 8).
        const list = [...mine.values()].sort((a, b) => acted(b) - acted(a));
        for (const w of list) {
          encounters.push({ bodyId, heavyId: w.heavyId, tidalRadius: w.tidalRadius, periapsis: w.periapsis, beta: w.beta, fate: w.fate, state: w.state, t: w.t, ...(w.comparable ? { comparable: true } : {}) });
        }
      }
      const resolving: TdeResolving[] = [];
      for (const g of ghosts.values()) if (!g.reported) resolving.push(g.start);
      const extra: TdeExtra = { scene, encounters, resolving, fluid: fluidReady, heard };
      extras[TDE_SYSTEM_ID] = extra;
    },
  };
}

export const systems: SimSystemDef[] = [{ id: TDE_SYSTEM_ID, order: TDE_ORDER, create: createTdeSystem }];
