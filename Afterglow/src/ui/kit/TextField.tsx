// TextField: one line of text (song title, clip name, section name) with a label.
//
// Before changing it: `onCommit` fires on Enter and on blur, once per edit; views save names
// there, not on every keystroke, so a rename is one undo step.

import { useId, useRef } from 'preact/hooks';
import { type Tone, toneStyle } from './roles';
import { classes } from './Button';
import './controls.css';

export interface TextFieldProps {
  value: string;
  onInput: (value: string) => void;
  onCommit?: (value: string) => void;
  label: string;
  hideLabel?: boolean;
  placeholder?: string;
  maxLength?: number;
  tone?: Tone;
  size?: 'sm' | 'md';
  disabled?: boolean;
  class?: string;
}

export function TextField(props: TextFieldProps) {
  const { value, onInput, onCommit, label, hideLabel, placeholder, maxLength, tone, size = 'md', disabled } = props;
  const id = useId();
  const start = useRef<string | null>(null);
  const commit = (v: string) => {
    if (start.current !== null && v !== start.current) onCommit?.(v);
    start.current = null;
  };
  return (
    <div class={classes('ag-field', props.class)} style={toneStyle(tone)}>
      <label class={hideLabel ? 'ag-visually-hidden' : 'ag-field__label'} for={id}>{label}</label>
      <input
        id={id}
        class={classes('ag-input', `ag-input--${size}`)}
        type="text"
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        disabled={disabled}
        spellcheck={false}
        autoComplete="off"
        onFocus={() => (start.current = value)}
        onInput={(e) => onInput(e.currentTarget.value)}
        onBlur={(e) => commit(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commit(e.currentTarget.value);
            start.current = e.currentTarget.value;
          }
        }}
      />
    </div>
  );
}
