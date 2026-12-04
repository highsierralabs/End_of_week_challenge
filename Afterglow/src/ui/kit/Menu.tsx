// Menu: a button that opens a list of actions. Arrow keys move, Home and End jump, Enter or
// Space picks, Escape closes and returns focus to the button, a press outside closes.
//
// Before changing it: the list is fixed-positioned in a portal from the button's rectangle when
// it opens (so panels with overflow never clip it) and flips upward when there is no room below,
// which matters above a phone's bottom tab bar.

import { type ComponentChildren, createPortal } from 'preact';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { type ButtonSize, type ButtonVariant, Button } from './Button';
import { type IconName, Icon } from './icons';
import { portalHost } from './portal';
import './overlay.css';

export interface MenuItem {
  id: string;
  label: string;
  icon?: IconName;
  /** Short text at the right (a key, a count). */
  hint?: string;
  disabled?: boolean;
  /** Draws the item in the danger tone (delete). */
  danger?: boolean;
  /** Makes it a checkable item. */
  checked?: boolean;
}

export interface MenuProps {
  /** The button's accessible name, and its text unless `iconOnly`. */
  label: string;
  items: readonly MenuItem[];
  onSelect: (id: string) => void;
  icon?: IconName;
  iconOnly?: boolean;
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Align the list with the button's left or right edge. */
  align?: 'start' | 'end';
  /** Extra content before the items (a heading). */
  header?: ComponentChildren;
}

const GAP = 4;
const EDGE = 8;

export function Menu({ label, items, onSelect, icon, iconOnly, variant = 'ghost', size = 'md', align = 'start', header }: MenuProps) {
  const id = useId();
  const wrap = useRef<HTMLSpanElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<null | 'first' | 'last'>(null);

  const button = () => wrap.current?.querySelector<HTMLButtonElement>('button');
  const itemEls = () => Array.from(list.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]:not(:disabled)') ?? []);
  const close = (refocus: boolean) => {
    setOpen(null);
    if (refocus) button()?.focus();
  };

  // Place the list and move focus into it.
  useLayoutEffect(() => {
    const el = list.current;
    const b = button();
    if (!open || !el || !b) return;
    const r = b.getBoundingClientRect();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const below = window.innerHeight - r.bottom;
    const top = below >= h + GAP + EDGE || below > r.top ? r.bottom + GAP : r.top - GAP - h;
    let left = align === 'end' ? r.right - w : r.left;
    left = Math.min(window.innerWidth - EDGE - w, Math.max(EDGE, left));
    el.style.top = `${Math.max(EDGE, top)}px`;
    el.style.left = `${left}px`;
    el.style.maxHeight = `${window.innerHeight - 2 * EDGE}px`;
    const all = itemEls();
    (open === 'last' ? all[all.length - 1] : all[0])?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!list.current?.contains(t) && !wrap.current?.contains(t)) close(false);
    };
    const resize = () => close(false);
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', resize);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', resize);
    };
  }, [open]);

  const onListKey = (e: KeyboardEvent) => {
    const all = itemEls();
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    const go = (n: number) => all[((n % all.length) + all.length) % all.length]?.focus();
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); go(i + 1); break;
      case 'ArrowUp': e.preventDefault(); go(i - 1); break;
      case 'Home': e.preventDefault(); go(0); break;
      case 'End': e.preventDefault(); go(all.length - 1); break;
      case 'Escape': e.preventDefault(); e.stopPropagation(); close(true); break;
      case 'Tab': close(false); break;
      default: {
        // Type-ahead: the first item starting with the typed letter.
        if (e.key.length === 1 && /\S/.test(e.key)) {
          const k = e.key.toLowerCase();
          const j = all.findIndex((el, n) => n > i && el.textContent?.trim().toLowerCase().startsWith(k));
          const any = j >= 0 ? j : all.findIndex((el) => el.textContent?.trim().toLowerCase().startsWith(k));
          if (any >= 0) go(any);
        }
      }
    }
  };

  return (
    <span ref={wrap} class="ag-menu-anchor">
      <Button
        variant={variant}
        size={size}
        icon={icon}
        class={iconOnly ? 'ag-btn--icon' : undefined}
        aria-label={iconOnly ? label : undefined}
        title={iconOnly ? label : undefined}
        aria-haspopup="menu"
        aria-expanded={open !== null}
        aria-controls={open ? `${id}-menu` : undefined}
        onClick={() => (open ? close(false) : setOpen('first'))}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(e.key === 'ArrowUp' ? 'last' : 'first');
          }
        }}
      >
        {iconOnly ? undefined : (
          <>
            {label}
            <Icon name="chevronDown" size={14} class="ag-menu__chev" />
          </>
        )}
      </Button>
      {open &&
        createPortal(
          <div ref={list} id={`${id}-menu`} role="menu" aria-label={label} class="ag-menu" onKeyDown={onListKey}>
            {header !== undefined && <div class="ag-menu__header">{header}</div>}
            {items.map((it) => (
              <button
                type="button"
                key={it.id}
                role={it.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
                aria-checked={it.checked}
                tabIndex={-1}
                disabled={it.disabled}
                class={`ag-menu__item${it.danger ? ' ag-menu__item--danger' : ''}`}
                onClick={() => {
                  close(true);
                  onSelect(it.id);
                }}
              >
                <span class="ag-menu__icon" aria-hidden="true">
                  {it.checked ? <Icon name="check" size={16} /> : it.icon ? <Icon name={it.icon} size={16} /> : null}
                </span>
                <span class="ag-menu__label">{it.label}</span>
                {it.hint && <span class="ag-menu__hint ag-num" aria-hidden="true">{it.hint}</span>}
              </button>
            ))}
          </div>,
          portalHost(wrap.current),
        )}
    </span>
  );
}
