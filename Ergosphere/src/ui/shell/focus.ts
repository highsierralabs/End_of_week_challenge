// Where the keyboard focus goes when the thing that had it disappears, and how F6 moves between
// the regions of the page (plan T14 Rev 7, from an accessibility audit; WCAG 2.4.3 and 2.4.1).
//
// The one thing to know before changing anything: the guard only acts when the focus has really
// been lost, that is, when the element that had it is no longer in the page and the page's body
// has the focus instead. A view that puts the focus somewhere itself (the tour's card, a dialog
// closing, the capture panel) does it in a layout effect or synchronously, which runs before the
// guard's mutation callback, so the guard then finds nothing lost and stays out of the way. The
// choice of where to go is the pure `rescuePlan`, which the tests read; the rest is the DOM.

/** What is remembered of the element that last had the focus. */
export interface FocusMemory {
  /** Id of the panel it was in (`data-panel-id`), or null. */
  readonly panelId: string | null;
  /** Id of the tool whose palette it was in (`data-tool-id`), or null. */
  readonly toolId: string | null;
  /** It was a panel's fold button. */
  readonly wasFold: boolean;
}

/** What the page has now that the remembered element is gone. */
export interface FocusScene {
  /** The very frame it was in is still in the page (its view changed under it). */
  readonly sameFrame: boolean;
  /** A frame of the same panel is in the page (the panel was folded or unfolded: a new frame). */
  readonly panelShown: boolean;
  /** The tab that opens and closes that panel is in the page and visible. */
  readonly tabShown: boolean;
  /** The button of that tool is in the page and visible. */
  readonly toolShown: boolean;
}

export type RescueTarget =
  /** The first heading of the panel's content, or its title: the new view's heading. */
  | 'heading'
  /** The fold button of the panel's new frame. */
  | 'fold'
  /** The tab that opened the panel. */
  | 'tab'
  /** The button that took the tool up. */
  | 'tool';

/**
 * Where the focus goes after the element `memory` describes has gone. Null leaves it alone:
 * nothing the shell knows was around it.
 */
export function rescuePlan(memory: FocusMemory, scene: FocusScene): RescueTarget | null {
  if (memory.panelId !== null) {
    if (scene.sameFrame) return 'heading';
    if (scene.panelShown) return memory.wasFold ? 'fold' : 'heading';
    if (scene.tabShown) return 'tab';
    return null;
  }
  if (memory.toolId !== null && scene.toolShown) return 'tool';
  return null;
}

/**
 * The region F6 (or Shift+F6) moves to from region `current` of `count`, skipping those `usable`
 * says are empty; -1 for `current` is "none of them". Null when no region can take the focus.
 */
export function nextRegion(current: number, count: number, back: boolean, usable: (i: number) => boolean): number | null {
  if (count <= 0) return null;
  const step = back ? -1 : 1;
  let i = current < 0 ? (back ? count : -1) : current;
  for (let n = 0; n < count; n++) {
    i = (i + step + count) % count;
    if (i !== current && usable(i)) return i;
  }
  return current >= 0 && usable(current) ? current : null;
}

// ---------------------------------------------------------------------------------------------
// The DOM side.

/**
 * The mark an open sheet carries (`data-region="sheet"`, set by the shell's DockedPanel), Rev 8.
 * Before it, the sheet was looked for as a child of `body`, but the page mounts the interface in
 * a box inside `#app` (src/app/main.tsx) and the sheet sits there beside `.eg-shell`, so F6
 * never stopped on it (found by a review, 2026-12-05).
 */
export const SHEET_REGION = { name: 'region', value: 'sheet' } as const;

/**
 * The regions of the page in the order F6 visits them: the top bar, the rail and the panel at
 * the left, the middle (a tool's palette), the panel and the rail at the right, a sheet, the foot
 * (caption, a panel at the bottom, the time bar, the tab bar), and the picture.
 */
export const REGION_SELECTORS: readonly string[] = [
  '.eg-top',
  '.eg-side--left > .eg-rail',
  '.eg-side--left > .ek-panel',
  '.eg-mid',
  '.eg-side--right > .ek-panel',
  '.eg-side--right > .eg-rail',
  `.ek-panel[data-${SHEET_REGION.name}="${SHEET_REGION.value}"]`,
  '.eg-bottom',
  'canvas.eg-view',
];

const TABBABLE = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function visible(el: Element): boolean {
  return el.getClientRects().length > 0 && !el.closest('[hidden], [inert]');
}

function firstTabbable(root: Element): HTMLElement | null {
  for (const el of Array.from(root.querySelectorAll<HTMLElement>(TABBABLE))) {
    if (visible(el)) return el;
  }
  return null;
}

