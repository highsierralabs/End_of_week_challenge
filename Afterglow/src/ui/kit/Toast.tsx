// Toast: short notes that appear at the bottom and go away by themselves ("Link copied",
// "Saved"). `toast(message)` from anywhere; `<ToastHost />` mounted once by the app renders
// them in a polite live region, so screen readers announce them without moving focus.
//
// Before changing it: the live region must exist before the first toast arrives, or the first
// announcement is lost; that is why ToastHost always renders its container, even when empty.
// Toasts sit where they cover the least (overlay.css: bottom left on a wide screen, over the
// scene picture; above the tab bar on a phone, narrow). The container lets clicks through; a toast itself
// takes a click or tap and goes away, so a control it covers is one tap away and never clicked
// unseen. Keyboard users are not blocked by it (it holds no focusable element).

import { signal } from '@preact/signals';
import { type Tone, toneStyle } from './roles';
import './overlay.css';

export interface ToastItem {
  id: number;
  message: string;
  tone?: Tone;
}

export const toasts = signal<readonly ToastItem[]>([]);
let seq = 0;

/** Show a short message for `ms` (default 3.2 s). Returns a function that dismisses it early. */
export function toast(message: string, opts: { tone?: Tone; ms?: number } = {}): () => void {
  const id = ++seq;
  toasts.value = [...toasts.value.slice(-2), { id, message, tone: opts.tone }];
  const dismiss = () => dismissToast(id);
  setTimeout(dismiss, opts.ms ?? 3200);
  return dismiss;
}

/** Take one toast away now (a click or tap on it). */
export function dismissToast(id: number): void {
  toasts.value = toasts.value.filter((t) => t.id !== id);
}

export function ToastHost() {
  return (
    <div class="ag-toasts" role="status" aria-live="polite">
      {toasts.value.map((t) => (
        <div class="ag-toast" key={t.id} style={toneStyle(t.tone)} onClick={() => dismissToast(t.id)}>
          <span class="ag-toast__led" aria-hidden="true" />
          {t.message}
        </div>
      ))}
    </div>
  );
}
