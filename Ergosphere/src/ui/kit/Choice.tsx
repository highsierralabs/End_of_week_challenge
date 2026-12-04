// Segmented choice, Select, Tabs and Disclosure (plan T12): choosing one of a few, one of many,
// one view of several, and showing or hiding a section.
//
// The one thing to know before changing anything: Segmented and Tabs are single tab stops with
// arrow keys inside (a "roving" tab index), as the ARIA patterns for a radio group and a tab
// list say; only the chosen item is in the tab order. Select is the browser's own <select>, so
// a phone shows its own picker and every keyboard habit works; only its closed face is styled.
import { type ComponentChildren } from 'preact';
import { useId, useRef, useState } from 'preact/hooks';
import { type IconName, Icon } from './icons';
import { cx, rovingIndex } from './util';
import './controls.css';

export interface ChoiceOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly icon?: IconName;
  readonly disabled?: boolean;
}

/** Move focus to the item an arrow key reaches, skipping disabled ones, and report its index. */
function rove(event: KeyboardEvent, from: number, items: readonly { readonly disabled?: boolean }[], root: HTMLElement | null, selector: string): number | null {
  let i = from;
  for (let tries = 0; tries < items.length; tries++) {
    const next = rovingIndex(event.key, i, items.length);
    if (next === null) return null;
    if (!items[next]?.disabled) {
      event.preventDefault();
      root?.querySelectorAll<HTMLElement>(selector)[next]?.focus();
      return next;
    }
    // Home and End land on a disabled item only once; walk on from there.
    i = next;
    if (event.key === 'Home' || event.key === 'End') return null;
  }
  return null;
}

export interface SegmentedProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: readonly ChoiceOption<T>[];
  /** Accessible name of the group. */
  label: string;
  /** Show only the icons; each option's label is then its accessible name. */
  iconsOnly?: boolean;
  disabled?: boolean;
  class?: string;
}

/** A few choices side by side, exactly one chosen. */
export function Segmented<T extends string>({ value, onChange, options, label, iconsOnly, disabled, class: cls }: SegmentedProps<T>) {
  const root = useRef<HTMLDivElement>(null);
  const current = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div ref={root} role="radiogroup" aria-label={label} aria-disabled={disabled} class={cx('ek-seg', cls)}>
      {options.map((o, i) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          class="ek-seg__item"
          aria-checked={o.value === value}
          aria-label={iconsOnly ? o.label : undefined}
          title={iconsOnly ? o.label : undefined}
          tabIndex={i === current ? 0 : -1}
          disabled={disabled || o.disabled}
          onClick={() => { if (o.value !== value) onChange(o.value); }}
          onKeyDown={(e) => {
            const next = rove(e, i, options, root.current, '.ek-seg__item');
            if (next !== null && options[next]!.value !== value) onChange(options[next]!.value);
          }}
        >
          {o.icon && <Icon name={o.icon} />}
          {!iconsOnly && <span>{o.label}</span>}
        </button>
      ))}
    </div>
  );
}

export interface SelectProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: readonly ChoiceOption<T>[];
  /** Visible label and accessible name. */
  label: string;
  /** Keep the name for screen readers but do not show it. */
  hideLabel?: boolean;
  disabled?: boolean;
  class?: string;
}

/** One of many, in a menu. */
export function Select<T extends string>({ value, onChange, options, label, hideLabel, disabled, class: cls }: SelectProps<T>) {
  return (
    <label class={cx('ek-field', cls)}>
      <span class={hideLabel ? 'ek-sr' : 'ek-field__label'}>{label}</span>
      <span class="ek-select">
        <select value={value} disabled={disabled} onChange={(e) => onChange((e.currentTarget as HTMLSelectElement).value as T)}>
          {options.map((o) => <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>)}
        </select>
        <Icon name="chevron" class="ek-select__chevron" />
      </span>
    </label>
  );
}

