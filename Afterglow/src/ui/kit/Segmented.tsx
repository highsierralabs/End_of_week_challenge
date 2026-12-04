// Segmented: choose one of a few options shown side by side (waveform, filter mode, grid size).
// A radio group: one tab stop, arrow keys move the choice, Home and End go to the ends.
//
// Before changing it: options are matched by value with ===, so give numbers for enum params
// (the option index) and strings for named modes, never both in one group.

import { useRef } from 'preact/hooks';
import { type TargetedKeyboardEvent } from 'preact';
import { type IconName, Icon } from './icons';
import { type Tone, toneStyle } from './roles';
import { classes } from './Button';
import './controls.css';

export interface SegmentedOption<V> {
  value: V;
  label: string;
  icon?: IconName;
  /** Show only the icon; the label stays the accessible name. */
  iconOnly?: boolean;
}

export interface SegmentedProps<V extends string | number> {
  options: readonly SegmentedOption<V>[];
  value: V;
  onChange: (value: V) => void;
  /** The group's accessible name, and its caption when `caption` is set. */
  label: string;
  caption?: boolean;
  /** Accessible name when it should say more than the caption ("Osc 1 wave"). */
  ariaLabel?: string;
  tone?: Tone;
  size?: 'sm' | 'md';
  /** Stretch to the container's width. */
  block?: boolean;
  disabled?: boolean;
  class?: string;
}

export function Segmented<V extends string | number>(props: SegmentedProps<V>) {
  const { options, value, onChange, label, tone, size = 'md', disabled } = props;
  const group = useRef<HTMLDivElement>(null);
  const index = Math.max(0, options.findIndex((o) => o.value === value));

  const move = (i: number) => {
    const n = options.length;
    const next = ((i % n) + n) % n;
    const opt = options[next];
    if (!opt) return;
    onChange(opt.value);
    const btn = group.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next];
    btn?.focus();
  };
  const onKeyDown = (e: TargetedKeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const map: Record<string, number> = { ArrowRight: index + 1, ArrowDown: index + 1, ArrowLeft: index - 1, ArrowUp: index - 1, Home: 0, End: options.length - 1 };
    const to = map[e.key];
    if (to === undefined) return;
    e.preventDefault();
    move(to);
  };

  const body = (
    <div
      ref={group}
      role="radiogroup"
      aria-label={props.ariaLabel ?? label}
      aria-disabled={disabled || undefined}
      class={classes('ag-seg', `ag-seg--${size}`, props.block && 'ag-seg--block', !props.caption && props.class)}
      style={toneStyle(tone)}
      onKeyDown={onKeyDown}
    >
      {options.map((o, i) => (
        <button
          type="button"
          role="radio"
          key={String(o.value)}
          class="ag-seg__opt"
          aria-checked={i === index}
          aria-label={o.iconOnly ? o.label : undefined}
          title={o.iconOnly ? o.label : undefined}
          tabIndex={i === index ? 0 : -1}
          disabled={disabled}
          onClick={() => onChange(o.value)}
        >
          {o.icon && <Icon name={o.icon} size={16} />}
          {!o.iconOnly && <span>{o.label}</span>}
        </button>
      ))}
    </div>
  );
  if (!props.caption) return body;
  return (
    <div class={classes('ag-field', props.class)}>
      <span class="ag-field__label" aria-hidden="true">{label}</span>
      {body}
    </div>
  );
}
