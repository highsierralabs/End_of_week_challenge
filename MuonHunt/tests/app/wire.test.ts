// The wiring between store, scene and audio: what the scene is told, in what order, and what its
// events do. Everything here runs against stand-ins (tests/app/fakes.ts).
import { batch, signal } from '@preact/signals';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOME_FLIGHT_MS, MIN_CHIME_MS, REVEAL_SETTLE_MS, STARS_AFTER_CHIME_MS, wire, type Wiring } from '../../src/app/wire';
import { REVEAL_MS } from '../../src/ui/ResultCard';
import { body, exposureOf, fakeAudio, fakeLater, fakeScene, fakeStore, levelOf, peak, placement, resultOf, siteOf } from './fakes';

const TITLE = siteOf('pyramid');
const BLOCK = siteOf('block');
const claimOf = (sign: 'void' | 'dense' = 'void') => ({ center: [1, 2, 3] as [number, number, number], radiusM: 2, sign });

const lastOf = (calls: string[], name: string): string | undefined => calls.filter((c) => c.startsWith(name + ' ')).at(-1);

let wiring: Wiring | null = null;
afterEach(() => {
  wiring?.dispose();
  wiring = null;
  vi.restoreAllMocks();
});

function setup(cardDelayMs?: number, sceneOptions: { resetView?: boolean } = {}) {
  const s = fakeStore();
  const sc = fakeScene(sceneOptions);
  const au = fakeAudio();
  const clock = fakeLater();
  const hidden = signal(false);
  wiring = wire({ store: s.store, scene: sc.scene, audio: au.audio, titleSite: TITLE, hidden, later: clock.later, cardDelayMs });
  return { s, sc, au, clock, hidden, wiring };
}

/** a store in a level of the block site, as the store leaves it after startLevel */
function enterLevel(s: ReturnType<typeof fakeStore>, pads = ['trench']) {
  const lv = levelOf('one', 'block', pads);
  batch(() => {
    s.level.value = lv;
    s.site.value = BLOCK;
    s.screen.value = 'level';
  });
  return lv;
}

describe('the site and the mode', () => {
  it('shows the title site in title mode first, and only once, at boot', () => {
    const { sc } = setup();
    expect(sc.calls.slice(0, 2)).toEqual(['setMode title', 'setSite pyramid,']);
    expect(sc.spies.setSite).toHaveBeenCalledTimes(1);
  });

  it('goes into a level with setSite and then setMode play, with the level\'s pads', () => {
    const { s, sc } = setup();
    sc.calls.length = 0;
    enterLevel(s, ['a', 'b']);
    const site = sc.calls.indexOf('setSite block,a+b');
    const mode = sc.calls.indexOf('setMode play');
    expect(site).toBeGreaterThanOrEqual(0);
    expect(mode).toBeGreaterThan(site);
  });

  it('goes back to the title with setMode first, so the camera does not swing round', () => {
    const { s, sc } = setup();
    enterLevel(s);
    sc.calls.length = 0;
    batch(() => {
      s.screen.value = 'title';
      s.level.value = null;
      s.site.value = null;
    });
    expect(sc.calls.slice(0, 2)).toEqual(['setMode title', 'setSite pyramid,']);
  });

  it('does not rebuild the same site when only the mode changes', () => {
    const { s, sc, wiring: w } = setup();
    // a lab on the title's own site with every pad open: nothing to rebuild on the way in or out
    batch(() => {
      s.level.value = levelOf('lab', 'pyramid', []);
      s.site.value = TITLE;
      s.screen.value = 'lab';
    });
    expect(w.stats().siteBuilds).toBe(1);
    expect(sc.spies.setMode).toHaveBeenLastCalledWith('play');
    batch(() => {
      s.site.value = null;
      s.level.value = null;
      s.screen.value = 'title';
    });
    expect(w.stats().siteBuilds).toBe(1);
    expect(sc.spies.setMode).toHaveBeenLastCalledWith('title');
  });

  it('rebuilds when the same site opens with different pads', () => {
    const { s, wiring: w } = setup();
    s.level.value = levelOf('a', 'block', ['x']);
    s.site.value = BLOCK;
    expect(w.stats().siteBuilds).toBe(2);
    s.level.value = levelOf('b', 'block', ['y']);
    expect(w.stats().siteBuilds).toBe(3);
    s.level.value = levelOf('c', 'block', ['y']);
    expect(w.stats().siteBuilds).toBe(3);
  });

  it('sends everything again after a site is built, because setSite empties the scene', () => {
    const { s, sc } = setup();
    s.placements.value = [placement('A')];
    s.selected.value = 'A';
    s.exposure.value = exposureOf([peak(9)]);
    s.claim.value = claimOf('dense');
    s.revealed.value = [body('room')];
    s.running.value = true;
    sc.calls.length = 0;
    enterLevel(s);
    const after = sc.calls.slice(sc.calls.indexOf('setSite block,trench'));
    for (const expected of ['setDetectors A,A', 'setExposing true', 'setPeaks 1,true', 'setRecon none,false', 'setClaim dense,false', 'reveal room']) {
      expect(after, expected).toContain(expected);
    }
  });
});

