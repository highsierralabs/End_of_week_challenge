// Pad: a lit square for step grids and clip slots. Off is a dark well; on is filled in its hue;
// accent is brighter; the playhead passing lights the column, and an on pad under the playhead
// glows. Usable as a toggle button (aria-pressed) or, with children, as a labelled slot.
//
// Before changing it: a step grid has 192 of these, so a pad is one <button> with data
// attributes and nothing else unless it has children; states are drawn by CSS alone.

import { type ComponentChildren, type TargetedPointerEvent } from 'preact';
import { type Tone, toneStyle } from './roles';
import { classes } from './Button';
import './Pad.css';

export interface PadProps {
  on: boolean;
  /** The accessible name ("Step 5, kick"). */
  label: string;
  accent?: boolean;
  /** The playhead is on this pad's column. */
  playing?: boolean;
  /** First step of a beat: drawn a shade lighter so the grid reads in fours. */
  beat?: boolean;
  tone?: Tone;
  /** Called with the new state on click or Enter/Space. Without it the pad is a plain button. */
  onToggle?: (on: boolean) => void;
  onClick?: () => void;
  /** For paint-dragging across a grid: views decide what a press and an entry mean. */
  onPointerDown?: (e: TargetedPointerEvent<HTMLButtonElement>) => void;
  onPointerEnter?: (e: TargetedPointerEvent<HTMLButtonElement>) => void;
  /** A clip slot's text. */
  children?: ComponentChildren;
  /** 'step' is square, 'slot' is a wider clip cell. */
  shape?: 'step' | 'slot';
  disabled?: boolean;
  class?: string;
  /** Tab order, as on any button. A grid passes -1 to all cells but one (a roving tab stop). */
  tabIndex?: number;
}

export function Pad(props: PadProps) {
  const { on, label, accent, playing, beat, tone, onToggle, shape = 'step', disabled } = props;
  return (
    <button
      type="button"
      class={classes('ag-pad', `ag-pad--${shape}`, props.class)}
      style={toneStyle(tone)}
      aria-label={label}
      aria-pressed={onToggle ? on : undefined}
      data-on={on || undefined}
      data-accent={(on && accent) || undefined}
      data-playing={playing || undefined}
      data-beat={beat || undefined}
      disabled={disabled}
      tabIndex={props.tabIndex}
      onClick={() => {
        onToggle?.(!on);
        props.onClick?.();
      }}
      onPointerDown={props.onPointerDown}
      onPointerEnter={props.onPointerEnter}
    >
      {props.children !== undefined && <span class="ag-pad__text">{props.children}</span>}
    </button>
  );
}
