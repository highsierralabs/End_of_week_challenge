// Independent review 5, the router: a level opened from a typed address, a lab shared and then its own, the
// daily hunt after midnight, a `go()` the browser has not finished, and the engine that says it was replaced.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createResilientEngine, type EngineFactories } from '../../src/app/engine';
import { TRAVERSAL_WAIT_MS } from '../../src/app/router';
import type { Engine, ExposureState, Placement } from '../../src/contracts';
import { open, where, type Opened } from './routerkit';

let current: Opened | null = null;
const start = (hash = ''): Opened => {
  current = open(hash);
  return current;
};
afterEach(() => {
  current?.router.dispose();
  current = null;
  vi.useRealTimers();
});

describe('a level opened from a typed address, then the next one', () => {
  it('Next expedition replaces the level: no second campaign, and Back twice does not land on the old level', () => {
    const s = start('');
    s.actions.openLab('block');
    s.b.type('#level=test-block');
    expect(s.b.urls).toEqual(['', '#lab/block', '#campaign', '#level=test-block']);
    s.actions.startLevel('big-void'); // the card's "Next expedition"
    // it used to read: title, lab, campaign, test block, campaign, big void
    expect(s.b.urls).toEqual(['', '#lab/block', '#campaign', '#level=big-void']);
    expect(where(s)).toBe('level:big-void');
    s.b.back();
    expect(where(s)).toBe('campaign');
    s.b.back();
    expect(where(s)).toBe('lab:lab:block');
    s.b.back();
    expect(s.screen.value).toBe('title');
  });

  it('a lab site switch replaces the lab entry wherever the lab was entered from, and pushes nothing', () => {
    const s = start('#campaign');
    s.actions.startLevel('test-block');
    s.b.type('#lab/block'); // the lab typed over a level
    expect(s.b.urls).toEqual(['', '#campaign', '#level=test-block', '#lab/block']);
    const pushes = s.b.pushes;
    s.actions.openLab('cone'); // the site list
    expect(s.b.urls).toEqual(['', '#campaign', '#level=test-block', '#lab/cone']);
    s.actions.openLab('vault');
    expect(s.b.urls.at(-1)).toBe('#lab/vault');
    expect(s.b.urls).toHaveLength(4);
    expect(s.b.pushes).toBe(pushes);
  });

  it('keeps what it did before for the plain cases: the daily hunt under the campaign, the lab off the title', () => {
    const s = start('');
    s.actions.startDaily();
    expect(s.b.urls).toEqual(['', '#campaign', '#daily']);
    s.actions.startLevel('big-void'); // a sibling of the daily hunt: they hang from the same campaign
    expect(s.b.urls).toEqual(['', '#campaign', '#level=big-void']);
    s.actions.openLab('mine');
    expect(s.b.urls).toEqual(['', '#campaign', '#level=big-void', '#lab/mine']);
  });
});

describe('a lab that was shared, then the lab of the page', () => {
  it('a share lab and then #lab/<same site> opens the lab of the page, and the address stays what was typed', () => {
    const s = start('#lab=ok-block');
    expect(where(s)).toBe('lab:lab:block');
    s.b.type('#lab/block');
    // the same site, but not the same lab: the store is asked, and the entry is not written back to the share
    expect(s.calls).toContain('openLab block');
    expect(s.b.location.hash).toBe('#lab/block');
    expect(s.b.urls.at(-1)).toBe('#lab/block');
  });

  it('Back to the share entry opens the share again, and Forward the lab of the page', () => {
    const s = start('#lab=ok-block');
    s.b.type('#lab/block');
    s.b.back();
    expect(s.b.location.hash).toBe('#lab=ok-block');
    expect(s.calls.filter((c) => c.startsWith('openShareLink')).length).toBe(2);
    s.b.forward();
    expect(s.b.location.hash).toBe('#lab/block');
    expect(s.calls.filter((c) => c === 'openLab block').length).toBe(2);
  });

  it('the share that is already on screen is left be when its own address is typed again', () => {
    const s = start('#lab=ok-cone');
    const opened = s.calls.filter((c) => c.startsWith('openShareLink')).length;
    s.b.type('#lab=ok-cone');
    expect(s.calls.filter((c) => c.startsWith('openShareLink')).length).toBe(opened);
    expect(where(s)).toBe('lab:lab:cone');
  });

  it('a lab of the page typed while the lab of the page is on screen starts nothing', () => {
    const s = start('#lab/block');
    const opened = s.calls.filter((c) => c === 'openLab block').length;
    s.b.type('#lab/block');
    expect(s.calls.filter((c) => c === 'openLab block').length).toBe(opened);
  });
});