describe('store to scene', () => {
  it('mirrors telescopes and the selection', () => {
    const { s, sc } = setup();
    s.placements.value = [placement('A'), placement('B', 'p2')];
    s.selected.value = 'B';
    expect(sc.calls.at(-1)).toBe('setDetectors A+B,B');
  });

  it('mirrors counting', () => {
    const { s, sc } = setup();
    s.running.value = true;
    expect(sc.calls.at(-1)).toBe('setExposing true');
    s.running.value = false;
    expect(sc.calls.at(-1)).toBe('setExposing false');
  });

  it('shows sight lines when the view says so, and does not repeat an unchanged set', () => {
    const { s, sc } = setup();
    s.exposure.value = exposureOf([peak(6)]);
    expect(lastOf(sc.calls, 'setPeaks')).toBe('setPeaks 1,true');
    const n = sc.spies.setPeaks.mock.calls.length;
    s.exposure.value = exposureOf([peak(6.04)]);
    s.view.value = { ...s.view.value, imageMode: 'counts' };
    expect(sc.spies.setPeaks.mock.calls.length).toBe(n);
    s.view.value = { ...s.view.value, showBeams: false };
    expect(lastOf(sc.calls, 'setPeaks')).toBe('setPeaks 1,false');
    s.exposure.value = exposureOf([peak(6), peak(7, 0.4)]);
    expect(lastOf(sc.calls, 'setPeaks')).toBe('setPeaks 2,false');
  });

  it('shows the 3D picture only when there is one and the view asks for it', () => {
    const { s, sc } = setup();
    const picture = { min: [0, 0, 0], dims: [1, 1, 1], voxelM: 1, delta: new Float32Array(1), coverage: new Float32Array(1), voidPeak: null, densePeak: null };
    s.recon.value = picture as never;
    expect(sc.calls.at(-1)).toBe('setRecon picture,false');
    s.view.value = { ...s.view.value, showRecon: true };
    expect(sc.calls.at(-1)).toBe('setRecon picture,true');
    s.recon.value = null;
    expect(sc.calls.at(-1)).toBe('setRecon none,false');
    expect(sc.spies.setRecon).toHaveBeenLastCalledWith(null, { visible: false, threshold: 0.35, slice: null });
  });

  it('lets the marker be dragged until the answer is in', () => {
    const { s, sc } = setup();
    s.claim.value = claimOf();
    expect(sc.calls.at(-1)).toBe('setClaim void,true');
    s.result.value = resultOf();
    expect(sc.calls.at(-1)).toBe('setClaim void,false');
    s.result.value = null;
    s.revealed.value = [body('room')];
    expect(lastOf(sc.calls, 'setClaim')).toBe('setClaim void,false');
    s.claim.value = null;
    expect(sc.calls.at(-1)).toBe('setClaim none,false');
  });

  it('copies the marker so the scene never holds the store\'s own arrays', () => {
    const { s, sc } = setup();
    const claim = claimOf();
    s.claim.value = claim;
    const sent = sc.spies.setClaim.mock.calls.at(-1)![0]!;
    expect(sent.center).toEqual([1, 2, 3]);
    expect(sent.center).not.toBe(claim.center);
  });
});

