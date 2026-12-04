// Tests for the scene views' pure parts: the arbiter that lets only one stage animate at a time,
// and the helpers for scene ids, palettes and play mode's progress.

import { describe, expect, it } from 'vitest';
import { emptySong, newSection } from '../../../src/state';
import { createArbiter, type StageKind } from '../../../src/ui/scene/arbiter';
import { nextScene, playProgress, resolveScene, wrapPalette } from '../../../src/ui/scene/sceneMath';

function tracker() {
  const log: string[] = [];
  let running = 0;
  let most = 0;
  const on = (name: string) => (active: boolean) => {
    running += active ? 1 : -1;
    most = Math.max(most, running);
    log.push(`${name}:${active ? 'on' : 'off'}`);
  };
  return { log, on, get running() { return running; }, get most() { return most; } };
}

describe('stage arbiter', () => {
  it('lets the highest-ranked visible claim animate, and hands back on release', () => {
    const a = createArbiter();
    const t = tracker();
    const dock = a.claim('dock', t.on('dock'));
    expect(dock.active).toBe(true);
    const view = a.claim('view', t.on('view'));
    expect(dock.active).toBe(false);
    expect(view.active).toBe(true);
    const play = a.claim('play', t.on('play'));
    expect(view.active).toBe(false);
    expect(play.active).toBe(true);
    play.release();
    expect(view.active).toBe(true);
    view.release();
    expect(dock.active).toBe(true);
    expect(t.most).toBe(1);
    expect(t.log).toEqual(['dock:on', 'dock:off', 'view:on', 'view:off', 'play:on', 'play:off', 'view:on', 'view:off', 'dock:on']);
  });

  it('skips claims that cannot be seen', () => {
    const a = createArbiter();
    const t = tracker();
    const dock = a.claim('dock', t.on('dock'));
    const view = a.claim('view', t.on('view'), false);
    expect(dock.active).toBe(true);
    expect(view.active).toBe(false);
    view.setVisible(true);
    expect(view.active).toBe(true);
    expect(dock.active).toBe(false);
    dock.setVisible(false);
    view.setVisible(false);
    expect(a.list().every((c) => !c.active)).toBe(true);
    dock.setVisible(true);
    expect(dock.active).toBe(true);
    expect(t.most).toBe(1);
  });

  it('gives a tie to the newest claim and ranks a recording above everything', () => {
    const a = createArbiter();
    const t = tracker();
    const first = a.claim('view', t.on('v1'));
    const second = a.claim('view', t.on('v2'));
    expect(first.active).toBe(false);
    expect(second.active).toBe(true);
    const rec = a.claim('record', t.on('rec'));
    const play = a.claim('play', t.on('play'));
    expect(rec.active).toBe(true);
    expect(play.active).toBe(false);
    rec.release();
    expect(play.active).toBe(true);
    expect(t.most).toBe(1);
  });

  it('turns the old stage off before the new one on, and ignores a second release', () => {
    const a = createArbiter();
    const order: string[] = [];
    const kinds: StageKind[] = ['dock', 'view', 'play', 'record'];
    const claims = kinds.map((k) => a.claim(k, (on) => order.push(`${k}:${on ? 'on' : 'off'}`)));
    expect(order).toEqual(['dock:on', 'dock:off', 'view:on', 'view:off', 'play:on', 'play:off', 'record:on']);
    claims[3]!.release();
    claims[3]!.release();
    claims[3]!.setVisible(true);
    expect(order.slice(-2)).toEqual(['record:off', 'play:on']);
    expect(a.list().map((c) => c.kind)).toEqual(['dock', 'view', 'play']);
  });
});

describe('scene helpers', () => {
  const ids = ['horizon', 'scope', 'lattice'];
  it('resolves unknown scene ids to the first and cycles through scenes', () => {
    expect(resolveScene('scope', ids)).toBe('scope');
    expect(resolveScene('grid', ids)).toBe('horizon');
    expect(nextScene('horizon', ids)).toBe('scope');
    expect(nextScene('lattice', ids)).toBe('horizon');
    expect(nextScene('grid', ids)).toBe('horizon');
    expect(nextScene('x', [])).toBe('x');
  });
  it('wraps palette indices', () => {
    expect(wrapPalette(3, 8)).toBe(3);
    expect(wrapPalette(9, 8)).toBe(1);
    expect(wrapPalette(-1, 8)).toBe(7);
    expect(wrapPalette(Number.NaN, 8)).toBe(0);
    expect(wrapPalette(5, 0)).toBe(0);
  });
  it('reports play progress through the song', () => {
    const base = emptySong('P');
    const song = { ...base, bpm: 120, sections: [{ ...newSection('Intro', 4) }, { ...newSection('Drop', 4) }] };
    const start = playProgress(song, { playing: false, section: 0, tick: 0, songTick: 0 });
    expect(start).toMatchObject({ fraction: 0, elapsed: 0, total: 16, time: '0:00 / 0:16', section: 'Intro' });
    const mid = playProgress(song, { playing: true, section: 1, tick: 96, songTick: 5 * 96 });
    expect(mid.fraction).toBeCloseTo(5 / 8, 9);
    expect(mid.elapsed).toBeCloseTo(10, 9);
    expect(mid.time).toBe('0:10 / 0:16');
    expect(mid.section).toBe('Drop');
    const past = playProgress(song, { playing: false, section: 7, tick: 0, songTick: 99999 });
    expect(past.fraction).toBe(1);
    expect(past.section).toBe('Intro');
  });
});
