// A line of words for the visitor, from the app itself (a link that would not open). The store has
// its own toast for what happens in a game; this one is for what happens before there is a game on
// screen, and is the one the app uses if the store has no way to say it. It lives on the body, not
// in the interface's own container, which the interface owns and redraws.
import type { GameStore } from '../contracts';

/** How long a toast stays, ms. */
export const TOAST_MS = 5000;

export function showToast(doc: Document, text: string, ms: number = TOAST_MS): () => void {
  const toast = doc.createElement('div');
  toast.className = 'app-toast';
  toast.setAttribute('role', 'status');
  toast.textContent = text;
  const close = (): void => toast.remove();
  toast.addEventListener('click', close);
  doc.body.appendChild(toast);
  const timer = setTimeout(close, ms);
  return () => {
    clearTimeout(timer);
    close();
  };
}

/** A store that can say a line itself (`notify`), if it ever can. */
type Notifying = { notify?: (text: string, kind?: 'info' | 'error') => void };

/** Say `text`: through the store when it has a way, else with the app's own toast. */
export function notifier(store: GameStore, doc: Document): (text: string) => void {
  return (text) => {
    const native = (store as Notifying).notify;
    if (typeof native === 'function') native.call(store, text, 'info');
    else showToast(doc, text);
  };
}
