// Screens as addresses: what the history holds, what Back does, and that nothing loops. A fake
// browser keeps a real history stack (push, replace, go, popstate), and a fake store changes screens
// the way the real one does.
import { batch, signal } from '@preact/signals';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BAD_LINK_TEXT, createRouter, parseRoute, pathTo, type Router, type RouterStore, type RouterWindow } from '../../src/app/router';
import type { Screen } from '../../src/contracts';

// ---- the fake browser -------------------------------------------------------------------------

class FakeBrowser implements RouterWindow {
  entries: { url: string; state: unknown }[];
  index = 0;
  pathname = '/muon-hunt/';
  search = '';
  pushes = 0;
  replaces = 0;
  private listeners = new Set<(event: { state: unknown }) => void>();
  private queue: (() => void)[] | null = null;

  constructor(hash = '') {
    this.entries = [{ url: this.pathname + hash, state: null }];
    this.history = this.build();
  }

  get location() {
    const url = this.entries[this.index]!.url;
    const i = url.indexOf('#');
    return { hash: i < 0 ? '' : url.slice(i), pathname: this.pathname, search: this.search };
  }

  history: RouterWindow['history'];

  private build(): RouterWindow['history'] {
    const api = {
      pushState: (state: unknown, _title: string, url: string): void => {
        this.pushes++;
        this.entries.splice(this.index + 1);
        this.entries.push({ url, state });
        this.index++;
      },
      replaceState: (state: unknown, _title: string, url: string): void => {
        this.replaces++;
        this.entries[this.index] = { url, state };
      },
      go: (delta: number): void => {
        const next = this.index + delta;
        if (next < 0 || next >= this.entries.length) return;
        this.index = next;
        this.fire();
      },
    };
    // `state` is read live, as in a browser
    return Object.defineProperty(api, 'state', { get: () => this.entries[this.index]!.state }) as RouterWindow['history'];
  }

  addEventListener(_type: 'popstate', listener: (event: { state: unknown }) => void): void {
    this.listeners.add(listener);
  }

  removeEventListener(_type: 'popstate', listener: (event: { state: unknown }) => void): void {
    this.listeners.delete(listener);
  }

  /** deliver popstate events later, as browsers do, instead of at once */
  defer(): void {
    this.queue = [];
  }

  flush(): void {
    const q = this.queue ?? [];
    this.queue = null;
    for (const run of q) run();
  }

  private fire(): void {
    const state = this.entries[this.index]!.state;
    const run = (): void => {
      for (const l of [...this.listeners]) l({ state });
    };
    if (this.queue) this.queue.push(run);
    else run();
  }

  back(): void {
    this.history.go(-1);
  }

  forward(): void {
    this.history.go(1);
  }

  /** the visitor edits the address bar: a new entry with no state of ours */
  type(hash: string): void {
    this.entries.splice(this.index + 1);
    this.entries.push({ url: this.pathname + hash, state: null });
    this.index++;
    this.fire();
  }

  get urls(): string[] {
    return this.entries.map((e) => e.url.slice(this.pathname.length));
  }

  get listenerCount(): number {
    return this.listeners.size;
  }
}
// ---- the fake store ---------------------------------------------------------------------------

const LEVEL_IDS = ['test-block', 'big-void', 'how-far-up'];
const SITE_IDS = ['block', 'pyramid', 'cone', 'mine', 'vault'];

