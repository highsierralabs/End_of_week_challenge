// Tests for the step grid's logic (src/ui/editors/drum.ts): velocity cycles, folding, paging and
// the stroke that paints or erases.
//
// Before changing it: the tap cycle (empty, normal, accent, empty) and the hold cycle (soft,
// normal, accent) are what a visitor learns with their thumb; change them only with the plan.

import { describe, expect, it } from 'vitest';
import { DRUM_LANES, type Note } from '../../../src/contracts';
import {
  VELOCITY, applyChanges, canFold, cellVelocity, cellsBetween, cycleStroke, cycleVelocity, endStroke, extendStroke,
  setCell, startStroke, stepsPerPage, tapVelocity, velocityLevel, visibleLanes,
} from '../../../src/ui/editors/drum';

const hit = (p: number, step: number, v = 100): Note => ({ t: step * 6, d: 6, p, v });

describe('velocity', () => {
  it('cycles soft, normal, accent and round again', () => {
    expect(cycleVelocity(VELOCITY.soft)).toBe(VELOCITY.normal);
    expect(cycleVelocity(VELOCITY.normal)).toBe(VELOCITY.accent);
    expect(cycleVelocity(VELOCITY.accent)).toBe(VELOCITY.soft);
  });
  it('reads 110 and above as an accent', () => {
    expect(velocityLevel(110)).toBe('accent');
    expect(velocityLevel(109)).toBe('normal');
    expect(velocityLevel(79)).toBe('soft');
  });
  it('a tap turns a normal hit into an accent and clears the others', () => {
    expect(tapVelocity(100)).toBe(VELOCITY.accent);
    expect(tapVelocity(120)).toBeNull();
    expect(tapVelocity(60)).toBeNull();
  });
});

describe('lanes and pages', () => {
  it('folds to the core lanes plus the used ones, kick first', () => {
    const lanes = visibleLanes([{ notes: [hit(9, 0)] }, { notes: [hit(11, 3)] }], false);
    expect(lanes).toEqual([0, 1, 2, 4, 5, 9, 11]);
    expect(visibleLanes([], true)).toHaveLength(DRUM_LANES.length);
    expect(canFold([{ notes: [] }])).toBe(true);
  });
  it('shows the whole clip when it fits, else the largest page that does', () => {
    expect(stepsPerPage(64, 1300, 16)).toBe(64);
    expect(stepsPerPage(128, 1300, 16)).toBe(64);
    expect(stepsPerPage(16, 310, 36)).toBe(8);
    expect(stepsPerPage(16, 700, 36)).toBe(16);
    expect(stepsPerPage(16, 100, 36)).toBe(8);
  });
});

describe('strokes', () => {
  const base = [hit(0, 0), hit(0, 4, 120), hit(1, 4, 60)];

  it('a tap on an empty cell lights it at the normal velocity', () => {
    const s = startStroke(base, 0, 2);
    expect(s.mode).toBe('paint');
    const notes = applyChanges(base, endStroke(s, base));
    expect(cellVelocity(notes, 0, 2)).toBe(100);
    expect(notes).toHaveLength(4);
  });

  it('a second tap makes an accent, a third clears', () => {
    let notes = applyChanges(base, endStroke(startStroke(base, 0, 0), base));
    expect(cellVelocity(notes, 0, 0)).toBe(120);
    notes = applyChanges(notes, endStroke(startStroke(notes, 0, 0), notes));
    expect(cellVelocity(notes, 0, 0)).toBeNull();
  });

  it('a drag from an empty cell paints every cell it crosses, leaving lit ones as they were', () => {
    let s = startStroke(base, 0, 1);
    s = extendStroke(s, base, 0, 6);
    const notes = applyChanges(base, endStroke(s, base));
    for (const step of [1, 2, 3, 5, 6]) expect(cellVelocity(notes, 0, step)).toBe(100);
    expect(cellVelocity(notes, 0, 4)).toBe(120);
  });

  it('a drag from a lit cell erases, the first cell included', () => {
    let s = startStroke(base, 0, 0);
    expect(s.mode).toBe('erase');
    s = extendStroke(s, base, 0, 5);
    const notes = applyChanges(base, endStroke(s, base));
    expect(cellVelocity(notes, 0, 0)).toBeNull();
    expect(cellVelocity(notes, 0, 4)).toBeNull();
    expect(cellVelocity(notes, 1, 4)).toBe(60);
  });

  it('the right button erases at once', () => {
    const s = startStroke(base, 1, 4, { erase: true });
    expect(cellVelocity(applyChanges(base, endStroke(s, base)), 1, 4)).toBeNull();
  });

  it('a hold cycles the velocity and the release then does nothing more', () => {
    let s = startStroke(base, 0, 0);
    s = cycleStroke(s, base);
    expect(cellVelocity(applyChanges(base, endStroke(s, base)), 0, 0)).toBe(120);
    s = cycleStroke(s, base);
    expect(cellVelocity(applyChanges(base, endStroke(s, base)), 0, 0)).toBe(60);
  });

  it('cellsBetween fills a fast jump', () => {
    expect(cellsBetween({ lane: 0, step: 0 }, { lane: 2, step: 4 })).toHaveLength(5);
  });

  it('keyboard set and clear', () => {
    expect(cellVelocity(setCell(base, 3, 7, 60), 3, 7)).toBe(60);
    expect(cellVelocity(setCell(base, 0, 4, null), 0, 4)).toBeNull();
  });

  it('a note between steps lights its step and goes with it', () => {
    const off = [{ t: 9, d: 3, p: 2, v: 100 }];
    expect(cellVelocity(off, 2, 1)).toBe(100);
    expect(setCell(off, 2, 1, null)).toEqual([]);
  });
});
