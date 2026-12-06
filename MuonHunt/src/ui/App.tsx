// The whole interface (plan T05). It draws over the full-window canvas the app owns and reads and
// acts only through the GameStore.
import type { JSX, RefObject } from 'preact';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { isChallengeLevel } from '../challenge';
import type { GameStore } from '../contracts';
import type { MuonStore } from '../game/store';
import type { TourEnv } from '../tour/controller';
import { Tour, type TourSpot } from '../tour/Tour';
import { Announcer } from './Announcer';
import { ConfirmDialog } from './ConfirmDialog';
import { focusHeading } from './focus';
import { HowItWorks } from './HowItWorks';
import { ExpandedPictures } from './Instruments';
import { LevelScreen } from './LevelScreen';
import { Campaign, Title } from './Menus';
import { reshown } from './reshow';
import { IconButton } from './widgets';
import './styles.css';

/** Pixels of the window the panels cover on each side. */
export interface Insets { left: number; right: number; top: number; bottom: number }

export interface AppProps {
  store: GameStore;
  /** called whenever the part of the window the panels cover changes */
  onInsets?: (insets: Insets) => void;
  /** what the guided tour may drive besides the store: the camera and the stone, and the sound */
  tour?: TourEnv;
}

/** The three-column layout needs about 420 px of scene between the panels: under 1120 px of width
 *  (or 500 px of height) the interface becomes a header and one sheet. A window zoomed to 150%
 *  counts by its CSS pixels, so a 1366 px laptop at 150% gets the sheet too. */
export const COMPACT_QUERY = '(max-width: 1119px), (max-height: 499px)';
/** a landscape window in the sheet layout: the sheet stands at the right instead of the bottom */
export const SIDE_QUERY = '(orientation: landscape) and (max-height: 499px), (orientation: landscape) and (min-width: 760px) and (max-width: 1119px)';

function useMediaQuery(query: string): boolean {
  const get = (): boolean => globalThis.matchMedia?.(query).matches ?? false;
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    const list = globalThis.matchMedia?.(query);
    if (!list) return;
    const update = (): void => setMatches(list.matches);
    update();
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, [query]);
  return matches;
}

/** Every element marked `data-inset="side"` covers the window from that side to its far edge. */
function useInsets(root: RefObject<HTMLDivElement | null>, onInsets: AppProps['onInsets']): void {
  const callback = useRef(onInsets);
  callback.current = onInsets;
  useLayoutEffect(() => {
    const node = root.current;
    if (!node || typeof ResizeObserver === 'undefined' || typeof MutationObserver === 'undefined') return;
    let frame = 0;
    let last = '';
    const measure = (): void => {
      frame = 0;
      const insets: Insets = { left: 0, right: 0, top: 0, bottom: 0 };
      const width = window.innerWidth;
      const heightPx = window.innerHeight;
      for (const el of node.querySelectorAll<HTMLElement>('[data-inset]')) {
        const box = el.getBoundingClientRect();
        if (box.width <= 0 || box.height <= 0) continue;
        const side = el.dataset.inset;
        if (side === 'left') insets.left = Math.max(insets.left, Math.round(box.right));
        else if (side === 'right') insets.right = Math.max(insets.right, Math.round(width - box.left));
        else if (side === 'top') insets.top = Math.max(insets.top, Math.round(box.bottom));
        else if (side === 'bottom') insets.bottom = Math.max(insets.bottom, Math.round(heightPx - box.top));
      }
      // never claim so much that the scene would have nowhere to draw
      const cap = (a: 'left' | 'top', b: 'right' | 'bottom', size: number): void => {
        const over = (insets[a] + insets[b]) / (size * 0.75);
        if (over > 1) {
          insets[a] = Math.floor(insets[a] / over);
          insets[b] = Math.floor(insets[b] / over);
        }
      };
      cap('left', 'right', width);
      cap('top', 'bottom', heightPx);
      const key = `${insets.left},${insets.right},${insets.top},${insets.bottom}`;
      if (key !== last) {
        last = key;
        callback.current?.(insets);
      }
    };
    const schedule = (): void => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const sizes = new ResizeObserver(schedule);
    const watch = (): void => {
      sizes.disconnect();
      sizes.observe(node);
      for (const el of node.querySelectorAll('[data-inset]')) sizes.observe(el);
      schedule();
    };
    const tree = new MutationObserver(watch);
    tree.observe(node, { childList: true, subtree: true });
    window.addEventListener('resize', schedule);
    watch();
    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      tree.disconnect();
      window.removeEventListener('resize', schedule);
    };
  }, []);
}