function fakeStore() {
  const screen = signal<Screen>('title');
  const level = signal<{ id: string } | null>(null);
  const site = signal<{ id: string } | null>(null);
  const calls: string[] = [];
  const put = (s: Screen, l: string | null, st: string | null): void => {
    batch(() => {
      screen.value = s;
      level.value = l ? { id: l } : null;
      site.value = st ? { id: st } : null;
    });
  };
  const actions = {
    openTitle: () => { calls.push('openTitle'); put('title', null, null); },
    openCampaign: () => { calls.push('openCampaign'); put('campaign', null, null); },
    startLevel: (id: string) => {
      calls.push(`startLevel ${id}`);
      if (LEVEL_IDS.includes(id)) put('level', id, 'block');
    },
    startDaily: () => { calls.push('startDaily'); put('level', 'daily-2026-12-05', 'pyramid'); },
    openLab: (siteId: string) => { calls.push(`openLab ${siteId}`); put('lab', `lab:${siteId}`, siteId); },
  };
  const sites = Object.fromEntries(SITE_IDS.map((id) => [id, {}]));
  const store = {
    screen, level, site, sites,
    actions: actions as unknown as RouterStore['actions'],
    openChallenge: (hash: string): boolean => {
      const m = /^#challenge=ok-([a-z]+)$/.exec(hash);
      calls.push(`openChallenge ${hash}`);
      if (!m || !SITE_IDS.includes(m[1]!)) return false;
      put('level', `challenge-ok-${m[1]}`, m[1]!);
      return true;
    },
    openShareLink: (hash: string): boolean => {
      const m = /^#lab=ok-([a-z]+)$/.exec(hash);
      calls.push(`openShareLink ${hash}`);
      if (!m || !SITE_IDS.includes(m[1]!)) return false;
      put('lab', `lab:${m[1]}`, m[1]!);
      return true;
    },
  } satisfies RouterStore;
  return { store, calls, actions, screen, level, site };
}

// ---- helpers ----------------------------------------------------------------------------------

let router: Router | null = null;
afterEach(() => {
  router?.dispose();
  router = null;
});

function open(hash = '') {
  const b = new FakeBrowser(hash);
  const s = fakeStore();
  const notify = vi.fn();
  router = createRouter({ store: s.store, win: b, notify });
  router.start();
  return { b, ...s, notify };
}

const where = (s: { screen: { value: Screen }; level: { value: { id: string } | null }; site: { value: { id: string } | null } }): string =>
  `${s.screen.value}${s.level.value ? `:${s.level.value.id}` : ''}`;

// ---- the address grammar ----------------------------------------------------------------------

describe('addresses', () => {
  it('reads every route, and nothing else', () => {
    expect(parseRoute('')).toEqual({ kind: 'title' });
    expect(parseRoute('#')).toEqual({ kind: 'title' });
    expect(parseRoute('#campaign')).toEqual({ kind: 'campaign' });
    expect(parseRoute('#daily')).toEqual({ kind: 'daily' });
    expect(parseRoute('#level=test-block')).toEqual({ kind: 'level', id: 'test-block' });
    expect(parseRoute('#lab/pyramid')).toEqual({ kind: 'lab', site: 'pyramid' });
    expect(parseRoute('#lab=abc_-')).toEqual({ kind: 'share', hash: '#lab=abc_-' });
    expect(parseRoute('#challenge=abc_-')).toEqual({ kind: 'challenge', hash: '#challenge=abc_-' });
    // a bare link prefix still names a link: the store is the one to say it is no good
    expect(parseRoute('#lab=')).toEqual({ kind: 'share', hash: '#lab=' });
    expect(parseRoute('#challenge=')).toEqual({ kind: 'challenge', hash: '#challenge=' });
    for (const bad of ['#nonsense', '#level=', '#level=a b', '#level=../x', '#lab/', '#lab/Block', '#challenge', '#campaign/x']) {
      expect(parseRoute(bad), bad).toBeNull();
    }
  });

  it('puts the campaign above a level, and the title above everything', () => {
    expect(pathTo('')).toEqual(['']);
    expect(pathTo('#campaign')).toEqual(['', '#campaign']);
    expect(pathTo('#level=big-void')).toEqual(['', '#campaign', '#level=big-void']);
    expect(pathTo('#daily')).toEqual(['', '#campaign', '#daily']);
    expect(pathTo('#lab/block')).toEqual(['', '#lab/block']);
    expect(pathTo('#lab=data')).toEqual(['', '#lab=data']);
    expect(pathTo('#challenge=data')).toEqual(['', '#challenge=data']);
    expect(pathTo('#nonsense')).toEqual(['']);
  });
});

