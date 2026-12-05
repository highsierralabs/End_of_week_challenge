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
import { sceneOfStop } from '../../src/tour/engine';
import { TOUR_SCENES } from '../../src/tour/scenes';
import { PENDING_FEATURES, STOPS } from '../../src/tour/stops';

const noteById = new Map<string, PhysicsNote>(notes.map((n) => [n.id, n]));
const registered = new Set<string>([...systems, ...panels, ...tools, ...layers, ...rigs].map((d) => d.id));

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
};

describe('tour stops', () => {
  it('have unique ids and at least one note each', () => {
    expect(new Set(STOPS.map((s) => s.id)).size).toBe(STOPS.length);
    for (const s of STOPS) expect(s.notes.length, s.id).toBeGreaterThan(0);
  });

  it('name only notes that exist', () => {
    for (const s of STOPS) for (const id of s.notes) expect(noteById.has(id), `${s.id}: note ${id}`).toBe(true);
  });

  it('name only scenarios that exist, and start with a scene', () => {
    expect(STOPS[0]!.scene).toBeDefined();
    for (const s of STOPS) {
      if (s.scene && s.scene !== 'current' && 'scenario' in s.scene) {
        const id = s.scene.scenario;
        expect(scenarios.some((d) => d.id === id), `${s.id}: scenario ${id}`).toBe(true);
      }
    }
  });

  it('need only features that are registered, or announced by a plan that is not done yet', () => {
    for (const s of STOPS) {
      for (const id of [...(s.needs ?? []), ...(s.needsAny ?? []), ...(s.panels ?? [])]) {
        if (registered.has(id)) continue;
        const plan = PENDING_FEATURES[id];
        expect(plan, `${s.id}: feature ${id} is neither registered nor pending`).toBeDefined();
        expect(planStatus(plan!), `${s.id}: ${id} should exist now that ${plan} is done`).not.toBe('done');
      }
    }
  });

  it('point the camera only at bodies of their scene', () => {
    STOPS.forEach((s, i) => {
      if (!s.camera) return;
      const where = sceneOfStop(STOPS, i);
      expect(where, s.id).not.toBe('current');
      if (where === 'current' || !('tour' in where.ref)) return;
      const scene = TOUR_SCENES[where.ref.tour].build();
      for (const m of s.camera) expect(scene.bodies.some((b) => b.id === m.target), `${s.id}: ${m.target}`).toBe(true);
    });
  });

  it('have captions of at most 320 characters, in plain sentence case', () => {
    for (const s of STOPS) {
      expect(s.caption.length, s.id).toBeLessThanOrEqual(320);
      expect(s.caption, s.id).toMatch(/^[A-Z]/);
      expect(s.caption, s.id).toMatch(/[.!?]$/);
      // No markup: a star in a name (M87*) is fine, emphasis (*word) is not.
      expect(s.caption, s.id).not.toMatch(/[<>_]|\*\w/);
      // Sentence case in the title: no capital after the first word except names.
      const words = s.title.split(' ').slice(1);
      for (const w of words) expect(/^[A-Z]/.test(w) ? ['M87*', 'Sagittarius', 'S2'].includes(w) : true, `${s.id}: "${w}"`).toBe(true);
      expect(s.title, s.id).toMatch(/^[A-Z]/);
    }
  });

  it('make no numerical claim that is not in their notes or derived here', () => {
    for (const s of STOPS) {
      const text = s.notes.map((id) => {
        const n = noteById.get(id)!;
        return [n.body, ...n.approximations].join(' ');
      }).join(' ');
      const derived = DERIVED[s.id] ?? {};
      for (const number of s.caption.match(/\d[\d,.]*\d|\d/g) ?? []) {
        if (number in derived) {
          derived[number]!();
          continue;
        }
        expect(text.includes(number), `${s.id}: "${number}" is in none of ${s.notes.join(', ')}`).toBe(true);
      }
    }
  });

  it('ring only controls whose names the app gives', () => {
    const timeBar = readFileSync('src/ui/shell/TimeBar.tsx', 'utf8');
    const shell = readFileSync('src/ui/shell/Shell.tsx', 'utf8');
    // A panel's tab is named `Show <title>` or `Hide <title>` by the shell.
    expect(shell).toContain('`Show ${def.title}`');
    expect(shell).toContain('`Hide ${def.title}`');
    const names = new Set([...panels.flatMap((p) => [`Show ${p.title}`, `Hide ${p.title}`]), ...[...timeBar.matchAll(/label="([^"]+)"/g)].map((m) => m[1]!)]);
    for (const s of STOPS) {
      if (!s.highlight) continue;
      expect(s.highlight.some((n) => names.has(n)), `${s.id}: ${s.highlight.join(' / ')}`).toBe(true);
    }
  });

  it('cover the four things the operator asked for', () => {
    const ids = STOPS.map((s) => s.id);
    for (const id of ['horizon', 'bright-side', 'torn', 'chirp']) expect(ids).toContain(id);
  });
});
