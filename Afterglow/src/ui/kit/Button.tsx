// Button and IconButton: the studio's push buttons. `solid` for ordinary actions, `ghost` for
// quiet ones in toolbars, `lit` for something that is on or playing (it glows in its hue).
//
// Before changing it: an IconButton has no visible text, so its `label` is required and becomes
// the accessible name and the tooltip text; never drop it.

import { type ButtonHTMLAttributes, type ComponentChildren } from 'preact';
import { type IconName, Icon } from './icons';
import { type Tone, toneStyle } from './roles';
import './controls.css';

export type ButtonVariant = 'solid' | 'ghost' | 'lit';
export type ButtonSize = 'sm' | 'md' | 'lg';

type NativeButton = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'size' | 'icon' | 'label' | 'class' | 'className' | 'style'>;

export interface ButtonProps extends NativeButton {
  variant?: ButtonVariant;
  tone?: Tone;
  size?: ButtonSize;
  icon?: IconName;
  /** Sets aria-pressed: the button is a toggle that is currently on. */
  pressed?: boolean;
  children?: ComponentChildren;
  class?: string;
  style?: Record<string, string | number>;
}

function classes(...c: (string | false | undefined | null)[]): string {
  return c.filter(Boolean).join(' ');
}

export function Button({ variant = 'solid', tone, size = 'md', icon, pressed, children, class: cls, style, type, ...rest }: ButtonProps) {
  return (
    <button
      type={type ?? 'button'}
      class={classes('ag-btn', `ag-btn--${variant}`, `ag-btn--${size}`, cls)}
      style={{ ...toneStyle(tone), ...style }}
      aria-pressed={pressed}
      {...rest}
    >
      {icon && <Icon name={icon} size={size === 'sm' ? 16 : 18} />}
      {children !== undefined && <span class="ag-btn__text">{children}</span>}
    </button>
  );
}

export interface IconButtonProps extends Omit<ButtonProps, 'icon' | 'children'> {
  icon: IconName;
  /** The accessible name and tooltip. Required: the button shows no text. */
  label: string;
}

export function IconButton({ icon, label, class: cls, size = 'md', ...rest }: IconButtonProps) {
  return (
    <Button {...rest} size={size} icon={icon} class={classes('ag-btn--icon', cls)} aria-label={label} title={label} />
  );
}

export { classes };