// ---- opening the page -------------------------------------------------------------------------

describe('opening the page', () => {
  it('at the title: one entry, marked, no hash, nothing pushed', () => {
    const { b, screen } = open('');
    expect(screen.value).toBe('title');
    expect(b.urls).toEqual(['']);
    expect(b.pushes).toBe(0);
    expect(b.entries[0]!.state).toEqual({ muonhunt: 0, trail: [''] });
  });

  it('at a level: the level is shown, with the campaign and the title below it', () => {
    const s = open('#level=big-void');
    expect(where(s)).toBe('level:big-void');
    expect(s.b.urls).toEqual(['', '#campaign', '#level=big-void']);
    expect(s.b.index).toBe(2);
    s.b.back();
    expect(where(s)).toBe('campaign');
    expect(s.b.location.hash).toBe('#campaign');
    s.b.back();
    expect(where(s)).toBe('title');
    expect(s.b.location.hash).toBe('');
  });

  it('at the campaign, the daily hunt and a lab', () => {
    const c = open('#campaign');
    expect(c.screen.value).toBe('campaign');
    expect(c.b.urls).toEqual(['', '#campaign']);
    router?.dispose();
    const d = open('#daily');
    expect(where(d)).toBe('level:daily-2026-12-05');
    expect(d.b.urls).toEqual(['', '#campaign', '#daily']);
    router?.dispose();
    const l = open('#lab/cone');
    expect(where(l)).toBe('lab:lab:cone');
    expect(l.b.urls).toEqual(['', '#lab/cone']);
  });

  it('at a share link: the lab opens, and Back goes to a title with no hash', () => {
    const s = open('#lab=ok-pyramid');
    expect(s.calls).toContain('openShareLink #lab=ok-pyramid');
    expect(where(s)).toBe('lab:lab:pyramid');
    expect(s.b.urls).toEqual(['', '#lab=ok-pyramid']);
    s.b.back();
    expect(s.screen.value).toBe('title');
    expect(s.b.location.hash).toBe('');
  });

  it('at a share link that will not open: the title, a line of words, and a clean address', () => {
    const s = open('#lab=garbage');
    expect(s.screen.value).toBe('title');
    expect(s.notify).toHaveBeenCalledWith(BAD_LINK_TEXT);
    expect(s.notify).toHaveBeenCalledTimes(1);
    expect(s.b.urls).toEqual(['']);
    expect(s.b.location.hash).toBe('');
  });

  it('at an address it does not know: the title, quietly, with the hash cleared', () => {
    const s = open('#nonsense');
    expect(s.screen.value).toBe('title');
    expect(s.notify).not.toHaveBeenCalled();
    expect(s.b.urls).toEqual(['']);
  });

  it('at a level that does not exist: the title and a clean address', () => {
    const s = open('#level=nope');
    expect(s.screen.value).toBe('title');
    expect(s.b.urls).toEqual(['']);
  });

  it('after a reload of one of its own entries: the entries below are kept, none added', () => {
    const first = open('');
    first.actions.openCampaign();
    first.actions.startLevel('test-block');
    expect(first.b.urls).toEqual(['', '#campaign', '#level=test-block']);
    const b = first.b;
    const pushes = b.pushes;
    router?.dispose();
    // a reload: a new page on the same history, with a fresh store
    const again = fakeStore();
    router = createRouter({ store: again.store, win: b, notify: vi.fn() });
    router.start();
    expect(where(again)).toBe('level:test-block');
    expect(b.pushes).toBe(pushes);
    expect(b.urls).toEqual(['', '#campaign', '#level=test-block']);
    b.back();
    expect(where(again)).toBe('campaign');
    b.back();
    expect(again.screen.value).toBe('title');
  });
});

