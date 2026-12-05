// The tour's content: every stop names real notes, real scenarios and real (or announced)
// features; captions are short and in sentence case; every number in a caption is in one of the
// stop's notes or is worked out here from the code that shows it; highlighted controls exist.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type PhysicsNote } from '../../src/contracts/notes';
import { layers } from '../../src/registry/layers';
import { notes } from '../../src/registry/notes';
import { panels } from '../../src/registry/panels';
import { scenarios } from '../../src/registry/scenarios';
import { systems } from '../../src/registry/systems';
import { rigs, tools } from '../../src/registry/tools';
import { SIM_TIME_S } from '../../src/contracts/units';
import { KNOWN_HOLES } from '../../src/data/blackholes';
import { inSimUnits } from '../../src/data/types';
import { MISSIONS } from '../../src/missions/list';
import { BRANCHES } from '../../src/tour/branches';
import { sceneOfStop } from '../../src/tour/engine';
import { TOUR_SCENES } from '../../src/tour/scenes';
import { PENDING_FEATURES, STOPS } from '../../src/tour/stops';
import { type TourStop } from '../../src/tour/types';

const noteById = new Map<string, PhysicsNote>(notes.map((n) => [n.id, n]));
const registered = new Set<string>([...systems, ...panels, ...tools, ...layers, ...rigs].map((d) => d.id));

/** Rev 4: every track, the main tour and each side branch, with its stops. */
const TRACKS: readonly { readonly id: string; readonly stops: readonly TourStop[] }[] = [{ id: 'main', stops: STOPS }, ...BRANCHES.map((b) => ({ id: b.id, stops: b.stops }))];
const ALL: readonly TourStop[] = TRACKS.flatMap((t) => t.stops);

/** The caption and text of the scenario a stop shows (inherited from the stop before when it names none), whose numbers its owner's tests hold against the scene. */
function scenarioText(stops: readonly TourStop[], index: number): string {
  const where = sceneOfStop(stops, index);
  if (where === 'current' || !('scenario' in where.ref)) return '';
  const id = where.ref.scenario;
  const def = scenarios.find((d) => d.id === id);
  return def ? `${def.caption} ${def.blurb}` : '';
}

/** Light-crossing time of M, the mass as a length, in seconds: G M / c^3 (src/contracts/units.ts). */
const crossingSeconds = (solarMasses: number): number => solarMasses * SIM_TIME_S;
const knownMass = (id: string): number => inSimUnits(KNOWN_HOLES.find((h) => h.id === id)!.mass);

function planStatus(id: string): string | null {
  const file = readdirSync('plans').find((f) => f.startsWith(`${id}-`));
  if (!file) return null;
  const m = /^status:\s*(\S+)/m.exec(readFileSync(`plans/${file}`, 'utf8'));
  return m ? m[1]! : null;
}

/**
 * Numbers in captions that are not printed in the stop's notes, each with the check that
 * derives it (run below). Everything else must appear word for word in a note.
 */