describe('the dig opens the stone', () => {
  it('reveals at once after a dig, and hides again when the level resets', () => {
    const { s, sc, wiring: w } = setup();
    enterLevel(s);
    s.result.value = resultOf();
    s.revealed.value = [body('room')];
    expect(sc.calls.at(-1)).toBe('reveal room');
    expect(w.stats().reveals).toBe(1);
    s.revealed.value = null;
    expect(sc.calls.at(-1)).toBe('reveal null');
  });

  it('reveals an empty list too: the level had nothing hidden and the stone is open', () => {
    const { s, sc } = setup();
    enterLevel(s);
    s.revealed.value = [];
    expect(sc.calls.at(-1)).toBe('reveal empty');
  });

  it('counts a reveal as done when the scene says it is over', async () => {
    const { s, wiring: w } = setup();
    enterLevel(s);
    s.revealed.value = [body('room')];
    await Promise.resolve();
    await Promise.resolve();
    expect(w.stats().revealsDone).toBe(1);
  });

  it('in the lab, waits for edits to settle and never shows the same bodies twice', () => {
    const { s, sc, clock } = setup();
    batch(() => {
      s.level.value = levelOf('lab', 'block');
      s.site.value = BLOCK;
      s.screen.value = 'lab';
    });
    sc.spies.reveal.mockClear();
    for (let x = 0; x < 6; x++) {
      s.revealed.value = [body('room', x)];
      clock.advance(100);
    }
    expect(sc.spies.reveal).not.toHaveBeenCalled();
    clock.advance(REVEAL_SETTLE_MS);
    expect(sc.spies.reveal).toHaveBeenCalledTimes(1);
    s.revealed.value = [body('room', 5)];
    clock.advance(REVEAL_SETTLE_MS * 2);
    expect(sc.spies.reveal).toHaveBeenCalledTimes(1);
  });

  it('in the lab, a hide is immediate and drops a pending show', () => {
    const { s, sc, clock } = setup();
    batch(() => {
      s.level.value = levelOf('lab', 'block');
      s.site.value = BLOCK;
      s.screen.value = 'lab';
    });
    sc.spies.reveal.mockClear();
    s.revealed.value = [body('room')];
    s.revealed.value = null;
    expect(sc.spies.reveal).toHaveBeenLastCalledWith(null);
    clock.advance(REVEAL_SETTLE_MS * 2);
    expect(sc.spies.reveal).toHaveBeenCalledTimes(1);
  });
});

describe('scene events', () => {
  it('turns a pad, a telescope and a marker drag into store actions', () => {
    const { s, sc } = setup();
    sc.emit({ type: 'pad', padId: 'trench' });
    sc.emit({ type: 'detector', id: 'A' });
    sc.emit({ type: 'claim-move', center: [4, 5, 6] });
    expect(s.actions.addDetector).toHaveBeenCalledWith('trench');
    expect(s.actions.select).toHaveBeenCalledWith('A');
    expect(s.actions.updateClaim).toHaveBeenCalledWith({ center: [4, 5, 6] });
  });

  it('ticks the audio for each muon-hit', () => {
    const { sc, au, wiring: w } = setup();
    sc.emit({ type: 'muon-hit', detectorId: 'A' });
    sc.emit({ type: 'muon-hit', detectorId: 'A' });
    expect(au.spy.tick).toHaveBeenCalledTimes(2);
    expect(w.stats().ticks).toBe(2);
  });

  it('survives an action that throws', () => {
    const { s, sc, wiring: w } = setup();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    s.actions.addDetector.mockImplementation(() => {
      throw new Error('boom');
    });
    expect(() => sc.emit({ type: 'pad', padId: 'x' })).not.toThrow();
    expect(w.stats().errors).toBe(1);
    expect(w.stats().lastError).toContain('boom');
  });
});

