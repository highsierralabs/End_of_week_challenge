// Toggle: an on/off button with a small LED that lights in its hue when on (mute, solo, key lock,
// arpeggiator on). It is a button with aria-pressed, so a screen reader says "pressed".
//
// Before changing it: the visible label may be a single letter ("M", "S") in a mixer strip;
// pass `ariaLabel` then, so the accessible name says what it is ("Mute drums").

import { type ComponentChildren } from 'preact';
import { type IconName, Icon } from './icons';
import { type Tone, toneStyle } from './roles';
import { classes } from './Button';
import './controls.css';

export interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Visible text. */
  label?: ComponentChildren;
  /** Accessible name when the visible text is not enough. */
  ariaLabel?: string;
  icon?: IconName;
  tone?: Tone;
  size?: 'sm' | 'md';
  /** Hide the LED (compact letter toggles). */
  led?: boolean;
  disabled?: boolean;
  title?: string;
  class?: string;
}

export function Toggle({ checked, onChange, label, ariaLabel, icon, tone, size = 'md', led = true, disabled, title, class: cls }: ToggleProps) {
  return (
    <button
      type="button"
      class={classes('ag-toggle', `ag-toggle--${size}`, !led && 'ag-toggle--noled', cls)}
      style={toneStyle(tone)}
      aria-pressed={checked}
      aria-label={ariaLabel}
      title={title}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      {led && <span class="ag-toggle__led" aria-hidden="true" />}
      {icon && <Icon name={icon} size={size === 'sm' ? 16 : 18} />}
      {label !== undefined && <span class="ag-toggle__text">{label}</span>}
    </button>
  );
}