const DERIVED: Readonly<Record<string, Readonly<Record<string, () => void>>>> = {
  horizon: {
    // Shadow radius sqrt(27) M against the horizon's 2 M (notes lens-shadow, kerr-horizon-ergosphere): 2.598.
    '2.6': () => expect(Math.sqrt(27) / 2).toBeCloseTo(2.6, 1),
  },
  inspiral: {
    // The scenario runs at warp 0.05 (plan T25's scenario, changed from 0.02 on 2026-12-05): twenty times slower than real time.
    '20': () => expect(1 / scenarios.find((s) => s.id === 'gw150914')!.warp).toBeCloseTo(20, 9),
  },
  remnant: {
    // About 36 + 31 Suns in, about 63 out (note merger-remnant): about 4 radiated.
    '4': () => expect(36 + 31 - 63).toBe(4),
  },
  kick: {
    // The superkick scenario's own caption, written from its measured remnant (plan T25).
    '3,300': () => expect(scenarios.find((s) => s.id === 'merger-superkick')!.caption).toContain('3,300'),
  },
  // Rev 4, the branches.
  'time-scale': {
    // G M / c^3 with GM_sun = 1.3271244e20 m^3/s^2 (IAU 2015 B3 nominal, src/contracts/units.ts): 4.925 microseconds per solar mass.
    '49': () => expect(crossingSeconds(10) * 1e6).toBeCloseTo(49, 0),
    // Sagittarius A*, 4.297 million solar masses (GRAVITY Collaboration 2022, the catalogue's value): 21.2 s.
    '21': () => expect(crossingSeconds(knownMass('sgr-a-star'))).toBeCloseTo(21, 0),
    // M87*, 6.5 billion solar masses (EHT Collaboration 2019, paper VI): 32,000 s, 8.9 hours.
    '9': () => expect(crossingSeconds(knownMass('m87-star')) / 3600).toBeCloseTo(9, 0),
    // The fall into M87*: its own scenario's text (plan T19's tests recompute it), the horizon 12.5 days away on the ship's clock.
    '12.5': () => expect(scenarios.find((s) => s.id === 'ship-fall-giant')!.blurb).toContain('12.5 days'),
  },
  'time-merger': {
    '20': () => expect(1 / scenarios.find((s) => s.id === 'gw150914')!.warp).toBeCloseTo(20, 9),
  },
};

/** Names that keep their capitals inside a title. */
const NAMES = ['M87*', 'Sagittarius', 'A*', 'S2', 'X-1', 'Hills', 'D'];

describe('tour stops, main tour and side branches', () => {
  it('have unique ids across every track and at least one note each', () => {
    expect(new Set(ALL.map((s) => s.id)).size).toBe(ALL.length);
    for (const s of ALL) expect(s.notes.length, s.id).toBeGreaterThan(0);
  });

  it('name only notes that exist', () => {
    for (const s of ALL) for (const id of s.notes) expect(noteById.has(id), `${s.id}: note ${id}`).toBe(true);
  });

  it('name only scenarios that exist, and each track starts with a scene', () => {
    for (const t of TRACKS) expect(t.stops[0]!.scene, t.id).toBeDefined();
    for (const s of ALL) {
      if (s.scene && s.scene !== 'current' && 'scenario' in s.scene) {
        const id = s.scene.scenario;
        expect(scenarios.some((d) => d.id === id), `${s.id}: scenario ${id}`).toBe(true);
      }
    }
  });

  it('need only features that are registered, or announced by a plan that is not done yet', () => {
    for (const s of ALL) {
      for (const id of [...(s.needs ?? []), ...(s.needsAny ?? []), ...(s.panels ?? [])]) {
        if (registered.has(id)) continue;
        const plan = PENDING_FEATURES[id];
        expect(plan, `${s.id}: feature ${id} is neither registered nor pending`).toBeDefined();
        expect(planStatus(plan!), `${s.id}: ${id} should exist now that ${plan} is done`).not.toBe('done');
      }
    }
  });

  it('point the camera only at bodies of their scene', () => {
    for (const t of TRACKS) {
      t.stops.forEach((s, i) => {
        if (!s.camera) return;
        const where = sceneOfStop(t.stops, i);
        expect(where, s.id).not.toBe('current');
        if (where === 'current' || !('tour' in where.ref)) return;
        const scene = TOUR_SCENES[where.ref.tour].build();
        for (const m of s.camera) expect(scene.bodies.some((b) => b.id === m.target), `${s.id}: ${m.target}`).toBe(true);
      });
    }
  });

  it('have captions of at most 320 characters, in plain sentence case', () => {
    for (const s of ALL) {
      expect(s.caption.length, s.id).toBeLessThanOrEqual(320);
      expect(s.caption, s.id).toMatch(/^[A-Z]/);
      expect(s.caption, s.id).toMatch(/[.!?]$/);
      // No markup: a star in a name (M87*) is fine, emphasis (*word) is not.
      expect(s.caption, s.id).not.toMatch(/[<>_]|\*\w/);
      // Sentence case in the title: no capital after the first word except names.
      const words = s.title.split(' ').slice(1);
      for (const w of words) expect(/^[A-Z]/.test(w) ? NAMES.includes(w) : true, `${s.id}: "${w}"`).toBe(true);
      expect(s.title, s.id).toMatch(/^[A-Z]/);
    }
  });

  it('make no numerical claim that is not in their notes, their scenario\'s own text, or derived here', () => {
    for (const t of TRACKS) {
      t.stops.forEach((s, i) => {
        const text = s.notes.map((id) => {
          const n = noteById.get(id)!;
          return [n.body, ...n.approximations].join(' ');
        }).join(' ') + ' ' + scenarioText(t.stops, i);
        const derived = DERIVED[s.id] ?? {};
        for (const number of s.caption.match(/\d[\d,.]*\d|\d/g) ?? []) {
          if (number in derived) {
            derived[number]!();
            continue;
          }
          expect(text.includes(number), `${s.id}: "${number}" is in none of ${s.notes.join(', ')} nor its scenario`).toBe(true);
        }
      });
    }
  });

  it('ring only controls whose names the app gives', () => {
    const timeBar = readFileSync('src/ui/shell/TimeBar.tsx', 'utf8');
    const shell = readFileSync('src/ui/shell/Shell.tsx', 'utf8');
    // Rev 4: the disruption panel's choice of cooling (plan T23), rung at the branch stop on the ring.
    const disruption = readFileSync('src/ui/tde/DisruptionView.tsx', 'utf8');
    // A panel's tab is named `Show <title>` or `Hide <title>` by the shell.
    expect(shell).toContain('`Show ${def.title}`');
    expect(shell).toContain('`Hide ${def.title}`');
    const labels = (src: string): string[] => [...src.matchAll(/label="([^"]+)"/g)].map((m) => m[1]!);
    const names = new Set([...panels.flatMap((p) => [`Show ${p.title}`, `Hide ${p.title}`]), ...labels(timeBar), ...labels(disruption)]);
    for (const s of ALL) {
      if (!s.highlight) continue;
      expect(s.highlight.some((n) => names.has(n)), `${s.id}: ${s.highlight.join(' / ')}`).toBe(true);
    }
  });

  it('cover the four things the operator asked for', () => {
    const ids = STOPS.map((s) => s.id);
    for (const id of ['horizon', 'bright-side', 'torn', 'chirp']) expect(ids).toContain(id);
  });
});