// ---- the visitor moving about -----------------------------------------------------------------

describe('moving about', () => {
  it('pushes the campaign, then a level; Back walks down and Forward walks up again', () => {
    const s = open('');
    s.actions.openCampaign();
    expect(s.b.urls).toEqual(['', '#campaign']);
    s.actions.startLevel('test-block');
    expect(s.b.urls).toEqual(['', '#campaign', '#level=test-block']);
    s.b.back();
    expect(s.screen.value).toBe('campaign');
    s.b.back();
    expect(s.screen.value).toBe('title');
    s.b.forward();
    expect(s.screen.value).toBe('campaign');
    s.b.forward();
    expect(where(s)).toBe('level:test-block');
  });

  it('a level started from the title (the daily hunt) still sits above the campaign', () => {
    const s = open('');
    s.actions.startDaily();
    expect(s.b.urls).toEqual(['', '#campaign', '#daily']);
    s.b.back();
    expect(s.screen.value).toBe('campaign');
    s.b.back();
    expect(s.screen.value).toBe('title');
  });

  it('the in-game way up and the Back button end in the same place, without growing the history', () => {
    const s = open('');
    s.actions.openCampaign();
    s.actions.startLevel('test-block');
    const length = s.b.entries.length;
    s.actions.openCampaign(); // the "Expeditions" button
    expect(s.screen.value).toBe('campaign');
    expect(s.b.location.hash).toBe('#campaign');
    expect(s.b.entries.length).toBe(length);
    s.b.back();
    expect(s.screen.value).toBe('title');
    expect(s.b.location.hash).toBe('');
  });

  it('the next level replaces the entry, so Back from it still goes to the campaign', () => {
    const s = open('');
    s.actions.openCampaign();
    s.actions.startLevel('test-block');
    s.actions.startLevel('big-void');
    expect(s.b.urls).toEqual(['', '#campaign', '#level=big-void']);
    s.b.back();
    expect(s.screen.value).toBe('campaign');
  });

  it('the daily hunt from the campaign replaces nothing and Back returns to the campaign', () => {
    const s = open('#campaign');
    s.actions.startDaily();
    expect(s.b.urls).toEqual(['', '#campaign', '#daily']);
    s.b.back();
    expect(s.screen.value).toBe('campaign');
  });

  it('the campaign reached from a level that sat directly on the title takes its place', () => {
    const s = open('');
    s.actions.startDaily();
    s.actions.openCampaign();
    expect(s.b.location.hash).toBe('#campaign');
    s.b.back();
    expect(s.screen.value).toBe('title');
  });

  it('the lab hangs off the title; another site replaces it; leaving clears the hash', () => {
    const s = open('');
    s.actions.openLab('block');
    expect(s.b.urls).toEqual(['', '#lab/block']);
    s.actions.openLab('cone');
    expect(s.b.urls).toEqual(['', '#lab/cone']);
    s.actions.openTitle();
    expect(s.b.location.hash).toBe('');
    expect(s.screen.value).toBe('title');
  });

  it('leaving a lab that came from a share link clears the share link, and a reload stays on the title', () => {
    const s = open('#lab=ok-vault');
    s.actions.openTitle();
    expect(s.b.location.hash).toBe('');
    expect(s.b.urls[s.b.index]).toBe('');
    // a reload now
    router?.dispose();
    const again = fakeStore();
    router = createRouter({ store: again.store, win: s.b, notify: vi.fn() });
    router.start();
    expect(again.screen.value).toBe('title');
  });

  it('Back from a share lab does not leave the lab on screen with the hash cleared', () => {
    const s = open('#lab=ok-mine');
    s.b.back();
    expect(s.b.location.hash).toBe('');
    expect(s.screen.value).toBe('title');
  });

  it('changing the site inside a shared lab drops the share link from the address', () => {
    const s = open('#lab=ok-block');
    s.actions.openLab('pyramid');
    expect(s.b.urls).toEqual(['', '#lab/pyramid']);
    // and back to the first site is its own lab, not the link
    s.actions.openLab('block');
    expect(s.b.urls).toEqual(['', '#lab/block']);
  });

  it('a share link followed while a lab is open replaces the lab', () => {
    const s = open('');
    s.actions.openLab('block');
    s.b.type('#lab=ok-cone');
    expect(where(s)).toBe('lab:lab:cone');
    expect(s.b.urls.at(-1)).toBe('#lab=ok-cone');
    s.b.back();
    expect(s.b.location.hash).toBe('#lab/block');
    expect(where(s)).toBe('lab:lab:block');
  });
});