function Toasts({ store }: { store: Partial<MuonStore> }): JSX.Element | null {
  const toast = store.toast?.value ?? null;
  useEffect(() => {
    if (!toast || toast.kind !== 'info') return;
    const timer = setTimeout(() => store.dismissToast?.(), 5000);
    return () => clearTimeout(timer);
  }, [toast?.id]);
  if (!toast) return null;
  return (
    <div class={`toast is-${toast.kind}`} role={toast.kind === 'error' ? 'alert' : 'status'}>
      <span>{toast.text}</span>
      <IconButton icon="close" label="Dismiss" onClick={() => store.dismissToast?.()} />
    </div>
  );
}

/** What a visitor who has counted on a level stands to lose if the tour takes the screen. */
function counted(store: GameStore): number {
  const screen = store.screen.peek();
  if (screen !== 'level' && screen !== 'lab') return 0;
  // a level already dug is over: nothing is lost
  if (screen === 'level' && store.revealed.peek() !== null) return 0;
  return store.exposure.peek()?.detectorDays ?? 0;
}

function screenTitle(store: GameStore): string {
  const screen = store.screen.value;
  const level = store.level.value;
  if (screen === 'campaign') return 'Muon Hunt: Expeditions';
  if (screen === 'lab') return 'Muon Hunt: The lab';
  if (screen === 'level' && level) return `Muon Hunt: ${isChallengeLevel(level) ? 'Challenge: ' : ''}${level.title}`;
  return 'Muon Hunt';
}

