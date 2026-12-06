// What a screen reader hears, kept calm: milestones only. Counting changes the numbers on screen
// many times a second; announcing each would drown out everything else, so the live region here
// speaks when a telescope is placed, when counting ends, when a signal first stands out, and when a
// result arrives.
import { effect } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { SIGNAL_SIGMA, type GameStore } from '../contracts';
import { count, directionWords, int, signed } from './format';
import { padLabel } from './names';

/** What was announced already in this attempt, so each milestone is said once. */
interface Memory {
  screen: string | null;
  levelId: string | null;
  placed: number;
  running: boolean;
  signalSaid: boolean;
  resultSaid: unknown;
}

/** An invisible mark that is not read aloud. A live region speaks when its content CHANGES, so a sentence that
 *  is the same as the last one (Telescope A placed on the same pad, taken away and put there again) would be
 *  silent: it is said again with this mark added or removed, which changes the text and nothing the ear hears. */
const ZERO_WIDTH = '\u200B';

export function Announcer({ store }: { store: GameStore }): JSX.Element {
  // `n` counts what was said: each sentence is a new node in the region (keyed by it), and one that repeats the last
  // is told apart by the mark above, whichever way a screen reader decides what changed
  const [said, setSaid] = useState({ text: '', n: 0 });
  const setText = (next: string): void => {
    setSaid((last) => {
      if (next === '') return last.text === '' ? last : { text: '', n: last.n + 1 };
      const same = last.text.replace(ZERO_WIDTH, '') === next;
      return { text: same && !last.text.endsWith(ZERO_WIDTH) ? next + ZERO_WIDTH : next, n: last.n + 1 };
    });
  };

  useEffect(() => {
    const memory: Memory = { screen: null, levelId: null, placed: 0, running: false, signalSaid: false, resultSaid: null };
    return effect(() => {
      const screen = store.screen.value;
      const level = store.level.value;
      const site = store.site.value;
      const placements = store.placements.value;
      const running = store.running.value;
      const exposure = store.exposure.value;
      const result = store.result.value;

      // what was said belongs to the screen it was said on: a new screen or level starts quiet (else "Counting
      // finished at day 7" is still in the page on the title, and on the tour)
      if (screen !== memory.screen) {
        memory.screen = screen;
        setText('');
      }
      if ((level?.id ?? null) !== memory.levelId) {
        setText('');
        memory.levelId = level?.id ?? null;
        memory.placed = 0;
        memory.running = false;
        memory.signalSaid = false;
        memory.resultSaid = null;
      }
      if (!level || !site) return;
      let say: string | null = null;

      if (placements.length > memory.placed) {
        const added = placements[placements.length - 1]!;
        say = `Telescope ${added.id} placed on ${padLabel(site, added)}.`;
      }
      memory.placed = placements.length;

      if (!exposure || exposure.muons === 0) memory.signalSaid = false;

      if (memory.running && !running && exposure && exposure.day > 0) {
        say = `Counting finished at day ${int(exposure.day)}, ${count(exposure.muons)} muons.`;
      }
      memory.running = running;

      const peaks = exposure?.peaks ?? [];
      const strongest = peaks.reduce<(typeof peaks)[number] | null>((a, b) => (!a || b.sigma > a.sigma ? b : a), null);
      if (strongest && strongest.sigma >= SIGNAL_SIGMA && !memory.signalSaid) {
        memory.signalSaid = true;
        const kind = strongest.sign > 0 ? 'emptier' : 'denser';
        say = `${say ? `${say} ` : ''}A signal stands out: ${signed(strongest.sign * strongest.sigma)} sigma, ${kind}, ${directionWords(strongest.direction)}.`;
      }

      if (result && memory.resultSaid !== result) {
        memory.resultSaid = result;
        say = `Result: ${result.correct ? 'right' : 'not this time'}. ${result.message}`;
      } else if (!result) {
        // the card is gone (Try again, or put away): its sentence must not stay in the page
        if (memory.resultSaid !== null) setText('');
        memory.resultSaid = null;
      }

      if (say) setText(say);
    });
  }, [store]);

  return (
    <div class="sr-only" role="status" aria-live="polite" aria-atomic="true">
      <span key={said.n}>{said.text}</span>
    </div>
  );
}
