// Screens as addresses, so the browser's Back button (and an Android back button) walks the way a
// visitor expects: from a level to the campaign, from the campaign to the title.
//
//   (no hash)       the title
//   #campaign       the list of expeditions
//   #level=<id>     a level of the campaign
//   #daily          today's hunt
//   #lab/<site>     the lab on a site
//   #lab=<data>     a share link: a friend's lab (the data is the store's, see src/game/share.ts)
//   #challenge=<data>  a challenge: a friend's hidden things to find (see src/challenge/payload.ts)
//
// The history always holds a path from the title down: title, then the campaign, then the level;
// the lab, a share link and a challenge hang straight off the title. So the entries below any screen are known.
// Every entry carries, in `history.state`, the path it belongs to and its place in it (`{ muonhunt, trail }`).
// A pop is resolved from the ADDRESS: the entry's recorded path is taken up only when its place in it holds
// that very address; otherwise (an entry from an older load of the page whose path has since changed, or one
// made by hand) the address alone decides what is shown, and the entry is adopted as a path of its own.
//
//   store changes    deeper: push the missing entries. Up to an entry already in the path: `go`
//                    back to it, so the visitor's own "Expeditions" button and the browser's Back
//                    button end in the same place. Sideways (level to the next level, one lab site
//                    to another): replace the current entry. Sideways is told by the PARENT the two
//                    routes hang from (`pathTo`), not by the entries below in whatever path was adopted,
//                    so a level opened from a typed address does not grow a second campaign above it.
//                    A `go` is not finished until the browser says so (popstate): store changes that come
//                    meanwhile wait for it, so nothing is pushed on an entry the browser has not left.
//   popstate         read the address, adopt the entry's own path, and call the store's own actions to show it. The store's
//                    reply is then compared with the address; if the store could not show it (an
//                    unknown level), the entry is rewritten to what is on screen.
//
// A change the router itself caused never starts another (`applying`), so there are no loops.
import { effect, untracked, type ReadonlySignal } from '@preact/signals';
import { challengeHashOf, CHALLENGE_HASH, CHALLENGE_ID_PREFIX } from '../challenge';
import type { GameActions, Screen, SiteId } from '../contracts';

export type Route =
  | { kind: 'title' }
  | { kind: 'campaign' }
  | { kind: 'level'; id: string }
  | { kind: 'daily' }
  | { kind: 'lab'; site: string }
  | { kind: 'share'; hash: string }
  | { kind: 'challenge'; hash: string };

const LEVEL = /^#level=([A-Za-z0-9_-]{1,64})$/;
const LAB = /^#lab\/([a-z]{1,16})$/;
export const SHARE_HASH = '#lab=';

/** The route an address names, or null when it names nothing the game knows. */
export function parseRoute(hash: string): Route | null {
  if (hash === '' || hash === '#') return { kind: 'title' };
  if (hash === '#campaign') return { kind: 'campaign' };
  if (hash === '#daily') return { kind: 'daily' };
  const level = LEVEL.exec(hash);
  if (level) return { kind: 'level', id: level[1]! };
  const lab = LAB.exec(hash);
  if (lab) return { kind: 'lab', site: lab[1]! };
  // every link prefix goes to the store to be checked, even a bare one, so a bad link says so
  if (hash.startsWith(SHARE_HASH)) return { kind: 'share', hash };
  if (hash.startsWith(CHALLENGE_HASH)) return { kind: 'challenge', hash };
  return null;
}

/** The history entries from the title down to an address, the address last. */
export function pathTo(hash: string): string[] {
  const route = parseRoute(hash);
  if (!route || route.kind === 'title') return [''];
  if (route.kind === 'level' || route.kind === 'daily') return ['', '#campaign', hash];
  return ['', hash];
}

/** What the router needs of the store: the signals that say what is on screen, and the actions
 *  that put a screen there. `MuonStore` has all of it. */
