// NameInput: renaming in place. The owner swaps a name's button for this field; it takes focus
// with the text selected, Enter or leaving it keeps the new name, Escape keeps the old one.
// Used for the song title, track names and section names.
//
// Before changing it: `onDone` fires exactly once per edit (null when cancelled or unchanged),
// because each rename is one undo step in the store.

import { useLayoutEffect, useRef } from 'preact/hooks';
import './NameInput.css';

export interface NameInputProps {
  value: string;
  /** Accessible name of the field ("Track name"). */
  label: string;
  onDone: (value: string | null) => void;
  maxLength?: number;
  class?: string;
}

export function NameInput({ value, label, onDone, maxLength = 40, class: cls }: NameInputProps) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useLayoutEffect(() => {
    ref.current?.focus({ preventScroll: true });
    ref.current?.select();
  }, []);
  const finish = (v: string | null) => {
    if (done.current) return;
    done.current = true;
    const t = v?.trim() ?? '';
    onDone(v !== null && t !== '' && t !== value ? t : null);
  };
  return (
    <input
      ref={ref}
      class={`sh-name-input ${cls ?? ''}`}
      type="text"
      aria-label={label}
      defaultValue={value}
      maxLength={maxLength}
      spellcheck={false}
      autoComplete="off"
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          finish(e.currentTarget.value);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          finish(null);
        }
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
    />
  );
}