export interface TabsProps<T extends string> {
  /** Shared with the TabPanels, so each tab and its panel can name each other. */
  id: string;
  value: T;
  onChange: (value: T) => void;
  tabs: readonly ChoiceOption<T>[];
  /** Accessible name of the tab list. */
  label: string;
  class?: string;
}

/** A row of tabs. Arrow keys move and choose at once; put each view in a `TabPanel`. */
export function Tabs<T extends string>({ id, value, onChange, tabs, label, class: cls }: TabsProps<T>) {
  const root = useRef<HTMLDivElement>(null);
  const current = Math.max(0, tabs.findIndex((t) => t.value === value));
  return (
    <div ref={root} role="tablist" aria-label={label} class={cx('ek-tabs', cls)}>
      {tabs.map((t, i) => (
        <button
          key={t.value}
          type="button"
          role="tab"
          id={`${id}-tab-${t.value}`}
          class="ek-tabs__tab"
          aria-selected={t.value === value}
          aria-controls={`${id}-panel-${t.value}`}
          tabIndex={i === current ? 0 : -1}
          disabled={t.disabled}
          onClick={() => { if (t.value !== value) onChange(t.value); }}
          onKeyDown={(e) => {
            const next = rove(e, i, tabs, root.current, '.ek-tabs__tab');
            if (next !== null && tabs[next]!.value !== value) onChange(tabs[next]!.value);
          }}
        >
          {t.icon && <Icon name={t.icon} />}
          <span>{t.label}</span>
        </button>
      ))}
    </div>
  );
}

export interface TabPanelProps {
  /** The `id` given to the `Tabs`. */
  tabs: string;
  /** The value of the tab this panel belongs to. */
  value: string;
  /** Whether that tab is the chosen one; a panel that is not active is not rendered. */
  active: boolean;
  children?: ComponentChildren;
  class?: string;
}

export function TabPanel({ tabs, value, active, children, class: cls }: TabPanelProps) {
  if (!active) return null;
  return (
    <div role="tabpanel" id={`${tabs}-panel-${value}`} aria-labelledby={`${tabs}-tab-${value}`} tabIndex={0} class={cx('ek-tabpanel', cls)}>
      {children}
    </div>
  );
}

export interface DisclosureProps {
  title: string;
  children?: ComponentChildren;
  /** Controlled: whether it is open, and what to do when the visitor asks to change that. */
  open?: boolean;
  onToggle?: (open: boolean) => void;
  /** Uncontrolled: how it starts. */
  defaultOpen?: boolean;
  /** Something at the right of the title row (a count, a small button). */
  aside?: ComponentChildren;
  /**
   * Accessible name of the button when the title alone does not tell it from its neighbours:
   * "All values and sources, Sagittarius A*". Begin it with the visible title, so that someone
   * who speaks what they see still reaches it.
   */
  label?: string;
  class?: string;
}

/** A titled section that folds away. */
export function Disclosure({ title, children, open, onToggle, defaultOpen = false, aside, label, class: cls }: DisclosureProps) {
  const id = useId();
  const [own, setOwn] = useState(defaultOpen);
  const isOpen = open ?? own;
  const toggle = () => {
    if (open === undefined) setOwn(!isOpen);
    onToggle?.(!isOpen);
  };
  return (
    <div class={cx('ek-disc', cls)} data-open={isOpen ? 'true' : 'false'}>
      <div class="ek-disc__head">
        <button type="button" id={`${id}-b`} class="ek-disc__button" aria-label={label} aria-expanded={isOpen} aria-controls={`${id}-r`} onClick={toggle}>
          <Icon name="chevron" class="ek-disc__chevron" />
          <span>{title}</span>
        </button>
        {aside !== undefined && <span class="ek-disc__aside">{aside}</span>}
      </div>
      <div id={`${id}-r`} role="region" aria-labelledby={`${id}-b`} class="ek-disc__body" hidden={!isOpen}>
        {isOpen && children}
      </div>
    </div>
  );
}
