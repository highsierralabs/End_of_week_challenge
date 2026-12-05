// The mission list of plan T30 as data: ids, texts, notes and needs that exist, scenes that
// validate unchanged, and the panel that plugs it in.
import { describe, expect, it } from 'vitest';
import { validateScene } from '../../src/contracts/scene';
import { leversFor } from '../../src/missions/engine';
import { MISSIONS } from '../../src/missions/list';
import { notes } from '../../src/registry/notes';
import { panels } from '../../src/registry/panels';
import { systems } from '../../src/registry/systems';

describe('the missions', () => {
  it('have unique ids, three hints, a brief, a reason and goals', () => {
    expect(new Set(MISSIONS.map((m) => m.id)).size).toBe(MISSIONS.length);
    expect(MISSIONS.length).toBeGreaterThanOrEqual(8);
    for (const m of MISSIONS) {
      expect(m.hints, m.id).toHaveLength(3);
      expect(m.brief.length, m.id).toBeGreaterThan(40);
      expect(m.why.length, m.id).toBeGreaterThan(80);
      expect(m.goals.length, m.id).toBeGreaterThan(0);
      for (const text of [m.title, m.brief, m.why, ...m.hints, ...m.goals.map((g) => g.text), ...m.bonus.map((g) => g.text)]) {
        // Sentence case and plain text: starts with a capital, no markup.
        expect(text[0], `${m.id}: ${text}`).toMatch(/[A-Z0-9]/);
        expect(text, m.id).not.toMatch(/[<>]/);
      }
    }
  });

  it('link to physics notes that exist', () => {
    const ids = new Set(notes.map((n) => n.id));
    for (const m of MISSIONS) expect(ids.has(m.note), `${m.id} links to ${m.note}`).toBe(true);
  });

  it('need only features this build has a name for', () => {
    const known = new Set([...systems.map((s) => s.id), ...panels.map((p) => p.id)]);
    for (const m of MISSIONS) for (const n of m.needs) expect(known.has(n), `${m.id} needs ${n}`).toBe(true);
  });

  it('build scenes that pass the validator unchanged, at every lever\'s ends and start', () => {
    for (const m of MISSIONS) {
      const ends = [leversFor(m), m.solution.levers, Object.fromEntries(m.levers.map((l) => [l.id, l.kind === 'slider' ? l.min : l.options[0]!.value])), Object.fromEntries(m.levers.map((l) => [l.id, l.kind === 'slider' ? l.max : l.options.at(-1)!.value]))];
      for (const given of ends) {
        const levers = leversFor(m, given);
        const scene = m.build(levers);
        expect(validateScene(scene).repairs, `${m.id} ${JSON.stringify(levers)}`).toEqual([]);
        expect(scene.name.startsWith('Mission: '), m.id).toBe(true);
        expect(m.warp(levers), m.id).toBeGreaterThan(0);
        expect(m.timeLimit(levers), m.id).toBeGreaterThan(0);
      }
    }
  });

  it('plug a panel into the registry', () => {
    expect(panels.find((p) => p.id === 'missions')).toMatchObject({ title: 'Missions', dock: 'left' });
  });
});