/** The element to focus in a region: a panel's title (so its name is read), else its first control. */
function entryOf(region: Element): HTMLElement | null {
  if (region instanceof HTMLCanvasElement) return visible(region) ? region : null;
  if (region.classList.contains('ek-panel')) {
    const title = region.querySelector<HTMLElement>('.ek-panel__title');
    if (title && visible(title)) return title;
  }
  return firstTabbable(region);
}

function regions(): Element[] {
  const out: Element[] = [];
  for (const s of REGION_SELECTORS) for (const el of Array.from(document.querySelectorAll(s))) if (visible(el)) out.push(el);
  return out;
}

/** Move the focus to the next region (F6) or the one before (Shift+F6). True when it moved. */
export function focusRegion(back: boolean, from: Element | null = document.activeElement): boolean {
  const list = regions();
  const current = from ? list.findIndex((r) => r === from || r.contains(from)) : -1;
  const at = nextRegion(current, list.length, back, (i) => entryOf(list[i]!) !== null);
  if (at === null) return false;
  entryOf(list[at]!)?.focus({ preventScroll: false });
  return true;
}

function headingOf(frame: Element): HTMLElement | null {
  const body = frame.querySelector('.ek-panel__body');
  if (body && visible(body)) {
    for (const h of Array.from(body.querySelectorAll<HTMLElement>('h2, h3, h4'))) {
      if (!visible(h)) continue;
      if (!h.hasAttribute('tabindex')) h.setAttribute('tabindex', '-1');
      return h;
    }
  }
  return frame.querySelector<HTMLElement>('.ek-panel__title');
}

function memoryOf(el: Element): FocusMemory {
  const frame = el.closest('[data-panel-id]');
  const palette = el.closest('[data-tool-id]');
  return {
    panelId: frame?.getAttribute('data-panel-id') ?? null,
    toolId: palette?.getAttribute('data-tool-id') ?? null,
    wasFold: el.classList.contains('ek-panel__collapse'),
  };
}

/**
 * Watch the page and put the focus back where it belongs when the element that had it is removed.
 * `toolButton(id)` finds the button that takes tool `id` up. Returns the function that stops it.
 */
export function installFocusGuard(toolButton: (id: string) => HTMLElement | null): () => void {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return () => undefined;
  let last: Element | null = null;
  let memory: FocusMemory | null = null;
  let frame: Element | null = null;
  const onFocus = (ev: FocusEvent): void => {
    const t = ev.target;
    if (!(t instanceof Element)) return;
    last = t;
    memory = memoryOf(t);
    frame = t.closest('[data-panel-id]');
  };
  const check = (): void => {
    if (!last || !memory || last.isConnected) return;
    const a = document.activeElement;
    if (a && a !== document.body && a !== document.documentElement) return;
    const m = memory;
    const id = m.panelId;
    const newFrame = id !== null ? Array.from(document.querySelectorAll(`[data-panel-id="${CSS.escape(id)}"]`)).find(visible) ?? null : null;
    const tab = id !== null ? Array.from(document.querySelectorAll<HTMLElement>(`[data-panel-tab="${CSS.escape(id)}"]`)).find(visible) ?? null : null;
    const tool = m.toolId !== null ? toolButton(m.toolId) : null;
    const plan = rescuePlan(m, {
      sameFrame: frame !== null && frame.isConnected,
      panelShown: newFrame !== null,
      tabShown: tab !== null,
      toolShown: tool !== null && visible(tool),
    });
    let target: HTMLElement | null = null;
    if (plan === 'heading') target = headingOf(frame !== null && frame.isConnected ? frame : newFrame!);
    else if (plan === 'fold') target = newFrame?.querySelector<HTMLElement>('.ek-panel__collapse') ?? (newFrame ? headingOf(newFrame) : null);
    else if (plan === 'tab') target = tab;
    else if (plan === 'tool') target = tool;
    last = null;
    memory = null;
    frame = null;
    target?.focus({ preventScroll: true });
  };
  // A press on something that takes no focus leaves it on the body with the element still in the
  // page: that is the visitor's doing, and the element is forgotten, so that its removal later
  // does not pull the focus back.
  const onBlur = (ev: FocusEvent): void => {
    const t = ev.target;
    queueMicrotask(() => {
      if (t !== last || !(t instanceof Element) || !t.isConnected) return;
      const a = document.activeElement;
      if (!a || a === document.body || a === document.documentElement) {
        last = null;
        memory = null;
        frame = null;
      }
    });
  };
  const observer = new MutationObserver(check);
  observer.observe(document.body, { childList: true, subtree: true });
  document.addEventListener('focusin', onFocus, true);
  document.addEventListener('focusout', onBlur, true);
  return () => {
    observer.disconnect();
    document.removeEventListener('focusin', onFocus, true);
    document.removeEventListener('focusout', onBlur, true);
  };
}
