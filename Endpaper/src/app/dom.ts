// Small DOM helpers and the icons, so the rest of the interface reads as what it builds.

type Child = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K, attrs: Record<string, string | number | boolean | ((e: Event) => void)> = {}, ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v);
    else if (k === 'class') el.className = String(v);
    else if (k === 'html') el.innerHTML = String(v);
    else if (v === false) continue;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c);
  }
  return el;
}

const svg = (body: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICON = {
  drop: svg('<path d="M12 3.5c3 4 5.5 6.8 5.5 10a5.5 5.5 0 0 1-11 0c0-3.200 2.500-6 5.500-10z"/>'),
  sprinkle: svg('<circle cx="6" cy="7" r="1.6"/><circle cx="13" cy="5" r="1.1"/><circle cx="17.500" cy="10" r="1.800"/><circle cx="9" cy="13" r="1.300"/><circle cx="15" cy="16.500" r="1.500"/><circle cx="6.500" cy="18" r="1"/>'),
  stylus: svg('<path d="M5 19 17.500 6.500"/><path d="m17.500 6.500 1.500-1.500"/><circle cx="5" cy="19" r="1" fill="currentColor"/>'),
  rake: svg('<path d="M3 8h18"/><path d="M5 8v9M9.670 8v9M14.330 8v9M19 8v9"/>'),
  comb: svg('<path d="M3 7h18"/><path d="M4.500 7v8M7 7v8M9.500 7v8M12 7v8M14.500 7v8M17 7v8M19.500 7v8"/>'),
  swirl: svg('<path d="M12 12a1.500 1.500 0 1 1 1.500 1.500A3.500 3.500 0 1 1 10 10a5.500 5.500 0 1 1 5.500 5.500A7.500 7.500 0 0 1 8 8"/>'),
  throw: svg('<path d="M4 20 9.500 14.500"/><path d="m8 13 3 3 2.500-1-4.500-4.500z"/><circle cx="15" cy="6" r="1"/><circle cx="19" cy="9" r="1.200"/><circle cx="18.500" cy="4.500" r=".8"/><circle cx="14.500" cy="10" r=".8"/>'),
  undo: svg('<path d="M8 7 4 11l4 4"/><path d="M4 11h10a5 5 0 0 1 0 10h-3"/>'),
  redo: svg('<path d="m16 7 4 4-4 4"/><path d="M20 11H10a5 5 0 0 0 0 10h3"/>'),
  skim: svg('<path d="M3 9h18"/><path d="M5 9c1 6 2.500 9 7 9s6-3 7-9"/><path d="M9 13h6"/>'),
  book: svg('<path d="M4 5.500C6.500 4.500 9.500 4.500 12 6c2.500-1.500 5.500-1.500 8-.5v13c-2.500-1-5.500-1-8 .5-2.500-1.500-5.500-1.500-8-.5z"/><path d="M12 6v13"/>'),
  play: svg('<path d="M8 5.500v13l10-6.500z"/>'),
  stop: svg('<rect x="7" y="7" width="10" height="10" rx="1"/>'),
  water: svg('<path d="M3 9c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M3 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>'),
  note: svg('<path d="M9 18V6l10-2v12"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="16.500" cy="16" r="2.500"/>'),
  info: svg('<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5"/><circle cx="12" cy="8" r=".6" fill="currentColor"/>'),
  rock: svg('<path d="M5 7.500 12 5l7 2.500v9L12 19l-7-2.500z"/><path d="M7 10c1.700-1.200 3.300 1.200 5 0s3.300 1.200 5 0M7 13.500c1.700-1.200 3.300 1.200 5 0s3.300 1.200 5 0"/>'),
  palette: svg('<path d="M12 3.500a8.500 8.500 0 1 0 0 17c1.400 0 2-.900 2-1.800 0-1.700-1.300-2 -1.300-3.200 0-1 .800-1.700 1.900-1.700H17a3.500 3.500 0 0 0 3.500-3.500c0-3.800-3.800-6.800-8.500-6.800z"/><circle cx="8" cy="10" r="1" fill="currentColor"/><circle cx="12" cy="7.500" r="1" fill="currentColor"/><circle cx="16" cy="10" r="1" fill="currentColor"/>'),
  kept: svg('<rect x="4" y="5" width="7" height="6" rx="1"/><rect x="13" y="5" width="7" height="6" rx="1"/><rect x="4" y="13" width="7" height="6" rx="1"/><rect x="13" y="13" width="7" height="6" rx="1"/>'),
} as const;

/**
 * Call `fn` when the element is pressed. A touch that the browser declines to turn into a
 * click still counts, as long as the finger lifts on the element: straight after a flick across
 * the bath some browsers swallow the next tap, and a tool must not be lost to that.
 */
export function press(el: HTMLElement, fn: () => void): void {
  let touched = -1e9;
  el.addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'touch' || (el as HTMLButtonElement).disabled || el.closest('[inert]')) return;
    const r = el.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
    touched = performance.now();
    fn();
  });
  el.addEventListener('click', (e) => {
    // Only the click that the same touch goes on to make is passed over: one from the keyboard
    // (no pointer, no count) or from a mouse is a press of its own.
    const kind = (e as PointerEvent).pointerType;
    const byTouch = kind === 'touch' || (!kind && e.detail > 0);
    if (byTouch && performance.now() - touched < 1000) { touched = -1e9; return; }
    fn();
  });
}

/** Offer a blob to the visitor as a file. */
export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
