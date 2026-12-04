// Select: a native <select> in the studio's style. Native on purpose: phones give it their own
// picker, and it is accessible without any work of ours.
//
// Before changing it: option values are strings in the DOM; `onChange` hands back the original
// value (number or string) by index, so callers never parse.

import { useId } from 'preact/hooks';
import { type Tone, toneStyle } from './roles';
import { classes } from './Button';
import { Icon } from './icons';
import './controls.css';

export interface SelectOption<V> {
  value: V;
  label: string;
  disabled?: boolean;
}

export interface SelectProps<V extends string | number> {
  options: readonly SelectOption<V>[];
  value: V;
  onChange: (value: V) => void;
  label: string;
  /** Keep the label for screen readers only. */
  hideLabel?: boolean;
  /** Accessible name when it should say more than the label. */
  ariaLabel?: string;
  tone?: Tone;
  size?: 'sm' | 'md';
  disabled?: boolean;
  class?: string;
}

export function Select<V extends string | number>(props: SelectProps<V>) {
  const { options, value, onChange, label, hideLabel, tone, size = 'md', disabled } = props;
  const id = useId();
  const index = options.findIndex((o) => o.value === value);
  return (
    <div class={classes('ag-field', props.class)} style={toneStyle(tone)}>
      <label class={hideLabel ? 'ag-visually-hidden' : 'ag-field__label'} for={id}>{label}</label>
      <span class={classes('ag-select', `ag-select--${size}`)}>
        <select
          id={id}
          aria-label={props.ariaLabel}
          value={String(Math.max(0, index))}
          disabled={disabled}
          onChange={(e) => {
            const opt = options[Number(e.currentTarget.value)];
            if (opt) onChange(opt.value);
          }}
        >
          {options.map((o, i) => (
            <option value={String(i)} key={String(o.value)} disabled={o.disabled}>{o.label}</option>
          ))}
        </select>
        <Icon name="chevronDown" size={14} class="ag-select__chev" />
      </span>
    </div>
  );
}
