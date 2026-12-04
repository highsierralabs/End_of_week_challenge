// Toasts: short messages that appear at the bottom of the page and go by themselves (plan T12).
// Any code calls `toast(text)`; the app shell renders one `ToastHost`.
//
// The one thing to know before changing anything: the host is a live region that is in the
// page from the start and stays there, because a screen reader only announces text added to a
// region it already knows. It renders as a child of <body> marked data-ek-keep, which is what
// an open dialog looks for when it makes the rest of the page inert (Dialog.tsx).
// A toast never takes focus and never holds the only copy of something a visitor must act on.
import { createPortal } from 'preact';
import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { IconButton } from './Button';
import { Icon } from './icons';
import { cx } from './util';
import './overlay.css';

export type ToastTone = 'info' | 'ok' | 'danger';

export interface ToastOptions {
  readonly tone?: ToastTone;
  /** Milliseconds before it goes; 0 keeps it until dismissed. */
  readonly timeout?: number;
}

interface ToastItem {
  readonly id: number;
  readonly text: string;
  readonly tone: ToastTone;
  readonly timeout: number;
}

/** Long enough to read a sentence; a visitor who needs longer can hover or focus it. */
const DEFAULT_TIMEOUT = 6000;
/** More than this many at once and the oldest goes: a stack of notices is not read. */
const MAX_SHOWN = 4;

const items = signal<readonly ToastItem[]>([]);
let nextId = 1;

/** Show a message. Returns its id, for `dismissToast`. */
export function toast(text: string, options: ToastOptions = {}): number {
  const item: ToastItem = { id: nextId++, text, tone: options.tone ?? 'info', timeout: options.timeout ?? DEFAULT_TIMEOUT };
  items.value = [...items.value, item].slice(-MAX_SHOWN);
  return item.id;
}

export function dismissToast(id: number): void {
  items.value = items.value.filter((t) => t.id !== id);
}

function ToastView({ item, held }: { item: ToastItem; held: boolean }) {
  useEffect(() => {
    if (held || item.timeout <= 0) return undefined;
    const timer = setTimeout(() => dismissToast(item.id), item.timeout);
    return () => clearTimeout(timer);
  }, [held, item.id, item.timeout]);
  return (
    <div class={cx('ek-toast', `ek-toast--${item.tone}`)} role={item.tone === 'danger' ? 'alert' : undefined}>
      <Icon name={item.tone === 'danger' ? 'alert' : item.tone === 'ok' ? 'check' : 'info'} class="ek-toast__icon" />
      <span class="ek-toast__text">{item.text}</span>
      <IconButton icon="close" label="Dismiss this message" tooltip={false} onClick={() => dismissToast(item.id)} />
    </div>
  );
}

const held = signal(false);

/** Where toasts appear. Render exactly one, anywhere; it places itself under <body>. */
export function ToastHost() {
  const list = items.value;
  const hold = held.value;
  return createPortal(
    <div
      class="ek-toasts"
      role="status"
      aria-live="polite"
      aria-label="Messages"
      data-ek-keep=""
      onPointerEnter={() => { held.value = true; }}
      onPointerLeave={() => { held.value = false; }}
      onFocusCapture={() => { held.value = true; }}
      onBlurCapture={() => { held.value = false; }}
    >
      {list.map((item) => <ToastView key={item.id} item={item} held={hold} />)}
    </div>,
    document.body,
  );
}
