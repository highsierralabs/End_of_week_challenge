// LanePads: the drum machine's twelve lanes as a row of pads (two rows of six on a phone). A pad
// plays its drum and chooses the lane the panel shows; it flashes when it is played, by hand or
// by the song. The panel's computer keys play lanes too (A W S E D F T G Y H U J).
//
// Before changing it: a pad acts on pointer down, not on click, so a drum sounds at the touch;
// a click that arrives without a pointer (Enter, Space, a screen reader) plays it as well. The
// flash is a Web Animation on a child element, started from outside through `flash`, so the
// song playing never re-renders the pads.

import { type TargetedMouseEvent, type TargetedPointerEvent } from 'preact';
import { DRUM_LANES, DRUM_LANE_LABELS } from '../../contracts';

export interface LanePadsProps {
  selected: number;
  onPlay: (lane: number, velocity: number) => void;
  onSelect: (lane: number) => void;
  /** Receives the pad row element, for flashing pads from engine frames. */
  padsRef?: (el: HTMLDivElement | null) => void;
}

const KEYS = ['A', 'W', 'S', 'E', 'D', 'F', 'T', 'G', 'Y', 'H', 'U', 'J'];

/** Light a pad briefly. Safe to call 45 times a second. */
export function flashPad(row: HTMLElement | null, lane: number, velocity: number) {
  const glow = row?.querySelectorAll<HTMLElement>('.agp-pad__glow')[lane];
  if (!glow || typeof glow.animate !== 'function') return;
  glow.animate([{ opacity: 0.35 + 0.65 * Math.max(0, Math.min(1, velocity)) }, { opacity: 0 }], { duration: 260, easing: 'ease-out' });
}

export function LanePads({ selected, onPlay, onSelect, padsRef }: LanePadsProps) {
  const press = (lane: number) => (e: TargetedPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    const velocity = 0.6 + 0.4 * Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height)));
    onSelect(lane);
    onPlay(lane, velocity);
  };
  const click = (lane: number) => (e: TargetedMouseEvent<HTMLButtonElement>) => {
    // detail 0: a click without a pointer press (keyboard or assistive technology).
    if (e.detail !== 0) return;
    onSelect(lane);
    onPlay(lane, 0.8);
  };
  return (
    <div class="agp-pads" ref={padsRef} role="group" aria-label="Drum lanes: play and edit">
      {DRUM_LANES.map((lane, i) => (
        <button
          type="button"
          key={lane}
          class="agp-pad"
          aria-pressed={selected === i}
          aria-label={`${DRUM_LANE_LABELS[lane]} pad`}
          title={`Play and edit the ${DRUM_LANE_LABELS[lane].toLowerCase()}`}
          onPointerDown={press(i)}
          onClick={click(i)}
        >
          <span class="agp-pad__glow" aria-hidden="true" />
          <span class="agp-pad__name">{DRUM_LANE_LABELS[lane]}</span>
          <span class="agp-pad__key" aria-hidden="true">{KEYS[i]}</span>
        </button>
      ))}
    </div>
  );
}
