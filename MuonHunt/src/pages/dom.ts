// A few DOM helpers for the evidence pages (plan T08). No framework: plain elements.
// Text is always set with textContent / text nodes, never as HTML.
import type { CheckRow, Verdict } from './checks';

export type Child = Node | string | number | null | undefined | false;
type Props = Record<string, unknown>;

/** Create an element. `class` sets className; `on...` functions become listeners; true makes a bare attribute. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props | null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === false || value === null || value === undefined) continue;
    if (key === 'class') el.className = String(value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value as EventListener);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  append(el, children);
  return el;
}

export function append(parent: Node, children: readonly Child[]): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    parent.appendChild(typeof child === 'object' ? child : document.createTextNode(String(child)));
  }
}

export function clear(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

/** The element with this id, or a clear error: the page and its script must agree. */
export function mount(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`the page has no #${id}`);
  return el;
}

/* ------------------------------------------------------------------------------------------ */
/* Tables                                                                                       */
/* ------------------------------------------------------------------------------------------ */

export interface Column<T> {
  header: string;
  cell: (row: T) => Child | Child[];
  /** right-align numbers */
  numeric?: boolean;
  /** abbreviation for a screen-reader-friendly header scope */
  className?: string;
}

/**
 * A real table with a caption, column headers and one header cell per row. With `stack`, a narrow
 * screen lays each row out as a small card (explicit roles keep it a table for assistive
 * technology, and every cell carries its column name).
 */
export function dataTable<T>(caption: string, columns: readonly Column<T>[], rows: readonly T[], rowHeader = 0, stack = false): HTMLTableElement {
  const role = (r: string): Props => (stack ? { role: r } : {});
  const head = h('tr', role('row'), ...columns.map((c) => h('th', { scope: 'col', class: c.numeric ? 'num' : '', ...role('columnheader') }, c.header)));
  const body = rows.map((row) => h('tr', role('row'), ...columns.map((c, i) => {
    const content = c.cell(row);
    const kids = Array.isArray(content) ? content : [content];
    return i === rowHeader
      ? h('th', { scope: 'row', class: c.className ?? '', ...role('rowheader') }, ...kids)
      : h('td', { class: [c.numeric ? 'num' : '', c.className ?? ''].join(' ').trim(), 'data-label': stack ? c.header : null, ...role('cell') }, ...kids);
  })));
  return h('table', { class: stack ? 'stack' : '', ...role('table') },
    h('caption', null, caption),
    h('thead', role('rowgroup'), head),
    h('tbody', role('rowgroup'), ...body),
  );
}

/** A table inside a region that scrolls sideways on a narrow screen and can be reached by keyboard. */
export function scrollRegion(label: string, table: HTMLElement): HTMLElement {
  return h('div', { class: 'scroll', role: 'region', 'aria-label': label, tabindex: 0 }, table);
}

const VERDICT_TEXT: Record<Verdict, { icon: string; label: string }> = {
  ok: { icon: '✓', label: 'agrees' },
  differs: { icon: '≠', label: 'differs' },
  order: { icon: '\u2248', label: 'same order of magnitude' },
  info: { icon: '·', label: 'no reference' },
};

export function verdictBadge(verdict: Verdict): HTMLElement {
  const { icon, label } = VERDICT_TEXT[verdict];
  return h('span', { class: `verdict verdict-${verdict}` }, h('span', { 'aria-hidden': 'true', class: 'verdict-icon' }, icon), label);
}

/**
 * The checks table: what is compared, the published value and its source, ours, how they compare,
 * and the verdict. A row's reasons follow it in a full-width row, so nothing hides in a tooltip.
 */
