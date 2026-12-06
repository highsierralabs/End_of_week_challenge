// The field book: what this expedition is about, its goal, and its hints.
import type { JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { GameStore } from '../contracts';
import { Icon } from './widgets';

export function Goal({ store }: { store: GameStore }): JSX.Element | null {
  const level = store.level.value;
  if (!level) return null;
  return (
    <div class="goal">
      <span class="goal-tag">Goal</span>
      <p>{level.goal}</p>
    </div>
  );
}

export function Briefing({ store }: { store: GameStore }): JSX.Element | null {
  const level = store.level.value;
  const hints = store.hintsShown.value;
  const book = useRef<HTMLDivElement>(null);
  // a new hint, and the button for the next, should be in view
  useEffect(() => {
    const scroller = book.current?.closest('.panel-scroll, .sheet-body');
    if (hints > 0) scroller?.scrollTo?.({ top: scroller.scrollHeight, behavior: 'smooth' });
  }, [hints]);
  if (!level) return null;
  return (
    <div class="book" ref={book}>
      <div class="briefing">
        {level.briefing.map((p, i) => <p key={i}>{p}</p>)}
      </div>
      {level.hints.length ? (
        <div class="hints">
          {hints > 0 ? (
            <ol aria-live="polite">
              {level.hints.slice(0, hints).map((h, i) => <li key={i}>{h}</li>)}
            </ol>
          ) : null}
          {hints < level.hints.length ? (
            <button type="button" class="link" onClick={() => store.actions.revealHint()}>
              <Icon name="lamp" size={15} /> {hints ? 'Another hint' : 'Stuck? Show a hint'} ({level.hints.length - hints} left)
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
