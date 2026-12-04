// Tour: the guided first look at the studio. A small card with one short sentence per step, Back,
// Next and Skip, placed beside the control the step describes (on a phone, at the bottom above the
// tab bar, after switching the tab to that step's view), with a glowing ring around the control.
//
// Before changing it: the tour is not modal and not a dialog. The studio stays live behind it (step
// one asks the visitor to press Play), and because it is not a dialog the studio's Space rule holds
// inside it too: Space on a button the visitor reached by keyboard presses that button; anywhere
// else in the card it plays or stops the song. Focus moves to the card when it opens, Escape or
// Skip ends it, and focus returns to where it was. The controls are found by role and accessible
// name (find.ts) and measured a few times a second, because views change shape under it.

import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { type View } from '../../state';
import { Button } from '../kit';
import { findFirst, findTarget, visibleBox } from './find';
import { type Placement, type Rect, TOUR_STEPS, type TourAction, type TourStep, placeCallout, placePhoneCard, stepLabel, tourReducer } from './steps';
import './tour.css';

export interface TourProps {
  open: boolean;
  /** The phone layout: the card sits at the bottom and each step switches the tab first. */
  narrow: boolean;
  onClose: () => void;
  /** Show a view: the phone's bottom tab, or on a wide screen the drawer tab or the scene dock. */
  onView: (view: View) => void;
  steps?: readonly TourStep[];
}

interface Layout {
  card: Placement | null;
  rings: Rect[];
}

const RING_PAD = 4;
const EDGE = 2;

/** The visible part of a control as a Rect, cut by the panes that scroll it. */
function shownRect(el: Element): Rect {
  const b = visibleBox(el);
  return { left: b.left, top: b.top, width: b.right - b.left, height: b.bottom - b.top };
}

