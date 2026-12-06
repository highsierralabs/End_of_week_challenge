// A fake browser (a real history stack with push, replace, go and popstate, which can be made to deliver its
// events later) and a fake store that changes screens the way the real one does: for the router tests of review 5.
import { batch, signal } from '@preact/signals';
import { createRouter, type Router, type RouterStore, type RouterWindow } from '../../src/app/router';
import type { Screen } from '../../src/contracts';
import { vi } from 'vitest';

export class FakeBrowser implements RouterWindow {
  entries: { url: string; state: unknown }[];
  index = 0;
  pathname = '/muon-hunt/';
  search = '';
  pushes = 0;
  replaces = 0;
  /** go() asked for, in order */
  goes: number[] = [];
  private listeners = new Set<(event: { state: unknown }) => void>();
  private queue: (() => void)[] | null = null;
  /** when set, a go() moves nothing and says nothing (a traversal the browser never completes) */
  lose = false;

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
        this.goes.push(delta);
        if (this.lose) return;
        // a traversal is a task of its own: it is carried out later, from where the history is THEN, as a browser does
        const run = (): void => {
          const next = this.index + delta;
          if (next < 0 || next >= this.entries.length) return;
          this.index = next;
          const state = this.entries[this.index]!.state;
          for (const l of [...this.listeners]) l({ state });
        };
        if (this.queue) this.queue.push(run);
        else run();
      },
    };
    return Object.defineProperty(api, 'state', { get: () => this.entries[this.index]!.state }) as RouterWindow['history'];
  }

  addEventListener(_type: 'popstate', listener: (event: { state: unknown }) => void): void {
    this.listeners.add(listener);
  }

  removeEventListener(_type: 'popstate', listener: (event: { state: unknown }) => void): void {
    this.listeners.delete(listener);
  }

  /** carry out traversals later (a browser does), instead of inside the call */
  defer(): void {
    this.queue = [];
  }

  flush(): void {
    const q = this.queue ?? [];
    this.queue = null;
    for (const run of q) run();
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
    for (const l of [...this.listeners]) l({ state: null });
  }

  get urls(): string[] {
    return this.entries.map((e) => e.url.slice(this.pathname.length));
  }
}

export const LEVEL_IDS = ['test-block', 'big-void', 'how-far-up'];
export const SITE_IDS = ['block', 'pyramid', 'cone', 'mine', 'vault'];

/** A store with what the router reads. `today` is the date of the daily hunt, which a test may change. */
export function fakeStore() {
  const screen = signal<Screen>('title');
  const level = signal<{ id: string } | null>(null);
  const site = signal<{ id: string } | null>(null);
  const calls: string[] = [];
  const clock = { today: '2026-12-05' };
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
    startDaily: () => { calls.push('startDaily'); put('level', `daily-${clock.today}`, 'pyramid'); },
    openLab: (siteId: string) => { calls.push(`openLab ${siteId}`); put('lab', `lab:${siteId}`, siteId); },
  };
  const sites = Object.fromEntries(SITE_IDS.map((id) => [id, {}]));
  const store = {
    screen, level, site, sites,
    actions: actions as unknown as RouterStore['actions'],
    today: () => clock.today,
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
  return { store, calls, actions, screen, level, site, clock };
}

export const where = (s: { screen: { value: Screen }; level: { value: { id: string } | null } }): string =>
  `${s.screen.value}${s.level.value ? `:${s.level.value.id}` : ''}`;

export interface Opened extends ReturnType<typeof fakeStore> {
  b: FakeBrowser;
  router: Router;
  notify: ReturnType<typeof vi.fn>;
}

/** a page opened at `hash`; the caller disposes `router` */
export function open(hash = ''): Opened {
  const b = new FakeBrowser(hash);
  const s = fakeStore();
  const notify = vi.fn();
  const router = createRouter({ store: s.store, win: b, notify });
  router.start();
  return { b, router, notify, ...s };
}