export function checksTable(caption: string, rows: readonly CheckRow[]): HTMLElement {
  // Explicit roles keep the table a table for assistive technology when a narrow screen lays the rows out as cards.
  const head = h('tr', { role: 'row' },
    h('th', { scope: 'col', role: 'columnheader' }, 'What is compared'),
    h('th', { scope: 'col', role: 'columnheader' }, 'Published'),
    h('th', { scope: 'col', role: 'columnheader' }, 'Ours'),
    h('th', { scope: 'col', role: 'columnheader' }, 'Compare'),
    h('th', { scope: 'col', role: 'columnheader' }, 'Verdict'),
  );
  const bodies = rows.map((r) => h('tbody', { id: `row-${r.id}`, class: `check check-${r.verdict}`, role: 'rowgroup' },
    h('tr', { role: 'row' },
      h('th', { scope: 'row', role: 'rowheader', class: 'what' }, h('span', { class: 'what-text' }, r.what), h('span', { class: 'source' }, r.source)),
      h('td', { role: 'cell', class: 'published', 'data-label': 'Published' }, r.published),
      h('td', { role: 'cell', class: 'ours', 'data-label': 'Ours' }, r.ours),
      h('td', { role: 'cell', class: 'compare', 'data-label': 'Compare' }, r.compare),
      h('td', { role: 'cell', class: 'verdict-cell' }, verdictBadge(r.verdict), h('span', { class: 'band' }, r.band),
        r.kind === 'implementation' ? h('span', { class: 'kindtag' }, 'implementation check: the code reproduces what it was built from') : null),
    ),
    h('tr', { role: 'row', class: 'why-row' },
      h('td', { role: 'cell', colspan: 5 }, r.why.length === 1
        ? h('p', { class: 'why' }, r.why[0])
        : h('ul', { class: 'why' }, ...r.why.map((w) => h('li', null, w)))),
    ),
  ));
  const table = h('table', { class: 'checks', role: 'table' },
    h('caption', null, caption),
    h('thead', { role: 'rowgroup' }, head),
    ...bodies,
  );
  return scrollRegion(caption, table);
}

/* ------------------------------------------------------------------------------------------ */
/* Figures                                                                                      */
/* ------------------------------------------------------------------------------------------ */

export interface LegendItem {
  name: string;
  color: string;
  dash?: boolean;
  marker?: 'line' | 'dot' | 'ring' | 'area';
}

export function legend(items: readonly LegendItem[]): HTMLElement {
  return h('ul', { class: 'legend', 'aria-label': 'Key' }, ...items.map((it) => h('li', null,
    h('span', {
      class: `key key-${it.marker ?? 'line'}${it.dash ? ' key-dash' : ''}`,
      style: `--key:${it.color}`,
      'aria-hidden': 'true',
    }),
    it.name,
  )));
}

/** A `details` holding a data table: the text alternative of a chart. */
export function dataDetails(summary: string, table: HTMLElement): HTMLElement {
  return h('details', { class: 'data' }, h('summary', null, summary), scrollRegion(summary, table));
}

/** A figure: a canvas with its text alternative, a legend, the caption and the data table. */
export function figure(options: {
  id: string;
  title: string;
  alt: string;
  caption: Child | Child[];
  canvases: HTMLCanvasElement[];
  legend?: HTMLElement;
  data?: HTMLElement;
}): HTMLElement {
  const caption = Array.isArray(options.caption) ? options.caption : [options.caption];
  // each table's region is named for its chart: several regions called alike are no use to a screen reader's list
  options.data?.querySelector('.scroll')?.setAttribute('aria-label', `The numbers behind: ${options.title}`);
  return h('figure', { class: 'chart', id: options.id },
    h('h3', { class: 'chart-title', id: `${options.id}-title` }, options.title),
    options.legend,
    h('div', { class: 'chart-stack' }, ...options.canvases.map((c) => {
      c.setAttribute('role', 'img');
      c.setAttribute('aria-label', options.alt);
      return h('div', { class: 'chart-wrap' }, c);
    })),
    h('figcaption', null, ...caption),
    options.data,
  );
}

export function canvas(): HTMLCanvasElement {
  return h('canvas', { class: 'plot' });
}

/** The first heading of a section as a link target is the section itself; this makes a stat line. */
export function stat(label: string, value: Child | Child[], note?: Child): HTMLElement {
  const kids = Array.isArray(value) ? value : [value];
  return h('div', { class: 'stat' }, h('dt', null, label), h('dd', null, ...kids, note ? h('small', null, note) : null));
}
