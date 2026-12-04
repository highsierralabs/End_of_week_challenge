// Panel, Toolbar and Tabs: the frames the views are built in. A panel is a near-black box with a
// letter-spaced title and a thin rule lit in its hue; a toolbar is a labelled row of controls;
// tabs switch between views (top tabs on wide screens, a bottom bar on phones).
//
// Before changing it: Tabs and TabPanel are linked by ids built from the `id` the caller gives
// Tabs ("<id>-tab-<tab>", "<id>-panel-<tab>"); TabPanel needs the same id to wire aria-controls.

import { type ComponentChildren, type TargetedKeyboardEvent } from 'preact';
import { useId, useRef } from 'preact/hooks';
import { type IconName, Icon } from './icons';
import { type Tone, toneStyle } from './roles';
import { classes } from './Button';
import './layout.css';

export interface PanelProps {
  title?: ComponentChildren;
  /** Controls at the right of the title row. */
  actions?: ComponentChildren;
  tone?: Tone;
  /** Less padding, for dense panels (a synth panel's groups). */
  dense?: boolean;
  /** Draw the title rule lit (the selected track's panel). Default true. */
  lit?: boolean;
  children?: ComponentChildren;
  class?: string;
  /** Rendered element: a <section> by default, named by its title. */
  as?: 'section' | 'div';
}

export function Panel({ title, actions, tone, dense, lit = true, children, class: cls, as = 'section' }: PanelProps) {
  const id = useId();
  const Tag = as;
  return (
    <Tag
      class={classes('ag-panel', dense && 'ag-panel--dense', lit && 'ag-panel--lit', cls)}
      style={toneStyle(tone)}
      aria-labelledby={title !== undefined && as === 'section' ? `${id}-title` : undefined}
    >
      {(title !== undefined || actions !== undefined) && (
        <header class="ag-panel__head">
          {title !== undefined && <h3 class="ag-panel__title" id={`${id}-title`}>{title}</h3>}
          {actions !== undefined && <div class="ag-panel__actions">{actions}</div>}
        </header>
      )}
      <div class="ag-panel__body">{children}</div>
    </Tag>
  );
}

export interface ToolbarProps {
  /** Accessible name of the toolbar. */
  label: string;
  children?: ComponentChildren;
  class?: string;
}

export function Toolbar({ label, children, class: cls }: ToolbarProps) {
  return (
    <div role="toolbar" aria-label={label} class={classes('ag-toolbar', cls)}>
      {children}
    </div>
  );
}

/** A thin vertical rule between groups in a toolbar. */
export function ToolbarDivider() {
  return <span class="ag-toolbar__div" aria-hidden="true" />;
}

export interface TabItem<V extends string> {
  id: V;
  label: string;
  icon?: IconName;
}

export interface TabsProps<V extends string> {
  /** Prefix for the tab and panel ids. */
  id: string;
  tabs: readonly TabItem<V>[];
  value: V;
  onChange: (id: V) => void;
  /** Accessible name of the tab list. */
  label: string;
  /** 'line' for top tabs, 'bar' for a phone's bottom tab bar (icon over label). */
  variant?: 'line' | 'bar';
  tone?: Tone;
  class?: string;
}

export function Tabs<V extends string>({ id, tabs, value, onChange, label, variant = 'line', tone, class: cls }: TabsProps<V>) {
  const list = useRef<HTMLDivElement>(null);
  const index = Math.max(0, tabs.findIndex((t) => t.id === value));
  const onKeyDown = (e: TargetedKeyboardEvent<HTMLDivElement>) => {
    const map: Record<string, number> = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 };
    const to = map[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const n = tabs.length;
    const next = ((to % n) + n) % n;
    const t = tabs[next];
    if (!t) return;
    onChange(t.id);
    list.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  };
  return (
    <div ref={list} role="tablist" aria-label={label} class={classes('ag-tabs', `ag-tabs--${variant}`, cls)} style={toneStyle(tone)} onKeyDown={onKeyDown}>
      {tabs.map((t, i) => (
        <button
          type="button"
          role="tab"
          key={t.id}
          id={`${id}-tab-${t.id}`}
          aria-controls={`${id}-panel-${t.id}`}
          aria-selected={i === index}
          tabIndex={i === index ? 0 : -1}
          class="ag-tab"
          onClick={() => onChange(t.id)}
        >
          {t.icon && <Icon name={t.icon} size={variant === 'bar' ? 20 : 16} />}
          <span class="ag-tab__text">{t.label}</span>
        </button>
      ))}
    </div>
  );
}

export interface TabPanelProps {
  /** The `id` given to Tabs. */
  tabsId: string;
  tab: string;
  active: boolean;
  children?: ComponentChildren;
  class?: string;
  /** -1 lets script focus the panel itself (the shell's skip links do on a phone); omitted, it is not focusable. */
  tabIndex?: number;
}

/** The content of one tab; hidden (but kept mounted) when not active. */
export function TabPanel({ tabsId, tab, active, children, class: cls, tabIndex }: TabPanelProps) {
  return (
    <div role="tabpanel" id={`${tabsId}-panel-${tab}`} aria-labelledby={`${tabsId}-tab-${tab}`} hidden={!active} class={cls} tabIndex={tabIndex}>
      {children}
    </div>
  );
}