describe('the daily hunt after midnight', () => {
  it('#daily again, with yesterday\'s hunt on screen, opens today\'s', () => {
    const s = start('#daily');
    expect(where(s)).toBe('level:daily-2026-12-05');
    s.clock.today = '2026-12-06'; // midnight passes
    s.b.type('#daily');
    expect(s.calls.filter((c) => c === 'startDaily').length).toBe(2);
    expect(where(s)).toBe('level:daily-2026-12-06');
    expect(s.b.location.hash).toBe('#daily');
  });

  it('today\'s hunt on screen is left be when #daily is typed again', () => {
    const s = start('#daily');
    s.b.type('#daily');
    expect(s.calls.filter((c) => c === 'startDaily').length).toBe(1);
  });

  it('a store that does not say the date behaves as it did', () => {
    const s = start('#daily');
    (s.store as { today?: () => string }).today = undefined;
    s.clock.today = '2026-12-06';
    s.b.type('#daily');
    expect(s.calls.filter((c) => c === 'startDaily').length).toBe(1);
  });
});

describe('a traversal the browser has not finished', () => {
  it('click Expeditions and at once open another level: the history ends title, campaign, the new level, and the new level stays on screen', () => {
    const s = start('');
    s.actions.openCampaign();
    s.actions.startLevel('test-block');
    expect(s.b.urls).toEqual(['', '#campaign', '#level=test-block']);
    s.b.defer();
    const { pushes, replaces } = s.b;
    s.actions.openCampaign(); // go(-1): the browser has not moved yet
    s.actions.startLevel('big-void'); // and the visitor has clicked again
    // nothing is pushed or written on the entry the browser has not left
    expect(s.b.pushes).toBe(pushes);
    expect(s.b.replaces).toBe(replaces);
    s.b.flush();
    expect(where(s)).toBe('level:big-void');
    expect(s.b.urls).toEqual(['', '#campaign', '#level=big-void']);
    expect(s.b.location.hash).toBe('#level=big-void');
    expect(s.b.index).toBe(2);
    s.b.back();
    expect(where(s)).toBe('campaign');
    s.b.back();
    expect(s.screen.value).toBe('title');
  });

  it('the same without a delay in the browser (the event comes inside the call)', () => {
    const s = start('');
    s.actions.openCampaign();
    s.actions.startLevel('test-block');
    s.actions.openCampaign();
    s.actions.startLevel('how-far-up');
    expect(s.b.urls).toEqual(['', '#campaign', '#level=how-far-up']);
    expect(where(s)).toBe('level:how-far-up');
  });

  it('a second store change while it waits is followed too, once, and the latest wins', () => {
    const s = start('');
    s.actions.openCampaign();
    s.actions.startLevel('test-block');
    s.b.defer();
    s.actions.openCampaign();
    s.actions.startLevel('big-void');
    s.actions.openLab('cone');
    s.b.flush();
    expect(where(s)).toBe('lab:lab:cone');
    expect(s.b.location.hash).toBe('#lab/cone');
    // the lab hangs off the title like the campaign it stands in for: it takes the entry the browser landed on
    expect(s.b.urls.slice(0, 2)).toEqual(['', '#lab/cone']);
    expect(s.router.path()).toEqual({ trail: ['', '#lab/cone'], at: 1 });
  });

  it('a store that has come back to where the browser landed has nothing more to follow', () => {
    const s = start('');
    s.actions.openCampaign();
    s.actions.startLevel('test-block');
    s.b.defer();
    s.actions.openCampaign();
    s.actions.startLevel('big-void');
    s.actions.openCampaign();
    s.b.flush();
    expect(where(s)).toBe('campaign');
    expect(s.b.urls).toEqual(['', '#campaign', '#level=test-block']);
    expect(s.b.location.hash).toBe('#campaign');
  });

  it('a Back the visitor presses while it waits is theirs: the address decides', () => {
    const s = start('');
    s.actions.openCampaign();
    s.actions.startLevel('test-block');
    s.actions.startLevel('big-void');
    s.b.defer();
    s.actions.openCampaign(); // go(-1), pending
    s.b.back(); // and the visitor presses Back too
    s.b.flush();
    expect(s.b.location.hash).toBe('');
    expect(where(s)).toBe('title');
  });

  it('stops waiting if the browser never answers, and follows the store from the entry the browser is on', () => {
    vi.useFakeTimers();
    const s = start('');
    s.actions.openCampaign();
    s.actions.startLevel('test-block');
    s.b.lose = true;
    s.actions.openCampaign(); // the browser does not move and says nothing
    s.actions.startLevel('big-void');
    expect(s.b.urls).toEqual(['', '#campaign', '#level=test-block']);
    vi.advanceTimersByTime(TRAVERSAL_WAIT_MS + 10);
    s.b.lose = false;
    // the router believed the browser was still on the level: it caught up from the entry the browser is on
    expect(s.b.location.hash).toBe('#level=big-void');
    expect(where(s)).toBe('level:big-void');
    expect(s.b.urls.at(-1)).toBe('#level=big-void');
  });

  it('clears its wait with the router', () => {
    vi.useFakeTimers();
    const s = start('');
    s.actions.openCampaign();
    s.actions.startLevel('test-block');
    s.b.lose = true;
    s.actions.openCampaign();
    s.router.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });
});

