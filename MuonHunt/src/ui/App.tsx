// The whole interface (plan T05). It draws over the full-window canvas the app owns and reads and
// acts only through the GameStore.
import type { JSX, RefObject } from 'preact';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { GameStore } from '../contracts';
import type { MuonStore } from '../game/store';
import type { TourEnv } from '../tour/controller';
import { Tour, type TourSpot } from '../tour/Tour';
import { HowItWorks } from './HowItWorks';
import { ExpandedPictures } from './Instruments';
import { LevelScreen } from './LevelScreen';
import { Campaign, Title } from './Menus';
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

/** narrow or very short windows get the sheet layout */
export const COMPACT_QUERY = '(max-width: 759px), (max-height: 499px)';
/** a phone on its side: the sheet stands at the right instead of the bottom */
export const SIDE_QUERY = '(orientation: landscape) and (max-height: 499px)';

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

export function App({ store, onInsets, tour }: AppProps): JSX.Element {
  const root = useRef<HTMLDivElement>(null);
  const compact = useMediaQuery(COMPACT_QUERY);
  const sideways = useMediaQuery(SIDE_QUERY);
  const [how, setHow] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [touring, setTouring] = useState(false);
  const [tourSpot, setTourSpot] = useState<TourSpot>('none');
  const opener = useRef<HTMLElement | null>(null);
  const screen = store.screen.value;
  const extras = store as Partial<MuonStore>;
  const inLevel = screen === 'level' || screen === 'lab';

  useInsets(root, onInsets);

  const remember = (): void => {
    opener.current = document.activeElement as HTMLElement | null;
  };
  const closeModals = useCallback((): void => {
    setHow(false);
    setExpanded(false);
    const back = opener.current;
    requestAnimationFrame(() => back?.focus?.({ preventScroll: true }));
  }, []);
  const openHow = (): void => {
    remember();
    setHow(true);
  };
  const openTour = (): void => {
    setHow(false);
    setTouring(true);
  };
  // the tour is over: the interface comes back, and the keyboard goes to its first control
  const closeTour = useCallback((): void => {
    setTouring(false);
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>('.hud button, .hud a')?.focus?.({ preventScroll: true }));
  }, []);
  const openExpanded = (): void => {
    remember();
    setExpanded(true);
  };

  useEffect(() => setExpanded(false), [screen, store.level.value?.id]);

  // Escape closes what is on top, then cancels the claim
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      // the guided tour owns the keyboard while it runs
      if (e.key !== 'Escape' || e.defaultPrevented || touring) return;
      if (how || expanded) closeModals();
      else if (store.result.peek()) store.actions.dismissResult();
      else if (store.claim.peek()) store.actions.cancelClaim();
      else if (store.screen.peek() === 'campaign') store.actions.openTitle();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [how, expanded, touring, store]);

  const modal = how || touring || (expanded && inLevel);
  return (
    <div class={`app is-${screen}${compact ? ' is-compact' : ''}`} ref={root} data-tour={touring ? tourSpot : undefined}>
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
      {how ? <HowItWorks onClose={closeModals} onTour={openTour} /> : null}
      {touring ? (
        <Tour store={store} env={tour} compact={compact} sideways={sideways} onSpot={setTourSpot}
          onDone={closeTour} />
      ) : null}
      {expanded && inLevel && !how ? <ExpandedPictures store={store} onClose={closeModals} /> : null}
    </div>
  );
}