describe('sound', () => {
  it('follows the mute setting, and goes quiet while the page is hidden', () => {
    const { s, au, hidden } = setup();
    expect(au.spy.setMuted).toHaveBeenLastCalledWith(false);
    s.view.value = { ...s.view.value, muted: true };
    expect(au.spy.setMuted).toHaveBeenLastCalledWith(true);
    s.view.value = { ...s.view.value, muted: false };
    hidden.value = true;
    expect(au.spy.setMuted).toHaveBeenLastCalledWith(true);
    hidden.value = false;
    expect(au.spy.setMuted).toHaveBeenLastCalledWith(false);
  });

  it('plays the wind in a level or the lab and not on the title or the campaign', () => {
    const { s, au } = setup();
    expect(au.spy.ambience).toHaveBeenLastCalledWith(false);
    s.screen.value = 'campaign';
    expect(au.spy.ambience).toHaveBeenLastCalledWith(false);
    s.screen.value = 'level';
    expect(au.spy.ambience).toHaveBeenLastCalledWith(true);
    s.screen.value = 'lab';
    expect(au.spy.ambience).toHaveBeenLastCalledWith(true);
    s.screen.value = 'title';
    expect(au.spy.ambience).toHaveBeenLastCalledWith(false);
  });

  it('says nothing at boot, and plays a page sound for each change of screen or level', () => {
    const { s, au } = setup();
    expect(au.played).toEqual([]);
    s.screen.value = 'campaign';
    expect(au.played).toEqual(['page']);
    batch(() => {
      s.level.value = levelOf('one', 'block');
      s.screen.value = 'level';
    });
    expect(au.played).toEqual(['page', 'page']);
    s.level.value = levelOf('two', 'block');
    expect(au.played).toEqual(['page', 'page', 'page']);
    // the same level again (a retry) is not a page turn
    s.level.value = levelOf('two', 'block');
    expect(au.played).toHaveLength(3);
  });

  it('places with a thunk when a telescope is added, not when one is removed or the list resets', () => {
    const { s, au } = setup();
    s.placements.value = [placement('A')];
    expect(au.played).toEqual(['place']);
    s.placements.value = [placement('A'), placement('B', 'p2')];
    expect(au.played).toEqual(['place', 'place']);
    s.placements.value = [placement('A')];
    s.placements.value = [];
    expect(au.played).toEqual(['place', 'place']);
  });

  it('clicks once when counting starts', () => {
    const { s, au } = setup();
    s.running.value = true;
    s.running.value = false;
    s.running.value = true;
    expect(au.played).toEqual(['click', 'click']);
  });

  it('digs, then chimes, then plays the stars for a right answer with stars', () => {
    const { s, au, clock } = setup();
    s.result.value = resultOf({ correct: true, stars: 2 });
    expect(au.played).toEqual(['dig']);
    // nothing until the result card appears: the interface's own wait for the stone to open
    clock.advance(REVEAL_MS - 1);
    expect(au.played).toEqual(['dig']);
    clock.advance(1);
    expect(au.played).toEqual(['dig', 'find']);
    clock.advance(STARS_AFTER_CHIME_MS);
    expect(au.played).toEqual(['dig', 'find', 'star']);
  });

  it('digs and then misses for a wrong answer, with no stars', () => {
    const { s, au, clock } = setup();
    s.result.value = resultOf({ correct: false, stars: 0 });
    clock.advance(REVEAL_MS + STARS_AFTER_CHIME_MS + 100);
    expect(au.played).toEqual(['dig', 'miss']);
  });

  it('chimes soon after the thud when the card does not wait (reduced motion)', () => {
    const { s, au, clock } = setup(0);
    s.result.value = resultOf({ correct: true, stars: 3 });
    clock.advance(MIN_CHIME_MS - 1);
    expect(au.played).toEqual(['dig']);
    clock.advance(1);
    expect(au.played).toEqual(['dig', 'find']);
    clock.advance(STARS_AFTER_CHIME_MS);
    expect(au.played).toEqual(['dig', 'find', 'star']);
  });

  it('drops the chime if the result is put away or the level changes first', () => {
    const { s, au, clock } = setup();
    s.result.value = resultOf();
    s.result.value = null;
    clock.advance(REVEAL_MS + STARS_AFTER_CHIME_MS + 100);
    expect(au.played).toEqual(['dig']);
    expect(clock.count()).toBe(0);
  });
});

describe('errors and teardown', () => {
  it('keeps the other effects going when one throws, and counts it', () => {
    const { s, sc, wiring: w } = setup();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    sc.spies.setDetectors.mockImplementationOnce(() => {
      throw new Error('gl lost');
    });
    s.placements.value = [placement('A')];
    s.running.value = true;
    expect(w.stats().errors).toBe(1);
    expect(sc.calls.at(-1)).toBe('setExposing true');
    // and the throwing effect still works on the next change
    s.placements.value = [placement('A'), placement('B', 'p2')];
    expect(sc.calls).toContain('setDetectors A+B,null');
  });

  it('stops everything on dispose', () => {
    const { s, sc, au, clock, wiring: w } = setup();
    s.result.value = resultOf();
    expect(clock.count()).toBeGreaterThan(0);
    w.dispose();
    expect(clock.count()).toBe(0);
    expect(sc.hasHandler()).toBe(false);
    const before = sc.calls.length;
    const played = au.played.length;
    s.placements.value = [placement('A')];
    s.screen.value = 'level';
    expect(sc.calls.length).toBe(before);
    expect(au.played.length).toBe(played);
    w.dispose();
  });

  it('records the sounds it asked for, newest last, at most 60', () => {
    const { s, wiring: w } = setup();
    for (let i = 0; i < 80; i++) {
      s.running.value = true;
      s.running.value = false;
    }
    expect(w.stats().sounds).toHaveLength(60);
  });
});

