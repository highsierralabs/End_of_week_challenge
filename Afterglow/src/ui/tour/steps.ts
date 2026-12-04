// The tour's steps and the pure rules around them: what each step says and which control it points
// at, moving between steps, whether to offer the tour after the start gesture, and where to put
// the callout beside a control. No DOM here, so all of it is tested in Node.
//
// Before changing it: a step finds its control by role and accessible name (`TargetSpec`), the
// same way the smoke test does, never by a class name of another view. When a view renames a
// control, its spec here must follow, or the step falls back to a centred card with no ring.

import { type View } from '../../state';

/** A control to point at: an ARIA role (implicit roles count) and a pattern for its accessible name. */
export interface TargetSpec {
  role: 'button' | 'grid' | 'region' | 'tabpanel' | 'tab' | 'figure';
  name: RegExp;
}

export interface TourStep {
  id: string;
  title: string;
  text: string;
  /** The view the step describes: the phone switches its bottom tab to it first. */
  view: View;
  /** The control the callout points at, the first one visible in the list. */
  anchor: readonly TargetSpec[];
  /** Further controls lit with a ring but not pointed at. */
  extra?: readonly TargetSpec[];
}

export const TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'play',
    title: 'Play the demo',
    text: 'Press play to hear the song. Space plays and stops it too.',
    view: 'song',
    anchor: [{ role: 'button', name: /^(play|stop)$/i }],
  },
  {
    id: 'grid',
    title: 'The song grid',
    text: 'Tracks run down, sections run across. Each cell is a clip: press one to edit it.',
    view: 'song',
    anchor: [{ role: 'grid', name: /^song arrangement/i }],
  },
  {
    id: 'editor',
    title: 'The editor',
    text: 'Drums get steps, everything else gets notes. Key lock keeps the notes in the key.',
    view: 'clip',
    anchor: [
      { role: 'region', name: /^notes$/i },
      { role: 'tabpanel', name: /^notes$/i },
    ],
  },
  {
    id: 'compose',
    title: 'Write or vary a part',
    text: 'Write this part composes the selected part; Vary this part changes it. Undo takes it back.',
    view: 'clip',
    anchor: [{ role: 'button', name: /^write this part$/i }],
    extra: [{ role: 'button', name: /^vary this part$/i }],
  },
  {
    id: 'sound',
    title: 'Sound and mixer',
    text: "Shape the selected track's sound here, then balance the tracks in the mixer.",
    view: 'sound',
    anchor: [
      { role: 'region', name: /^sound, mixer and effects$/i },
      { role: 'tabpanel', name: /^sound$/i },
    ],
  },
  {
    id: 'scene',
    title: 'Scene and take-away',
    text: 'The scene moves with the music. Play mode, WAV, link and video are in the song menu.',
    view: 'scene',
    anchor: [{ role: 'button', name: /^song menu$/i }],
    extra: [
      { role: 'figure', name: /^scene$/i },
      { role: 'region', name: /^scene$/i },
    ],
  },
];

/** The preference that remembers the tour was offered (kept with storage.setPref). */
export const TOUR_OFFERED_PREF = 'tourOffered';

/** Where the tour is: closed, or open at a step. */
export type TourState = { open: false } | { open: true; index: number };

export type TourAction = { type: 'start' } | { type: 'next' } | { type: 'back' } | { type: 'skip' } | { type: 'goto'; index: number };

/** The step machine. Next on the last step finishes the tour; Back on the first stays put. */
export function tourReducer(state: TourState, action: TourAction, count: number = TOUR_STEPS.length): TourState {
  if (count <= 0) return { open: false };
  switch (action.type) {
    case 'start':
      return { open: true, index: 0 };
    case 'skip':
      return { open: false };
    case 'goto':
      return state.open ? { open: true, index: Math.max(0, Math.min(count - 1, Math.floor(action.index))) } : state;
    case 'next':
      if (!state.open) return state;
      return state.index + 1 >= count ? { open: false } : { open: true, index: state.index + 1 };
    case 'back':
      if (!state.open) return state;
      return { open: true, index: Math.max(0, state.index - 1) };
  }
}

/**
 * Whether to offer the tour once the studio has started. Never twice, and never when a share link
 * opened the song: that visitor came to hear one song, which plays at once after Start, so nothing
 * is put in front of it. Such a visit does not count as the offer, so a later visit may make it.
 */
export function shouldOffer(f: { offered: boolean; shared: boolean }): boolean {
  return !f.offered && !f.shared;
}

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type Side = 'below' | 'above' | 'right' | 'left' | 'over';

export interface Placement {
  left: number;
  top: number;
  side: Side;
}

/**
 * Where to put a callout of size `card` beside `target` in a viewport `vw` by `vh`: below, above,
 * right or left, the first side with room, kept `gap` from the target and `margin` from the
 * window's edges. When no side has room (a target as large as the window), the callout sits over
 * the target's lower right part, still inside the window.
 */
export function placeCallout(target: Rect, card: { width: number; height: number }, vw: number, vh: number, gap = 12, margin = 12): Placement {
  const clampX = (x: number) => Math.max(margin, Math.min(vw - margin - card.width, x));
  const clampY = (y: number) => Math.max(margin, Math.min(vh - margin - card.height, y));
  const centreX = target.left + target.width / 2 - card.width / 2;
  const centreY = target.top + target.height / 2 - card.height / 2;
  const bottom = target.top + target.height;
  const right = target.left + target.width;
  if (bottom + gap + card.height + margin <= vh) return { left: clampX(centreX), top: bottom + gap, side: 'below' };
  if (target.top - gap - card.height >= margin) return { left: clampX(centreX), top: target.top - gap - card.height, side: 'above' };
  if (right + gap + card.width + margin <= vw) return { left: right + gap, top: clampY(centreY), side: 'right' };
  if (target.left - gap - card.width >= margin) return { left: target.left - gap - card.width, top: clampY(centreY), side: 'left' };
  return { left: clampX(right - card.width - gap), top: clampY(bottom - card.height - gap), side: 'over' };
}

/**
 * The phone's card: full width at the bottom, just above the tab bar (`floor` is its top edge).
 * When that would cover a small control the step points at, the card moves above the control
 * instead; a large target (a whole view) is lit by its ring and the card sits over its foot.
 */
export function placePhoneCard(anchor: Rect | null, cardHeight: number, vw: number, vh: number, floor: number, margin = 8, gap = 12): Placement {
  const bottomTop = Math.max(margin, floor - margin - cardHeight);
  const base: Placement = { left: margin, top: bottomTop, side: 'over' };
  if (!anchor || anchor.height >= vh / 2) return base;
  const anchorBottom = anchor.top + anchor.height;
  if (anchorBottom + gap <= bottomTop) return { ...base, side: 'below' };
  const above = anchor.top - gap - cardHeight;
  return above >= margin ? { left: margin, top: above, side: 'above' } : base;
}

/** The line that says where the visitor is, as read aloud and shown. */
export function stepLabel(index: number, count: number = TOUR_STEPS.length): string {
  return `Step ${index + 1} of ${count}`;
}