// ---- the resilient engine says when it has been replaced ----------------------------------------------------

describe('the resilient engine\'s generation', () => {
  const state = (day: number): ExposureState => ({ day, detectorDays: day, muons: day, pressureAnomalyHpa: 0, images: [], peaks: [] });
  const pl = (id: string): Placement => ({ id, padId: 'p', position: [0, 0, 0], azimuthDeg: 0, tiltDeg: 0, size: 'standard' });
  const dead = (): Error => new Error('engine worker failed: could not start');

  function engines() {
    let workerDead = false;
    const make = (name: string, day: { n: number }): Engine => ({
      configure: vi.fn(async () => { day.n = 0; }),
      setPlacements: vi.fn(async () => state(day.n)),
      expose: vi.fn(async (days: number) => {
        if (name === 'worker' && workerDead) throw dead();
        day.n += days;
        return state(day.n);
      }),
      stop: vi.fn(),
      setBarometer: vi.fn(async () => state(day.n)),
      hypothesis: vi.fn(async () => ({ sigma: 1, logLikelihoodRatio: 1 })),
      reconstruct: vi.fn(async () => ({}) as never),
      reset: vi.fn(async () => { day.n = 0; return state(0); }),
      dispose: vi.fn(),
    });
    const worker = make('worker', { n: 0 });
    const local = make('local', { n: 0 });
    const factories: EngineFactories = { worker: () => worker, local: () => local };
    return { engine: createResilientEngine(factories), kill: () => { workerDead = true; } };
  }

  it('is 0 to begin with and one more each time the engine is replaced, once', async () => {
    const { engine, kill } = engines();
    expect(engine.generation).toBe(0);
    await engine.configure({ seed: 1, weather: false, barometer: true } as never);
    await engine.setPlacements([pl('A')]);
    await engine.expose(3);
    expect(engine.generation).toBe(0);
    kill();
    const after = await engine.expose(2); // the worker dies under it; the replacement runs it from its day 0
    expect(engine.generation).toBe(1);
    expect(after.day).toBe(2);
    await engine.expose(2);
    expect(engine.generation).toBe(1);
  });

  it('is already 1 when the call that found the worker dead answers (the store reads it afterwards)', async () => {
    const { engine, kill } = engines();
    await engine.configure({ seed: 1, weather: false, barometer: true } as never);
    kill();
    let seenInside = -1;
    const started = engine.expose(1, { onProgress: () => { seenInside = engine.generation; } });
    await started;
    expect(engine.generation).toBe(1);
    void seenInside;
  });
});
