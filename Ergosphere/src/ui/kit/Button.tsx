// Button, IconButton and Toggle (plan T12): the things a visitor presses.
//
// The one thing to know before changing anything: an IconButton has no visible text, so its
// `label` is required and becomes its accessible name; the same words show as a tooltip for the
// eye. A Toggle is a switch (role "switch"), on or off at once; a Button with `pressed` is a
// toggle button, for a mode that stays down (orbit, fly).
import { type ComponentChildren } from 'preact';
import { useId } from 'preact/hooks';
import { type IconName, Icon } from './icons';
import { Tooltip } from './Tooltip';
import { cx } from './util';
import './controls.css';

export type ButtonVariant = 'default' | 'primary' | 'quiet' | 'danger';

export interface ButtonProps {
  children?: ComponentChildren;
  onClick?: (event: MouseEvent) => void;
  /** 'primary' is the one amber button of a view; 'quiet' has no fill until hovered. */
  variant?: ButtonVariant;
  icon?: IconName;
  /** When given, the button is a toggle button and says whether it is down. */
  pressed?: boolean;
  disabled?: boolean;
  type?: 'button' | 'submit';
  /** Accessible name when the visible text is not enough by itself. */
  label?: string;
  /** Focused first when a dialog opens. */
  autofocus?: boolean;
  class?: string;
}

export function Button({ children, onClick, variant = 'default', icon, pressed, disabled, type = 'button', label, autofocus, class: cls }: ButtonProps) {
  return (
    <button
      type={type}
      class={cx('ek-btn', `ek-btn--${variant}`, cls)}
      aria-pressed={pressed}
      aria-label={label}
      disabled={disabled}
      data-autofocus={autofocus ? '' : undefined}
      onClick={onClick}
    >
      {icon && <Icon name={icon} />}
      {children !== undefined && children !== null && <span class="ek-btn__text">{children}</span>}
    </button>
  );
}

export interface IconButtonProps {
  icon: IconName;
  /** The accessible name, and the tooltip. Say what it does: "Step once", not "Step". */
  label: string;
  onClick?: (event: MouseEvent) => void;
  variant?: ButtonVariant;
  pressed?: boolean;
  /** For a button that opens or closes something: whether that thing is open, and its id. */
  expanded?: boolean;
  controls?: string;
  disabled?: boolean;
  /** False hides the tooltip where the icon sits beside its own words. */
  tooltip?: boolean;
  class?: string;
}

export function IconButton({ icon, label, onClick, variant = 'quiet', pressed, expanded, controls, disabled, tooltip = true, class: cls }: IconButtonProps) {
  const button = (
    <button
      type="button"
      class={cx('ek-btn', 'ek-btn--icon', `ek-btn--${variant}`, cls)}
      aria-label={label}
      aria-pressed={pressed}
      aria-expanded={expanded}
      aria-controls={controls}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} />
    </button>
  );
  return tooltip && !disabled ? <Tooltip text={label} describe={false}>{button}</Tooltip> : button;
}

export interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Visible text and accessible name. */
  label: string;
  /** One line under the label: what the switch means. */
  hint?: string;
  /** Something small between the switch and its text: an overlay's swatch. */
  adornment?: ComponentChildren;
  disabled?: boolean;
  class?: string;
}

/**
 * An on or off switch with its label; the whole row is the target. Rev 6: its name is the label
 * alone and the hint is its description (before, the name ran the two together: "Keep
 * throwingOff: the tool stands down...").
 */
export function Toggle({ checked, onChange, label, hint, adornment, disabled, class: cls }: ToggleProps) {
  const id = useId();
  return (
    <button type="button" role="switch" class={cx('ek-switch', cls)} aria-checked={checked} aria-labelledby={`${id}-l`} aria-describedby={hint ? `${id}-h` : undefined} disabled={disabled} onClick={() => onChange(!checked)}>
      <span class="ek-switch__track" aria-hidden="true"><span class="ek-switch__thumb" /></span>
      {adornment !== undefined && <span class="ek-switch__adorn">{adornment}</span>}
      <span class="ek-switch__text">
        <span id={`${id}-l`} class="ek-switch__label">{label}</span>
        {hint && <span id={`${id}-h`} class="ek-switch__hint">{hint}</span>}
      </span>
    </button>
  );
}