function rectOf(el: Element, vw: number, vh: number): Rect {
  const r = visibleBox(el);
  // A ring stays inside the window, so a target as large as a view is lit along its visible edge.
  const left = Math.max(EDGE, r.left - RING_PAD);
  const top = Math.max(EDGE, r.top - RING_PAD);
  const right = Math.min(vw - EDGE, r.right + RING_PAD);
  const bottom = Math.min(vh - EDGE, r.bottom + RING_PAD);
  return { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

/** The studio's play button, where focus goes when the place it came from has gone. */
function fallbackFocus(): HTMLElement | null {
  return findTarget(document, { role: 'button', name: /^(play|stop)$/i });
}

export function Tour({ open, narrow, onClose, onView, steps = TOUR_STEPS }: TourProps) {
  const [index, setIndex] = useState(0);
  const [layout, setLayout] = useState<Layout>({ card: null, rings: [] });
  const root = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  const returnTo = useRef<Element | null>(null);
  const last = useRef('');
  const step = steps[Math.min(index, steps.length - 1)];

  // Opening: remember where focus was, start at the first step, and move focus into the card.
  useLayoutEffect(() => {
    if (!open) return;
    returnTo.current = document.activeElement;
    setIndex(0);
    last.current = '';
    setLayout({ card: null, rings: [] });
    requestAnimationFrame(() => card.current?.focus({ preventScroll: true }));
  }, [open]);

  const finish = () => {
    onClose();
    const back = returnTo.current;
    returnTo.current = null;
    requestAnimationFrame(() => {
      const target = back instanceof HTMLElement && back.isConnected && back !== document.body && !back.closest('[inert]') ? back : fallbackFocus();
      target?.focus({ preventScroll: true });
    });
  };

  const act = (action: TourAction) => {
    const next = tourReducer({ open: true, index }, action, steps.length);
    if (!next.open) finish();
    else setIndex(next.index);
  };

  // Each step first shows its view, then brings its control into view once the view has drawn.
  useEffect(() => {
    if (!open || !step) return undefined;
    onView(step.view);
    const id = requestAnimationFrame(() => {
      const el = findFirst(document, step.anchor, root.current);
      el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    return () => cancelAnimationFrame(id);
  }, [open, index]);

  // Measure the controls and place the card; again a few times a second, as the page moves.
  useEffect(() => {
    if (!open || !step) return undefined;
    const measure = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const skip = root.current;
      const anchor = findFirst(document, step.anchor, skip);
      const extras = (step.extra ?? []).map((s) => findTarget(document, s, skip)).filter((e): e is HTMLElement => e !== null && e !== anchor);
      const rings = [anchor, ...extras].filter((e): e is HTMLElement => e !== null).map((e) => rectOf(e, vw, vh));
      const box = card.current;
      const size = { width: box?.offsetWidth ?? 320, height: box?.offsetHeight ?? 160 };
      const anchorRect = anchor ? shownRect(anchor) : null;
      let place: Placement;
      if (narrow) {
        const bar = findTarget(document, { role: 'tab', name: /^song$/i }, skip)?.closest('nav');
        const floor = bar ? bar.getBoundingClientRect().top : vh;
        place = placePhoneCard(anchorRect, size.height, vw, vh, floor);
      } else if (anchorRect) {
        place = placeCallout(anchorRect, size, vw, vh);
      } else {
        place = { left: Math.max(12, (vw - size.width) / 2), top: Math.max(12, (vh - size.height) / 2), side: 'over' };
      }
      const next: Layout = { card: place, rings };
      const key = JSON.stringify(next);
      if (key !== last.current) {
        last.current = key;
        setLayout(next);
      }
    };
    const raf = requestAnimationFrame(measure);
    const timer = window.setInterval(measure, 200);
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(timer);
      window.removeEventListener('resize', measure);
    };
  }, [open, index, narrow]);

  // Escape ends the tour, unless a menu or a modal box is open: those close first.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('[aria-modal="true"], [role="menu"]')) return;
      e.preventDefault();
      finish();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open, index]);

  if (!open || !step) return null;
  const isLast = index >= steps.length - 1;
  const place = layout.card;

  return (
    <div ref={root} class={`tr${narrow ? ' tr--narrow' : ''}`}>
      {layout.rings.map((r, i) => (
        <div
          key={i}
          class={`tr-ring${i === 0 ? ' tr-ring--anchor' : ''}`}
          aria-hidden="true"
          style={{ left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` }}
        />
      ))}
      <section
        ref={card}
        class={`tr-card${place ? '' : ' tr-card--measuring'}`}
        data-side={place?.side ?? 'over'}
        role="region"
        aria-label="Tour"
        aria-describedby="tr-text"
        tabIndex={-1}
        style={place ? { left: `${place.left}px`, top: `${place.top}px` } : undefined}
      >
        <div aria-live="polite" aria-atomic="true">
          <p class="tr-count ag-caps">{stepLabel(index, steps.length)}</p>
          <h2 class="tr-title">{step.title}</h2>
          <p class="tr-text" id="tr-text">
            {step.text}
          </p>
        </div>
        <div class="tr-actions">
          <Button size="sm" variant="ghost" aria-label="Skip the tour" onClick={() => act({ type: 'skip' })}>
            Skip
          </Button>
          <span class="tr-spacer" />
          {index > 0 && (
            <Button size="sm" variant="solid" icon="chevronLeft" onClick={() => act({ type: 'back' })}>
              Back
            </Button>
          )}
          <Button size="sm" variant="lit" tone="accent" onClick={() => act({ type: 'next' })}>
            {isLast ? 'Done' : 'Next'}
          </Button>
        </div>
      </section>
    </div>
  );
}

export interface TourOfferProps {
  onTake: () => void;
  onDismiss: () => void;
}

/**
 * The first-visit offer: a small card in a corner, not a modal, so it never stands between a
 * visitor and the studio. Escape inside it dismisses it.
 */
export function TourOffer({ onTake, onDismiss }: TourOfferProps) {
  return (
    <section
      class="tr-offer"
      role="region"
      aria-label="Tour offer"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onDismiss();
        }
      }}
    >
      <p class="tr-offer__text">New here? A short tour shows where things are.</p>
      <div class="tr-actions">
        <Button size="sm" variant="ghost" onClick={onDismiss}>
          Not now
        </Button>
        <span class="tr-spacer" />
        <Button size="sm" variant="lit" tone="accent" icon="help" onClick={onTake}>
          Take the tour
        </Button>
      </div>
    </section>
  );
}
