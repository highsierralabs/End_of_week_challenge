// Panel: the frame every panel sits in (plan T12). A title bar with an icon, a collapse button
// and room for a few actions; a body that scrolls. On a wide screen the app shell places it at
// its dock side; below 900 px it is a sheet that rises from the bottom edge.
//
// The one thing to know before changing anything: the frame does not decide where it sits on a
// wide screen. It fills the box the shell (T14) gives it and only marks its dock side, so the
// rule falls on the edge that faces the picture. The sheet form is CSS alone (the same 900 px
// as architecture.md section 8), so a panel needs no code to be usable on a phone.
import { type ComponentChildren } from 'preact';
import { useId } from 'preact/hooks';
import { type Dock } from '../../contracts/ui';
import { IconButton } from './Button';
import { Icon } from './icons';
import { cx } from './util';
import './panel.css';

export interface PanelProps {
  title: string;
  /** Name of a kit icon (`PanelDef.icon`); one that does not exist draws nothing. */
  icon?: string;
  /** Which window edge it sits flush against; leave out for a box that floats. 'modal' panels go in a `Dialog` instead. */
  dock?: Dock;
  children?: ComponentChildren;
  /** Folded to its title bar. */
  collapsed?: boolean;
  /** Present: the title bar gets a collapse button. */
  onCollapse?: (collapsed: boolean) => void;
  /** Present: the title bar gets a close button. */
  onClose?: () => void;
  /** Small controls in the title bar, before collapse and close. */
  actions?: ComponentChildren;
  /** False keeps it a docked box at any width (the kit's own gallery uses this). */
  sheet?: boolean;
  /**
   * Rev 6: data attributes for the frame, `{ 'panel-id': 'catalog' }` becoming
   * `data-panel-id="catalog"`, so the shell can find the frame again, for instance to put the
   * keyboard focus back after the frame is replaced or closed.
   */
  marks?: Readonly<Record<string, string>>;
  class?: string;
}

export function Panel({ title, icon, dock, children, collapsed = false, onCollapse, onClose, actions, sheet = true, marks, class: cls }: PanelProps) {
  const id = useId();
  const data: Record<string, string> = {};
  if (marks) for (const [k, v] of Object.entries(marks)) data[`data-${k}`] = v;
  return (
    <section {...data} class={cx('ek-panel', sheet && 'ek-panel--sheet', cls)} data-dock={dock} data-collapsed={collapsed ? 'true' : 'false'} aria-labelledby={`${id}-t`}>
      <header class="ek-panel__head">
        {icon && <Icon name={icon} class="ek-panel__icon" />}
        {/* Rev 6: focusable by script (not by Tab), so the focus has somewhere to go when the panel's view changes under it. */}
        <h2 id={`${id}-t`} class="ek-panel__title" tabIndex={-1}>{title}</h2>
        {actions !== undefined && <div class="ek-panel__actions">{actions}</div>}
        {onCollapse && (
          <IconButton
            icon="chevron"
            class="ek-panel__collapse"
            // Rev 3: not "Show" and "Hide", which name the shell's tab that opens and closes the same panel.
            label={collapsed ? `Unfold ${title}` : `Fold ${title} to its title`}
            expanded={!collapsed}
            controls={`${id}-b`}
            onClick={() => onCollapse(!collapsed)}
          />
        )}
        {onClose && <IconButton icon="close" label={`Close ${title}`} onClick={onClose} />}
      </header>
      <div id={`${id}-b`} class="ek-panel__body" hidden={collapsed}>
        {children}
      </div>
    </section>
  );
}

export interface PanelSectionProps {
  /** A small heading over a group of rows. */
  title?: string;
  children?: ComponentChildren;
  class?: string;
}

/** A group of rows inside a panel, separated from the next by a thin rule. */
export function PanelSection({ title, children, class: cls }: PanelSectionProps) {
  return (
    <div class={cx('ek-section', cls)}>
      {title && <h3 class="ek-section__title">{title}</h3>}
      {children}
    </div>
  );
}
