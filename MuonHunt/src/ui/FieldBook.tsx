// The field book: what this expedition is about, its goal, and its hints. The goal and the hint
// link stay put; the briefing is a card that scrolls and, on a short window, folds to a few lines
// with a plain "read the whole briefing" button.
import type { JSX } from 'preact';
import { useEffect, useId, useRef, useState } from 'preact/hooks';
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

/** The briefing's paragraphs. */
export function Briefing({ store, id }: { store: GameStore; id?: string }): JSX.Element | null {
  const level = store.level.value;
  if (!level) return null;
  return (
    <div class="briefing" id={id}>
      {level.briefing.map((p, i) => <p key={i}>{p}</p>)}
    </div>
  );
}

/** The briefing in a card of its own on the desktop. Its state belongs to one level (keyed by it). */
export function BriefingCard({ store }: { store: GameStore }): JSX.Element | null {
  const [open, setOpen] = useState(false);
  const id = useId();
  const scroll = useRef<HTMLDivElement>(null);
  if (!store.level.value) return null;
  return (
    <div class={`briefing-card${open ? ' is-open' : ''}`}>
      <div class="panel-scroll briefing-scroll" ref={scroll} tabIndex={0} aria-label="Briefing">
        <Briefing store={store} id={id} />
      </div>
      <button type="button" class="briefing-more" aria-expanded={open} aria-controls={id}
        onClick={() => {
          setOpen(!open);
          if (open && scroll.current) scroll.current.scrollTop = 0;
        }}>
        {open ? 'Show less' : 'Read the whole briefing'} <Icon name={open ? 'up' : 'down'} size={14} />
      </button>
    </div>
  );
}

/** The hint link, and the hints shown so far. */
export function Hints({ store }: { store: GameStore }): JSX.Element | null {
  const level = store.level.value;
  const shown = store.hintsShown.value;
  const list = useRef<HTMLOListElement>(null);
  // a new hint should be in view
  useEffect(() => {
    if (shown > 0 && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [shown]);
  if (!level || !level.hints.length) return null;
  return (
    <div class="hints">
      {shown > 0 ? (
        <ol aria-live="polite" ref={list} tabIndex={0} aria-label="Hints">
          {level.hints.slice(0, shown).map((h, i) => <li key={i}>{h}</li>)}
        </ol>
      ) : null}
      {shown < level.hints.length ? (
        <button type="button" class="link" onClick={() => store.actions.revealHint()}>
          <Icon name="lamp" size={15} /> {shown ? 'Another hint' : 'Stuck? Show a hint'} ({level.hints.length - shown} left)
        </button>
      ) : null}
    </div>
  );
}