export interface RouterStore {
  screen: ReadonlySignal<Screen>;
  level: ReadonlySignal<{ id: string } | null>;
  site: ReadonlySignal<{ id: string } | null>;
  sites: Record<string, unknown>;
  actions: Pick<GameActions, 'openTitle' | 'openCampaign' | 'startLevel' | 'startDaily' | 'openLab'>;
  openShareLink(hash: string): boolean;
  /** play a `#challenge=...` link; false, changing nothing, when it is not a valid one */
  openChallenge(hash: string): boolean;
  /** Run a start as the answer to an ADDRESS (a reload, a restored tab, Back or Forward), so that a run saved in
   *  this tab for the same screen is picked up (src/game/resume.ts). A store without it just starts. */
  fromAddress?<T>(open: () => T): T;
  /** today's date, YYYY-MM-DD: the daily hunt on screen is another day's after midnight, and `#daily` means today's */
  today?(): string;
}

/** The parts of `window` the router touches. */
export interface RouterWindow {
  location: { hash: string; pathname: string; search: string };
  history: {
    readonly state: unknown;
    pushState(state: unknown, title: string, url: string): void;
    replaceState(state: unknown, title: string, url: string): void;
    go(delta: number): void;
  };
  addEventListener(type: 'popstate', listener: (event: { state: unknown }) => void): void;
  removeEventListener(type: 'popstate', listener: (event: { state: unknown }) => void): void;
}

export interface RouterOptions {
  store: RouterStore;
  win: RouterWindow;
  /** say something to the visitor in a line (a toast) */
  notify: (text: string) => void;
}

export interface Router {
  /** show the address the page was opened at, build the history, and follow the store from then on */
  start(): void;
  dispose(): void;
  /** the path the router believes the history holds, and where in it the visitor is (tests) */
  path(): { trail: string[]; at: number };
}

export const BAD_LINK_TEXT = 'That link could not be opened';

/** How long a `history.go()` may stay unanswered before the router stops waiting for its popstate, ms. */
export const TRAVERSAL_WAIT_MS = 1500;

/** what each history entry carries: where it is, and the path it belongs to */
interface Mark { muonhunt: number; trail: string[] }

/** the mark of a history state, if it is one of ours and holds together */
function markOf(state: unknown): Mark | null {
  const m = state as Partial<Mark> | null;
  if (!m || typeof m !== 'object') return null;
  const { muonhunt: k, trail } = m;
  if (typeof k !== 'number' || !Number.isInteger(k) || k < 0 || !Array.isArray(trail)) return null;
  if (k >= trail.length || !trail.every((h) => typeof h === 'string')) return null;
  return { muonhunt: k, trail: [...trail] };
}