describe('a challenge link', () => {
  it('opens the level, with the title below it, and Back goes to a title with no hash', () => {
    const s = open('#challenge=ok-pyramid');
    expect(s.calls).toContain('openChallenge #challenge=ok-pyramid');
    expect(where(s)).toBe('level:challenge-ok-pyramid');
    expect(s.b.urls).toEqual(['', '#challenge=ok-pyramid']);
    s.b.back();
    expect(s.screen.value).toBe('title');
    expect(s.b.location.hash).toBe('');
  });

  it('that will not open: the title, a line of words, and a clean address', () => {
    const s = open('#challenge=garbage');
    expect(s.screen.value).toBe('title');
    expect(s.notify).toHaveBeenCalledWith(BAD_LINK_TEXT);
    expect(s.notify).toHaveBeenCalledTimes(1);
    expect(s.b.urls).toEqual(['']);
    expect(s.b.location.hash).toBe('');
  });

  it('typed in while another screen is open: a bad one changes nothing, a good one replaces it', () => {
    const s = open('#campaign');
    s.b.type('#challenge=broken');
    expect(s.notify).toHaveBeenCalledWith(BAD_LINK_TEXT);
    expect(s.screen.value).toBe('campaign');
    expect(s.b.location.hash).toBe('#campaign');
    s.b.type('#challenge=ok-cone');
    expect(where(s)).toBe('level:challenge-ok-cone');
    expect(s.b.urls.at(-1)).toBe('#challenge=ok-cone');
    s.b.back();
    expect(s.b.location.hash).toBe('#campaign');
  });

  it('is not started again when it is already on screen', () => {
    const s = open('#challenge=ok-block');
    const opened = s.calls.filter((c) => c.startsWith('openChallenge')).length;
    s.b.type('#challenge=ok-block');
    expect(s.calls.filter((c) => c.startsWith('openChallenge')).length).toBe(opened);
    expect(where(s)).toBe('level:challenge-ok-block');
  });

  it("from 'Make your own' (the lab) takes the challenge's place, and Back goes to the title", () => {
    const s = open('#challenge=ok-block');
    s.actions.openLab('block');
    expect(s.b.urls).toEqual(['', '#lab/block']);
    s.b.back();
    expect(s.screen.value).toBe('title');
    expect(s.b.location.hash).toBe('');
  });

  it("the visitor's own way back to the title goes down one entry", () => {
    const s = open('#challenge=ok-block');
    s.actions.openTitle();
    expect(s.b.location.hash).toBe('');
    expect(s.b.urls[s.b.index]).toBe('');
  });
});

// ---- addresses typed or followed ---------------------------------------------------------------

