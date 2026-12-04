// A one-line search box, shared by the catalog and the notes panel (plan T18). The kit (plan
// T12) has number fields and no text field; this follows the look of its number field: a well
// with a rule along its foot.
//
// The one thing to know before changing anything: the visible hint inside the box is a
// placeholder, which disappears on typing and is not a name. The accessible name is the
// `label`, always present for a screen reader. The clear button appears only when there is
// something to clear, and puts the focus back in the box.
import { useRef } from 'preact/hooks';
import { IconButton } from '../kit';
import './search.css';

export interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** Accessible name: "Search the catalog by name". */
  label: string;
  /** Shown in the empty box: "Search by name". */
  placeholder: string;
}

export function SearchField({ value, onChange, label, placeholder }: SearchFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div class="sf">
      <input
        ref={input}
        class="sf__input"
        type="search"
        value={value}
        aria-label={label}
        placeholder={placeholder}
        autocomplete="off"
        autocapitalize="off"
        spellcheck={false}
        enterkeyhint="search"
        onInput={(e) => onChange((e.currentTarget as HTMLInputElement).value)}
        onKeyDown={(e) => {
          // Escape empties the box first; a second Escape is left for whatever is around it.
          if (e.key === 'Escape' && value !== '') {
            e.stopPropagation();
            onChange('');
          }
        }}
      />
      {value !== '' && (
        <IconButton
          icon="close"
          label="Clear the search"
          class="sf__clear"
          onClick={() => {
            onChange('');
            input.current?.focus();
          }}
        />
      )}
    </div>
  );
}
