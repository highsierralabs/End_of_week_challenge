// Integrity of the drum machine's parameter table, which the panels and the kit presets read.
// Before changing anything here, know that the group order is the panel order: lanes in
// DRUM_LANES order, then Room, then Kit.

import { describe, expect, it } from 'vitest';
import { DRUM_LANES, DRUM_LANE_LABELS } from '../../../src/contracts';
import { DRUM_PARAMS } from '../../../src/dsp/drums';

describe('DRUM_PARAMS', () => {
  it('has unique ids with allowed prefixes, none of them mix.*', () => {
    const ids = DRUM_PARAMS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    const heads = new Set<string>([...DRUM_LANES, 'room', 'kit']);
    for (const id of ids) {
      expect(id.startsWith('mix.')).toBe(false);
      const [head, name, extra] = id.split('.');
      expect(heads.has(head!), id).toBe(true);
      expect(name, id).toMatch(/^[a-z][A-Za-z]*$/);
      expect(extra).toBeUndefined();
    }
    expect(DRUM_PARAMS.length).toBeGreaterThanOrEqual(55);
    expect(DRUM_PARAMS.length).toBeLessThanOrEqual(80);
  });

  it('gives every spec a short label, a group, a hint and a default in range', () => {
    for (const s of DRUM_PARAMS) {
      expect(s.label.length, s.id).toBeGreaterThan(0);
      expect(s.label.length, s.id).toBeLessThanOrEqual(12);
      expect(s.group.length, s.id).toBeGreaterThan(0);
      expect((s.hint ?? '').length, s.id).toBeGreaterThan(0);
      expect(s.min, s.id).toBeLessThan(s.max);
      expect(s.def, s.id).toBeGreaterThanOrEqual(s.min);
      expect(s.def, s.id).toBeLessThanOrEqual(s.max);
      if (s.curve === 'exp') expect(s.min, s.id).toBeGreaterThan(0);
    }
  });

  it('groups by lane in lane order with the lane labels, then Room, then Kit', () => {
    const groups: string[] = [];
    for (const s of DRUM_PARAMS) if (groups[groups.length - 1] !== s.group) groups.push(s.group);
    expect(groups).toEqual([...DRUM_LANES.map((l) => DRUM_LANE_LABELS[l]), 'Room', 'Kit']);
    for (const s of DRUM_PARAMS) {
      const head = s.id.split('.')[0]!;
      const laneIndex = (DRUM_LANES as readonly string[]).indexOf(head);
      if (laneIndex >= 0) expect(s.group).toBe(DRUM_LANE_LABELS[DRUM_LANES[laneIndex]!]);
    }
  });

  it('gives every lane a level, a pan and a decay', () => {
    const ids = new Set(DRUM_PARAMS.map((s) => s.id));
    for (const l of DRUM_LANES) {
      expect(ids.has(`${l}.level`), l).toBe(true);
      expect(ids.has(`${l}.pan`), l).toBe(true);
      expect(ids.has(`${l}.decay`), l).toBe(true);
    }
    for (const id of ['room.size', 'room.gate', 'room.level', 'room.snare', 'room.clap', 'room.toms', 'kit.drive', 'kit.gain']) expect(ids.has(id), id).toBe(true);
  });
});