describe('addresses typed by hand', () => {
  it('a new hash becomes a new entry on top, and shows its screen', () => {
    const s = open('');
    s.b.type('#campaign');
    expect(s.screen.value).toBe('campaign');
    expect(s.b.entries[s.b.index]!.state).toEqual({ muonhunt: 1, trail: ['', '#campaign'] });
    s.b.type('#level=big-void');
    expect(where(s)).toBe('level:big-void');
  });

  it('a hash it does not know keeps what is on screen and is written over', () => {
    const s = open('#campaign');
    s.b.type('#whatever');
    expect(s.screen.value).toBe('campaign');
    expect(s.b.location.hash).toBe('#campaign');
  });

  it('a level that does not exist leaves the title and rewrites the entry', () => {
    const s = open('');
    s.b.type('#level=nope');
    expect(s.screen.value).toBe('title');
    expect(s.b.location.hash).toBe('');
  });

  it('a bad share link typed in shows the line of words and changes nothing', () => {
    const s = open('#campaign');
    s.b.type('#lab=broken');
    expect(s.notify).toHaveBeenCalledWith(BAD_LINK_TEXT);
    expect(s.screen.value).toBe('campaign');
    expect(s.b.location.hash).toBe('#campaign');
  });
});

// ---- no loops ---------------------------------------------------------------------------------

describe('no loops', () => {
  it('Back, Forward and the in-game way up push nothing', () => {
    const s = open('');
    s.actions.openCampaign();
    s.actions.startLevel('test-block');
    const pushes = s.b.pushes;
    const calls = s.calls.length;
    s.b.back();
    s.b.back();
    s.b.forward();
    // each popstate asked the store once, for the screen that was not showing yet
    expect(s.b.pushes).toBe(pushes);
    expect(s.calls.length - calls).toBe(3);
  });

  it('the store showing what the address asked for starts nothing new', () => {
    const s = open('#level=test-block');
    const pushes = s.b.pushes;
    const replaces = s.b.replaces;
    s.actions.startLevel('test-block');
    expect(s.b.pushes).toBe(pushes);
    expect(s.b.replaces).toBe(replaces);
  });

  it('survives popstate arriving later than the store change that caused it', () => {
    const s = open('');
    s.actions.openCampaign();
    s.actions.startLevel('test-block');
    s.b.defer();
    s.actions.openCampaign(); // go(-1), the event comes later
    expect(router?.path().at).toBe(1);
    s.b.flush();
    expect(s.screen.value).toBe('campaign');
    expect(s.b.location.hash).toBe('#campaign');
    expect(s.b.pushes).toBe(2);
  });

  it('stops listening and following after dispose', () => {
    const s = open('');
    expect(s.b.listenerCount).toBe(1);
    router?.dispose();
    expect(s.b.listenerCount).toBe(0);
    const pushes = s.b.pushes;
    s.actions.openCampaign();
    expect(s.b.pushes).toBe(pushes);
  });
});

// ---- Back keeps the address and the screen together ---------------------------------------------