describe('side branches (Rev 4)', () => {
  it('are the four asked for, with three to five stops each', () => {
    expect(BRANCHES.map((b) => b.id)).toEqual(['spin', 'found', 'time', 'eating']);
    for (const b of BRANCHES) {
      expect(b.stops.length, b.id).toBeGreaterThanOrEqual(3);
      expect(b.stops.length, b.id).toBeLessThanOrEqual(5);
      expect(b.offer, b.id).toMatch(/^[A-Z].*\.$/);
    }
  });

  it('are offered at main stops that exist', () => {
    const ids = new Set(STOPS.map((s) => s.id));
    for (const b of BRANCHES) for (const id of b.from) expect(ids.has(id), `${b.id}: ${id}`).toBe(true);
  });

  it('offer missions that exist in plan T30\'s list', () => {
    const ids = new Set(MISSIONS.map((m) => m.id));
    for (const b of BRANCHES) {
      expect(b.missions.length, b.id).toBeGreaterThan(0);
      for (const id of b.missions) expect(ids.has(id), `${b.id}: mission ${id}`).toBe(true);
    }
  });

  it('give every stop a live line read from the scene', () => {
    for (const b of BRANCHES) for (const s of b.stops) expect(typeof s.live, s.id).toBe('function');
  });

  it('open the real scene of each known hole in "How we found them"', () => {
    const found = BRANCHES.find((b) => b.id === 'found')!;
    const opened = found.stops.map((s) => (s.scene && s.scene !== 'current' && 'scenario' in s.scene ? s.scene.scenario : null));
    for (const id of ['known-cygnus-x-1', 's-stars', 'known-m87-star', 'known-gw150914', 'known-gaia-bh3']) expect(opened).toContain(id);
  });
});