describe('the camera', () => {
  it('stays with the scene on the way into a level (the scene glides in by itself)', () => {
    const { s, sc, wiring: w } = setup();
    enterLevel(s);
    expect(sc.spies.flyTo).not.toHaveBeenCalled();
    expect(w.stats().homeFlights).toBe(0);
  });

  it('goes back to the site\'s opening view when the same level starts over (Try again)', () => {
    const { s, sc, wiring: w } = setup();
    enterLevel(s);
    s.exposure.value = exposureOf([peak(6)]);
    // what the store does for a retry: the same level and site, with the attempt reset
    batch(() => {
      s.exposure.value = null;
      s.placements.value = [];
      s.result.value = null;
    });
    expect(sc.spies.flyTo).toHaveBeenCalledTimes(1);
    expect(sc.spies.flyTo).toHaveBeenCalledWith({ target: [0, 0, 0], distance: 10, azimuthDeg: 0, elevationDeg: 10 }, HOME_FLIGHT_MS);
    expect(w.stats().homeFlights).toBe(1);
  });

  it('goes back when another level opens on the same site with the same pads (nothing is rebuilt)', () => {
    const { s, sc, wiring: w } = setup();
    enterLevel(s, ['trench']);
    const builds = w.stats().siteBuilds;
    s.level.value = levelOf('two', 'block', ['trench']);
    expect(w.stats().siteBuilds).toBe(builds);
    expect(sc.spies.flyTo).toHaveBeenCalledTimes(1);
  });

  it('leaves it to the scene when the site is rebuilt (the new site starts at its opening view)', () => {
    const { s, sc } = setup();
    enterLevel(s, ['trench']);
    s.level.value = levelOf('two', 'block', ['other']);
    expect(sc.spies.flyTo).not.toHaveBeenCalled();
  });

  it('does nothing when counts go to nothing on the title, or while counting goes on', () => {
    const { s, sc } = setup();
    s.exposure.value = exposureOf();
    s.exposure.value = null;
    enterLevel(s);
    s.exposure.value = exposureOf();
    s.exposure.value = exposureOf([peak(5)]);
    expect(sc.spies.flyTo).not.toHaveBeenCalled();
  });
});

describe('the camera, with a scene that can reset its own view', () => {
  it('asks the scene to reset the view, and does not fly it by hand', () => {
    const { s, sc, wiring: w } = setup(undefined, { resetView: true });
    enterLevel(s);
    batch(() => {
      s.exposure.value = null;
      s.placements.value = [];
    });
    s.exposure.value = exposureOf();
    batch(() => {
      s.exposure.value = null;
    });
    expect(sc.spies.resetView).toHaveBeenCalledWith(HOME_FLIGHT_MS);
    expect(sc.spies.flyTo).not.toHaveBeenCalled();
    expect(w.stats().homeFlights).toBe(sc.spies.resetView.mock.calls.length);
  });

  it('does it for another level on the same site, and not when the site is rebuilt', () => {
    const { s, sc } = setup(undefined, { resetView: true });
    enterLevel(s, ['trench']);
    s.level.value = levelOf('two', 'block', ['trench']);
    expect(sc.spies.resetView).toHaveBeenCalledTimes(1);
    s.level.value = levelOf('three', 'block', ['elsewhere']);
    expect(sc.spies.resetView).toHaveBeenCalledTimes(1);
  });
});

describe('the marker in the lab and after a finished expedition', () => {
  it('is free in the lab while the hidden things are shown, and locked once an answer is in', () => {
    const { s, sc } = setup();
    batch(() => {
      s.level.value = levelOf('lab', 'block');
      s.site.value = BLOCK;
      s.screen.value = 'lab';
    });
    s.claim.value = claimOf();
    s.revealed.value = [body('room')];
    expect(lastOf(sc.calls, 'setClaim')).toBe('setClaim void,true');
    s.result.value = resultOf();
    expect(lastOf(sc.calls, 'setClaim')).toBe('setClaim void,false');
    // the result put away, the hidden things still shown: free again, as the lab stays open for more tries
    s.result.value = null;
    expect(lastOf(sc.calls, 'setClaim')).toBe('setClaim void,true');
  });

  it('stays locked on a level once the stone is open, even after the result card is put away', () => {
    const { s, sc } = setup();
    enterLevel(s);
    s.claim.value = claimOf();
    expect(lastOf(sc.calls, 'setClaim')).toBe('setClaim void,true');
    batch(() => {
      s.result.value = resultOf();
      s.revealed.value = [body('room')];
    });
    expect(lastOf(sc.calls, 'setClaim')).toBe('setClaim void,false');
    s.result.value = null;
    expect(lastOf(sc.calls, 'setClaim')).toBe('setClaim void,false');
  });
});
