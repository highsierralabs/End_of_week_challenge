// TextField: one line of text, for a name or a search (plan T12, Rev 2). It looks like the
// number field: a well with a rule along its foot.
//
// The one thing to know before changing anything: a placeholder is a hint that vanishes on
// typing, never a name. The accessible name is always `label`, shown beside or above the field
// or kept for screen readers only with `hideLabel`. A search field's clear button exists only
// while there is something to clear, and gives the focus back to the field; Escape empties the
// field first and only a second Escape reaches whatever is around it (a dialog).
import { useId, useRef } from 'preact/hooks';
import { IconButton } from './Button';
import { type IconName, Icon } from './icons';
import { cx } from './util';
import './controls.css';

export interface TextFieldProps {
  value: string;
  /** Called on every keystroke with the whole new text. */
  onChange: (value: string) => void;
  /** Accessible name; also the visible label unless `hideLabel`. */
  label: string;
  hideLabel?: boolean;
  /** A hint shown in the empty field: "Search by name". */
  placeholder?: string;
  /** 'search' gets a search icon, a clear button, and Escape to empty it. */
  type?: 'text' | 'search';
  /** An icon inside the field's left edge; a search field shows the search icon unless told otherwise. */
  icon?: IconName | null;
  /** Show the clear button on a plain text field too. */
  clearable?: boolean;
  /** Accessible name of the clear button. */
  clearLabel?: string;
  /** Called with the text when the visitor presses Enter. */
  onCommit?: (value: string) => void;
  /** One line under the field. */
  hint?: string;
  maxLength?: number;
  disabled?: boolean;
  /** 'row': label beside the field. 'stack': label above. With `hideLabel` the field stands alone. */
  layout?: 'row' | 'stack';
  class?: string;
}

export function TextField({ value, onChange, label, hideLabel, placeholder, type = 'text', icon, clearable, clearLabel, onCommit, hint, maxLength, disabled, layout = 'row', class: cls }: TextFieldProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const search = type === 'search';
  // Preact types an input by its `type`, one literal at a time: a value that may be either does not fit.
  const kind = search ? ({ type: 'search' } as const) : ({ type: 'text' } as const);
  const shownIcon = icon === undefined ? (search ? 'search' : null) : icon;
  const canClear = (search || clearable) && value !== '' && !disabled;
  return (
    <div class={cx('ek-text', `ek-text--${hideLabel ? 'bare' : layout}`, cls)} data-disabled={disabled ? 'true' : undefined}>
      <label for={`${id}-i`} class={hideLabel ? 'ek-sr' : 'ek-text__label'}>{label}</label>
      <div class="ek-text__main">
        <div class="ek-text__field">
          {shownIcon && <Icon name={shownIcon} class="ek-text__icon" />}
          <input
            ref={input}
            id={`${id}-i`}
            class="ek-text__input"
            {...kind}
            value={value}
            placeholder={placeholder}
            maxLength={maxLength}
            disabled={disabled}
            autocomplete="off"
            autocapitalize="off"
            spellcheck={false}
            enterkeyhint={search ? 'search' : undefined}
            aria-describedby={hint ? `${id}-h` : undefined}
            onInput={(e) => onChange((e.currentTarget as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onCommit?.(value);
              else if (e.key === 'Escape' && canClear) {
                e.stopPropagation();
                onChange('');
              }
            }}
          />
          {canClear && (
            <IconButton
              icon="close"
              label={clearLabel ?? (search ? 'Clear the search' : `Clear ${label}`)}
              onClick={() => {
                onChange('');
                input.current?.focus();
              }}
            />
          )}
        </div>
        {hint && <div id={`${id}-h`} class="ek-text__hint">{hint}</div>}
      </div>
    </div>
  );
}