export function App({ store, onInsets, tour }: AppProps): JSX.Element {
  const root = useRef<HTMLDivElement>(null);
  const compact = useMediaQuery(COMPACT_QUERY);
  const sideways = useMediaQuery(SIDE_QUERY);
  const [how, setHow] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [touring, setTouring] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [tourSpot, setTourSpot] = useState<TourSpot>('none');
  const screen = store.screen.value;
  const levelId = store.level.value?.id ?? '';
  const extras = store as Partial<MuonStore>;
  const inLevel = screen === 'level' || screen === 'lab';
  const title = screenTitle(store);

  useInsets(root, onInsets);

  // each screen says where it is: the page title, and focus on the screen's heading (not at first
  // load, and not while the tour or a dialog has the keyboard)
  useEffect(() => {
    document.title = title;
  }, [title]);
  const firstScreen = useRef(true);
  const busy = useRef(false);
  busy.current = how || touring || confirming;
  useEffect(() => {
    if (firstScreen.current) {
      firstScreen.current = false;
      return;
    }
    const frame = requestAnimationFrame(() => {
      if (!busy.current) focusHeading(root.current);
    });
    return () => cancelAnimationFrame(frame);
  }, [screen, levelId]);

  // dialogs hand focus back to what opened them (see useFocusTrap)
  const closeModals = useCallback((): void => {
    setHow(false);
    setExpanded(false);
  }, []);
  // What opened the dialog the visitor is in, kept across the handoff from "How it works" to the question that
  // follows it: the first dialog is gone by the time the second one asks "who had focus?", and the control that
  // started it all is the one to go back to. The screen's heading stands in when that control is gone.
  const opener = useRef<HTMLElement | null>(null);
  const remember = (): void => {
    const now = document.activeElement as HTMLElement | null;
    if (now && now !== document.body && now.isConnected) opener.current = now;
  };
  const openHow = (): void => {
    remember();
    setHow(true);
  };
  const begin = (): void => {
    setHow(false);
    setConfirming(false);
    // what the tour does to the game is the tour's, not the visitor's: none of it is kept for a reload
    extras.holdSaves?.(true);
    setTouring(true);
  };
  const openTour = (): void => {
    // the tour opens a fresh level 1: ask before it throws away counts
    if (counted(store) > 0) {
      if (!how) remember();
      setHow(false);
      setConfirming(true);
    } else begin();
  };
  // "Stay here" (and Escape, and a click outside): back to the control that started it, or the heading
  const cancelConfirm = (): void => {
    setConfirming(false);
    requestAnimationFrame(() => {
      const from = opener.current;
      if (from?.isConnected) from.focus?.({ preventScroll: true });
      else focusHeading(root.current);
    });
  };
  // the tour is over: the interface comes back, and the keyboard goes to the screen's heading
  const closeTour = useCallback((): void => {
    setTouring(false);
    (store as Partial<MuonStore>).holdSaves?.(false);
    requestAnimationFrame(() => {
      const hud = root.current?.querySelector('.hud');
      focusHeading(hud ?? null);
      if (!hud?.contains(document.activeElement)) hud?.querySelector<HTMLElement>('button, a')?.focus?.({ preventScroll: true });
    });
  }, [store]);
  const openExpanded = (): void => setExpanded(true);

  useEffect(() => setExpanded(false), [screen, levelId]);

  // Escape closes what is on top, then cancels the claim
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      // the guided tour owns the keyboard while it runs
      if (e.key !== 'Escape' || e.defaultPrevented || touring) return;
      if (confirming) cancelConfirm();
      else if (how || expanded) closeModals();
      else if (store.result.peek() || reshown.peek()) {
        reshown.value = false;
        store.actions.dismissResult();
      }
      else if (store.claim.peek()) store.actions.cancelClaim();
      else if (store.screen.peek() === 'campaign') store.actions.openTitle();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [how, expanded, touring, confirming, store]);

  const modal = how || touring || confirming || (expanded && inLevel);
  const lost = counted(store);
  return (
    <div class={`app is-${screen}${compact ? ' is-compact' : ''}${compact && sideways ? ' is-side' : ''}`} ref={root}
      data-tour={touring ? tourSpot : undefined}>
      <div class="hud" inert={modal}>
        {screen === 'title' ? <Title store={store} compact={compact} sideways={sideways} onHow={openHow} onTour={openTour} /> : null}
        {screen === 'campaign' ? (
          <Campaign store={store} compact={compact} onHow={openHow} today={extras.today?.() ?? null} />
        ) : null}
        {inLevel ? (
          <LevelScreen store={store} compact={compact} sideways={sideways} onHow={openHow} onExpand={openExpanded} />
        ) : null}
        <Toasts store={extras} />
      </div>
      <Announcer store={store} />
      {how ? <HowItWorks onClose={closeModals} onTour={openTour} /> : null}
      {confirming ? (
        <ConfirmDialog
          title="Leave this attempt for the tour?"
          body={`The tour plays on a fresh copy of level 1. Your ${lost === 1 ? '1 detector-day' : `${Math.round(lost)} detector-days`} of counts on this screen will be cleared, and the tour brings you back to a fresh start here.`}
          confirm="Take the tour" cancel="Stay here"
          onConfirm={begin} onCancel={cancelConfirm} />
      ) : null}
      {touring ? (
        <Tour store={store} env={tour} compact={compact} sideways={sideways} onSpot={setTourSpot}
          onDone={closeTour} />
      ) : null}
      {expanded && inLevel && !how ? <ExpandedPictures store={store} onClose={closeModals} /> : null}
    </div>
  );
}
