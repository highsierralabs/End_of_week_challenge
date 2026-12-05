// The worker system that tears planets apart (plan T34, backlog B11). After every integrator step
// it looks at each planet and moon against every hole, star and bigger planet (detect.ts); one
// that has come inside its Roche limit (T21's roche.ts) is taken out of the scene where its
// debris' energies are fixed (at the tidal radius, or at its closest approach on a shallower
// pass: detect.ts), a `notice` event says what happened, and the planet's state at that moment goes to
// the main thread in `extras.roche` (protocol.ts), where the swarm's debris layer lays it out as
// a cloud of test particles that shears into a stream.
//
// The one thing to know before changing anything: the planet is removed whole, its mass with it.
// The debris are massless test particles: from that moment nothing feels the planet's pull, not
// even its own pieces. No core is kept for a gas giant: Jupiter's heavy elements are spread
// through a dilute core rather than a compact one (Wahl et al. 2017, the notes), and a rocky
// planet's iron core is held by its own gravity no better than the rest. `afterStep` allocates
// nothing unless a planet is torn. The event is `torn` (CCR-13), with a `notice` in words beside
// it until the interface captions `torn`.
import { type SimCommand, type SimSystem, type SimSystemDef, type World } from '../../../contracts/sim';
import { planetRigidity } from '../../../physics/tidal/roche';
import { createProbe, probePlanet, tearable } from './detect';
import { ROCHE_KEPT, ROCHE_SYSTEM_ID, type RocheDisruption, type RocheExtra } from './protocol';

/** After the tde system (60): a star it has made a ghost is not a primary here, and the order never matters for a planet. */
export const ROCHE_ORDER = 65;

const KIND_WORD = { blackhole: 'black hole', star: 'star', planet: 'planet', probe: 'probe', cloud: 'cloud' } as const;

/**
 * A body's name as it reads after "the tide of" (Rev 2, visitor QA 3): a proper name as it is
 * ("Sagittarius A*", "Jupiter"); a name that is a description starting with the body's own kind
 * ("Black hole", "Star 2") as a common noun, "the black hole", "the star 2"; the Sun and the
 * Moon with "the". The kind word alone stands in for an empty name.
 */
export function tideOfName(name: string, kind: keyof typeof KIND_WORD): string {
  const word = KIND_WORD[kind];
  const trimmed = name.trim();
  if (trimmed === '') return `the ${word}`;
  if (/^the\s/i.test(trimmed)) return `the${trimmed.slice(3)}`;
  if (trimmed === 'Sun' || trimmed === 'Moon') return `the ${trimmed}`;
  if (trimmed.toLowerCase().startsWith(word)) return `the ${trimmed.charAt(0).toLowerCase()}${trimmed.slice(1)}`;
  return trimmed;
}

/** The sentence a visitor reads when a planet is torn. Reads well whatever the two bodies are called (Rev 2). */
export function tornText(d: Pick<RocheDisruption, 'name' | 'primaryName' | 'primaryKind' | 'rigidity'>): string {
  const what = d.rigidity === 'fluid' ? 'its gas is pulled into a stream' : 'its rock is pulled into a stream';
  return `${d.name} passed inside its Roche limit and was torn apart by the tide of ${tideOfName(d.primaryName, d.primaryKind)}: ${what} of debris.`;
}

/** Systems made so far in this worker: the core makes a new one for each scene it loads, with the next number (as the tde system does). */
let scenesMade = 0;

export function createRocheSystem(): SimSystem {
  const probe = createProbe();
  let scene = ++scenesMade;
  let seq = 0;
  let kept: RocheDisruption[] = [];
  let extra: RocheExtra = { scene, disruptions: kept };

  function tear(w: World, i: number): void {
    const j = probe.primary;
    const mi = w.meta[i]!;
    const mj = w.meta[j]!;
    const d: RocheDisruption = {
      seq: ++seq,
      t: w.t,
      bodyId: mi.id,
      name: mi.name,
      color: mi.color,
      mass: w.mass[i]!,
      radius: w.radius[i]!,
      rigidity: planetRigidity(w.mass[i]!, w.radius[i]!),
      pos: [w.pos[3 * i]!, w.pos[3 * i + 1]!, w.pos[3 * i + 2]!],
      vel: [w.vel[3 * i]!, w.vel[3 * i + 1]!, w.vel[3 * i + 2]!],
      primaryId: mj.id,
      primaryName: mj.name,
      primaryKind: mj.kind,
      primaryMass: w.mass[j]!,
      primaryPos: [w.pos[3 * j]!, w.pos[3 * j + 1]!, w.pos[3 * j + 2]!],
      primaryVel: [w.vel[3 * j]!, w.vel[3 * j + 1]!, w.vel[3 * j + 2]!],
      rocheLimit: probe.limit,
      distance: probe.distance,
    };
    kept = [...kept, d].slice(-ROCHE_KEPT);
    extra = { scene, disruptions: kept };
    w.removeBody(i);
    w.emit({ type: 'torn', t: d.t, bodyId: d.bodyId, byId: d.primaryId, mass: d.mass });
    // Said in words: the shell captions notices (src/app/events.ts), and leaves 'torn' to this sentence.
    w.emit({ type: 'notice', t: d.t, reason: tornText(d) });
  }

  return {
    afterStep(w: World): void {
      // One planet a step at most: removing a body moves the last one into its place.
      for (let i = 0; i < w.count; i++) {
        if (!tearable(w, i)) continue;
        if (probePlanet(w, i, probe).tear) {
          tear(w, i);
          return;
        }
      }
    },
    onCommand(cmd: SimCommand): void {
      // The core makes the systems afresh for a load; this is for a core that would not.
      if (cmd.type !== 'load') return;
      scene = ++scenesMade;
      seq = 0;
      kept = [];
      extra = { scene, disruptions: kept };
    },
    snapshot(_w: World, extras: Record<string, unknown>): void {
      extras[ROCHE_SYSTEM_ID] = extra;
    },
  };
}

export const systems: SimSystemDef[] = [{ id: ROCHE_SYSTEM_ID, order: ROCHE_ORDER, create: createRocheSystem }];