describe('Back after a reload', () => {
  it('shows what the address names at every step (title, lab, two typed addresses, reload, Back x3)', () => {
    const first = open('');
    first.actions.openLab('block');
    first.b.type('#campaign');
    first.b.type('#level=test-block');
    expect(where(first)).toBe('level:test-block');
    const b = first.b;
    router?.dispose();
    // a reload: a new page on the same history, with a fresh store, opening at the address it has
    const again = fakeStore();
    router = createRouter({ store: again.store, win: b, notify: vi.fn() });
    router.start();
    expect(where(again)).toBe('level:test-block');
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      b.back();
      // whatever the entry, the screen is the one its address names
      seen.push(`${b.location.hash || '(title)'} -> ${where(again)}`);
    }
    expect(seen).toEqual([
      '#campaign -> campaign',
      '#lab/block -> lab:lab:block',
      '(title) -> title',
    ]);
  });

  it('shows what the address names even when the entry has an out of date path of its own', () => {
    const s = open('');
    s.actions.openCampaign();
    s.actions.startLevel('test-block');
    // an entry whose recorded place holds some other address (an older load of the page): not believed
    s.b.entries[1]!.state = { muonhunt: 2, trail: ['', '#campaign', '#level=test-block'] };
    s.b.back();
    expect(s.b.location.hash).toBe('#campaign');
    expect(s.screen.value).toBe('campaign');
    // the entry stands alone: the way up is built on it again, not guessed from the old path
    expect(router?.path()).toEqual({ trail: ['#campaign'], at: 0 });
    s.actions.startLevel('big-void');
    expect(where(s)).toBe('level:big-void');
    s.b.back();
    expect(s.b.location.hash).toBe('#campaign');
    expect(s.screen.value).toBe('campaign');
  });

  it('every address, wherever it came from, matches the screen after any run of Back and Forward', () => {
    const s = open('');
    s.actions.openCampaign();
    s.actions.startLevel('test-block');
    s.b.type('#lab/cone');
    s.actions.openCampaign();
    const b = s.b;
    router?.dispose();
    const again = fakeStore();
    router = createRouter({ store: again.store, win: b, notify: vi.fn() });
    router.start();
    const names: Record<string, string> = { '': 'title', '#campaign': 'campaign' };
    for (const step of [-1, -1, 1, -1, -1, -1, 1, 1, 1, -1, 1]) {
      b.history.go(step);
      const hash = b.location.hash;
      const route = names[hash] ?? (hash.startsWith('#level=') ? `level:${hash.slice(7)}` : hash.startsWith('#lab/') ? `lab:lab:${hash.slice(5)}` : hash);
      expect(where(again), `after go(${step}) at ${hash || '(title)'}`).toBe(route);
    }
  });
});

// ---- links that are bare ------------------------------------------------------------------------

describe('bare links', () => {
  it('a bare #lab= at startup is a bad link: the title, a clean address, and the line of words', () => {
    const s = open('#lab=');
    expect(s.calls).toContain('openShareLink #lab=');
    expect(s.notify).toHaveBeenCalledWith(BAD_LINK_TEXT);
    expect(s.screen.value).toBe('title');
    expect(s.b.urls).toEqual(['']);
  });

  it('a bare #challenge= at startup is a bad link too', () => {
    const s = open('#challenge=');
    expect(s.calls).toContain('openChallenge #challenge=');
    expect(s.notify).toHaveBeenCalledWith(BAD_LINK_TEXT);
    expect(s.screen.value).toBe('title');
    expect(s.b.urls).toEqual(['']);
  });

  it('typed in while the app is open, they say so as well and change nothing on screen', () => {
    const s = open('#campaign');
    s.b.type('#lab=');
    expect(s.notify).toHaveBeenCalledTimes(1);
    s.b.type('#challenge=');
    expect(s.notify).toHaveBeenCalledTimes(2);
    expect(s.screen.value).toBe('campaign');
    expect(s.b.location.hash).toBe('#campaign');
  });
});

describe('a deep address typed into a page that is already open', () => {
  it('a level typed in from the title has the campaign below it, as if it had been clicked to', () => {
    const s = open('');
    s.b.type('#level=test-block');
    expect(where(s)).toBe('level:test-block');
    expect(s.b.urls).toEqual(['', '#campaign', '#level=test-block']);
    s.b.back();
    expect(s.screen.value).toBe('campaign');
    s.b.back();
    expect(s.screen.value).toBe('title');
  });

  it('after another screen: the campaign is made between them, and Back walks through it', () => {
    const s = open('');
    s.actions.openLab('block');
    s.b.type('#daily');
    expect(s.b.urls).toEqual(['', '#lab/block', '#campaign', '#daily']);
    s.b.back();
    expect(s.screen.value).toBe('campaign');
    s.b.back();
    expect(where(s)).toBe('lab:lab:block');
    s.b.back();
    expect(s.screen.value).toBe('title');
  });

  it('a campaign typed in while the campaign is open adds one entry and nothing more', () => {
    const s = open('#campaign');
    s.b.type('#campaign');
    expect(s.b.urls).toEqual(['', '#campaign', '#campaign']);
    expect(s.screen.value).toBe('campaign');
  });
});
