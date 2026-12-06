// A result card the visitor put away can be brought back ("Result" in the bar after a dig). The store
// has forgotten the result then (`dismissResult`), so the card shown again is the interface's own
// business, and three places need to know it is up: the card itself ("Look around" puts it away),
// the screen that shows it, and the Escape key. One flag, here, so they cannot disagree.
import { signal } from '@preact/signals';

export const reshown = signal(false);