export function createRouter(options: RouterOptions): Router {
  const { store, win, notify } = options;
  let trail: string[] = [''];
  let at = 0;
  let applying = false;
  let started = false;
  let stop: (() => void) | null = null;
  // the share link behind the lab on screen, while that lab is the one it opened
  let sharedHash: string | null = null;
  let sharedSite: string | null = null;
  // A `history.go()` the router asked for and the browser has not finished (its popstate has not come). The
  // internal place (`at`) already says where it is going; but nothing else may be pushed or replaced on the
  // entry the browser is still on, so a store change that comes meanwhile is remembered (`moved`) and followed
  // once the browser has landed.
  let pending: { to: number } | null = null;
  let moved = false;
  let waitTimer: ReturnType<typeof setTimeout> | null = null;

  const urlOf = (hash: string): string => win.location.pathname + win.location.search + hash;
  /** the mark for the current entry: the path as it stands, and where this entry is in it */
  const mark = (k: number): Mark => ({ muonhunt: k, trail: [...trail] });

  /** the address of what the store shows now */
  function shown(): string {
    const screen = store.screen.value;
    if (screen !== 'lab') sharedHash = null;
    if (screen === 'title') return '';
    if (screen === 'campaign') return '#campaign';
    if (screen === 'level') {
      const id = store.level.value?.id ?? '';
      if (id.startsWith('daily-')) return '#daily';
      return challengeHashOf(id) ?? `#level=${id}`;
    }
    const site = store.site.value?.id ?? '';
    if (sharedHash && sharedSite === site) return sharedHash;
    sharedHash = null;
    return `#lab/${site}`;
  }

  /** put on screen what an address names; a run saved for it in this tab is picked up where it was left */
  function show(hash: string): void {
    if (store.fromAddress) store.fromAddress(() => showRoute(hash));
    else showRoute(hash);
  }

  function showRoute(hash: string): void {
    const route = parseRoute(hash);
    if (!route) return;
    const screen = store.screen.peek();
    const levelId = store.level.peek()?.id;
    const siteId = store.site.peek()?.id;
    switch (route.kind) {
      case 'title':
        if (screen !== 'title') store.actions.openTitle();
        break;
      case 'campaign':
        if (screen !== 'campaign') store.actions.openCampaign();
        break;
      case 'level':
        if (screen !== 'level' || levelId !== route.id) store.actions.startLevel(route.id);
        break;
      case 'daily': {
        // yesterday's hunt on screen after midnight is not today's: `#daily` means the one of today's date
        const today = store.today?.();
        const staleDay = !!levelId?.startsWith('daily-') && today !== undefined && levelId !== `daily-${today}`;
        if (screen !== 'level' || !levelId?.startsWith('daily-') || staleDay) store.actions.startDaily();
        break;
      }
      case 'lab': {
        if (!(route.site in store.sites)) break;
        // the lab of the page, not the friend's lab that happens to be on the same site
        const same = screen === 'lab' && siteId === route.site && sharedHash === null;
        if (!same) {
          sharedHash = null;
          store.actions.openLab(route.site as SiteId);
        }
        break;
      }
      case 'challenge':
        // already on screen (Back to this entry, or a reload that kept the attempt): leave it be
        if (screen === 'level' && levelId === CHALLENGE_ID_PREFIX + hash.slice(CHALLENGE_HASH.length)) break;
        if (!store.openChallenge(hash)) notify(BAD_LINK_TEXT);
        break;
      case 'share':
        // already on screen (Back to this entry, the same link typed again): leave it be
        if (screen === 'lab' && sharedHash === hash) break;
        if (store.openShareLink(hash)) {
          sharedHash = hash;
          sharedSite = store.site.peek()?.id ?? null;
        } else {
          notify(BAD_LINK_TEXT);
        }
        break;
    }
  }

  function run(hash: string): void {
    applying = true;
    try {
      show(hash);
    } finally {
      applying = false;
    }
    // the store may not have been able to show it (an unknown level, a bad link): rewrite the entry
    const actual = untracked(shown);
    if (actual !== trail[at]) {
      trail[at] = actual;
      win.history.replaceState(mark(at), '', urlOf(actual));
    }
  }

  /** the route an address hangs from, or null for the title and for an address that names nothing */
  const parentOf = (hash: string): string | null => {
    const path = pathTo(hash);
    return path.length > 1 ? path[path.length - 2]! : null;
  };

  function clearWait(): void {
    if (waitTimer !== null) clearTimeout(waitTimer);
    waitTimer = null;
  }

  /** the browser has landed (or has taken too long): the store may have moved on meanwhile, follow it now */
  function landed(): void {
    pending = null;
    clearWait();
    if (!moved) return;
    moved = false;
    follow(untracked(shown));
  }

  /** the store moved: bring the history along */
  function follow(hash: string): void {
    if (pending) {
      // the browser is still going to an earlier entry: wait for it, then follow wherever the store is
      moved = true;
      return;
    }
    if (hash === trail[at]) return;
    const up = trail.lastIndexOf(hash);
    if (up >= 0 && up < at) {
      const delta = up - at;
      at = up;
      pending = { to: up };
      clearWait();
      waitTimer = setTimeout(() => {
        waitTimer = null;
        if (!pending) return;
        // no popstate came: believe the entry the browser says it is on, then catch up
        const here = markOf(win.history.state);
        if (here && here.trail[here.muonhunt] === win.location.hash) {
          trail = here.trail;
          at = here.muonhunt;
        }
        landed();
      }, TRAVERSAL_WAIT_MS);
      win.history.go(delta);
      return;
    }
    // A route that hangs from the same parent as the one on screen (the next level, another lab site) takes
    // its place, whatever path the entries below were adopted from: judged by the parents, not by what lies
    // under the current entry (a level opened from a typed address sits under a campaign that is not the
    // title's neighbor)
    const parent = parentOf(hash);
    if (at >= 1 && parent !== null && parent === parentOf(trail[at]!)) {
      trail = trail.slice(0, at + 1);
      trail[at] = hash;
      win.history.replaceState(mark(at), '', urlOf(hash));
      return;
    }
    const target = pathTo(hash);
    const here = trail.slice(0, at + 1);
    let common = 0;
    while (common < here.length && common < target.length && here[common] === target[common]) common++;
    trail = here;
    let from = common;
    if (common === here.length - 1 && common < target.length) {
      // sideways: the same parent, another child
      trail[at] = target[common]!;
      win.history.replaceState(mark(at), '', urlOf(target[common]!));
      from = common + 1;
    }
    for (let k = from; k < target.length; k++) {
      trail.push(target[k]!);
      at = trail.length - 1;
      win.history.pushState(mark(at), '', urlOf(target[k]!));
    }
  }

  /** an address on its own: what it names, or what is on screen if it names nothing */
  const settle = (hash: string): string => (parseRoute(hash) ? hash : untracked(shown));

  function onPop(event: { state: unknown }): void {
    // the address is the truth; an entry's recorded place is believed only when it holds that address
    const hash = win.location.hash;
    const m = markOf(event.state);
    if (pending) {
      // The landing of the traversal the router asked for: the store already shows (or has moved past) it,
      // so it is not shown again, and a store change that came while it was under way is followed now.
      // Any other landing is the visitor's own Back or Forward: the address decides, as below.
      const mine = m !== null && m.muonhunt === pending.to && m.trail[m.muonhunt] === hash;
      if (mine) {
        trail = m.trail;
        at = m.muonhunt;
        landed();
        return;
      }
      pending = null;
      moved = false;
      clearWait();
    }
    if (m && m.trail[m.muonhunt] === hash) {
      trail = m.trail;
      at = m.muonhunt;
      run(hash);
      return;
    }
    if (event.state === null || event.state === undefined || !m) {
      // An address typed in by hand, or followed from another page: the browser has made a new entry on top
      // of this one. It takes its place in a path like any other screen: the entries between the one
      // below and the address (the campaign above a level) are made too, the first of them in place of the
      // typed entry and the rest pushed, so that Back from a level is the campaign even then.
      const here = settle(hash);
      const base = trail.slice(0, at + 1);
      const target = pathTo(here);
      // where the entry below sits in the address's own path; the title (the root of every path) if nowhere
      const known = Math.max(0, target.lastIndexOf(base[base.length - 1]!));
      const tail = target.slice(known + 1);
      if (!tail.length) tail.push(here);
      trail = [...base, tail[0]!];
      at = trail.length - 1;
      win.history.replaceState(mark(at), '', urlOf(tail[0]!));
      for (let k = 1; k < tail.length; k++) {
        trail.push(tail[k]!);
        at = trail.length - 1;
        win.history.pushState(mark(at), '', urlOf(tail[k]!));
      }
      run(trail[at]!);
      return;
    } else {
      // an entry whose path no longer says what its address says (from an older load of the page):
      // the entries around it cannot be trusted, so it stands alone
      trail = [settle(hash)];
      at = 0;
    }
    win.history.replaceState(mark(at), '', urlOf(trail[at]!));
    run(trail[at]!);
  }

  return {
    start() {
      if (started) return;
      started = true;
      const requested = win.location.hash;
      const kept = markOf(win.history.state);
      applying = true;
      try {
        show(requested);
      } finally {
        applying = false;
      }
      const actual = untracked(shown);
      if (kept && kept.trail[kept.muonhunt] === actual) {
        // a reload of one of our own entries: the path it recorded, and the entries below it, are still there
        trail = kept.trail;
        at = kept.muonhunt;
        win.history.replaceState(mark(at), '', urlOf(actual));
      } else {
        trail = pathTo(actual);
        // a fresh page: its one entry becomes the title, and the path down to the screen is built on it
        win.history.replaceState(mark(0), '', urlOf(trail[0]!));
        for (let k = 1; k < trail.length; k++) win.history.pushState(mark(k), '', urlOf(trail[k]!));
        at = trail.length - 1;
      }
      win.addEventListener('popstate', onPop);
      stop = effect(() => {
        const hash = shown();
        untracked(() => {
          if (!applying) follow(hash);
        });
      });
    },
    dispose() {
      stop?.();
      stop = null;
      clearWait();
      pending = null;
      moved = false;
      if (started) win.removeEventListener('popstate', onPop);
      started = false;
    },
    path: () => ({ trail: [...trail], at }),
  };
}
