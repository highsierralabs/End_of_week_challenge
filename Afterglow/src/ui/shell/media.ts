// Which of the two layouts the screen gets (architecture section 7): panes at 900 px and wider,
// tabs with a bottom bar below. One signal for the whole page, made on first use.
//
// Before changing it: the CSS in Shell.css and SongView.css uses the same 900 px breakpoint;
// change both together.

import { type ReadonlySignal, type Signal, signal } from '@preact/signals';

export const WIDE_QUERY = '(min-width: 900px)';

let wide: Signal<boolean> | null = null;

export function wideScreen(): ReadonlySignal<boolean> {
  if (!wide) {
    const mq = window.matchMedia(WIDE_QUERY);
    const s = signal(mq.matches);
    mq.addEventListener('change', (e) => {
      s.value = e.matches;
    });
    wide = s;
  }
  return wide;
}
