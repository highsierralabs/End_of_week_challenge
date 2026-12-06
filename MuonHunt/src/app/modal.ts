// Tells the scene when a dialog is on top of it. The interface marks its screen `inert` while the
// "How it works" panel, the large radiographs or the guided tour is open (src/ui/App.tsx); while that
// is so the 3D canvas must not be a Tab stop, or the keyboard would reach it behind the dialog.
// Read from the page, because the dialog's state belongs to the interface and not to the store.

/** The part of an element this needs. */
export interface ModalRoot {
  querySelector(selector: string): unknown;
}

/** What `MutationObserver` offers, so a test can stand in for it. */
export interface Watcher {
  observe(target: unknown, options: Record<string, unknown>): void;
  disconnect(): void;
}

/** What marks a screen as covered. */
export const COVERED = '.hud[inert]';

/**
 * Calls `apply(open)` with the current state at once, and again whenever it changes. Returns a
 * function that stops watching.
 */
export function trackModal(
  root: ModalRoot,
  apply: (open: boolean) => void,
  make: (callback: () => void) => Watcher = (callback) => new MutationObserver(callback),
): () => void {
  let last: boolean | null = null;
  const check = (): void => {
    const open = root.querySelector(COVERED) !== null;
    if (open === last) return;
    last = open;
    apply(open);
  };
  const watcher = make(check);
  watcher.observe(root, { attributes: true, attributeFilter: ['inert'], childList: true, subtree: true });
  check();
  return () => watcher.disconnect();
}
