// What the dig found.
import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { isChallengeLevel } from '../challenge';
import type { GameStore, LevelDef, LevelResult } from '../contracts';
import { confidence, int, meters, signed } from './format';
import { headingAfter } from './focus';
import { reshown } from './reshow';
import { Icon, Stars } from './widgets';

function headline(level: LevelDef, result: LevelResult, isLab: boolean): string {
  if (isChallengeLevel(level)) return result.correct ? 'Challenge solved' : 'Missed';
  if (level.answer.kind === 'choose') return result.correct ? 'Correct' : 'Not quite';
  if (!result.correct) return 'Not this time';
  if (result.distanceM === null) return 'Right: nothing there';
  return result.precise && !isLab ? 'Spot on' : 'Found it';
}

export function nextLabel(level: LevelDef, total: number): string {
  return level.order > 0 && level.order < total ? 'Next expedition' : 'All expeditions';
}

/** How long the card waits for the stone to open in the 3D view (its sweep takes about 2.4 s). */
export const REVEAL_MS = 2200;

const reducedMotion = (): boolean => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** The result card, held back while the stone opens so the visitor sees it: a small bar with the
 *  button that shows the card at once (it has focus, so Enter does it). No wait with reduced motion
 *  or when the card is being brought back. */
export function ResultGate({ store, result, instant }: {
  store: GameStore; result: LevelResult; instant: boolean;
}): JSX.Element {
  const [waiting, setWaiting] = useState(() => !instant && !reducedMotion());
  const skip = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!waiting) return;
    skip.current?.focus({ preventScroll: true });
    const timer = setTimeout(() => setWaiting(false), REVEAL_MS);
    return () => clearTimeout(timer);
  }, [waiting]);
  if (!waiting) return <ResultCard store={store} result={result} />;
  return (
    <div class="claim idle revealing" role="status">
      <div class="claim-lead">
        <h2>The stone is opening…</h2>
        <small>Watch the 3D view: the hidden things light up.</small>
      </div>
      <button type="button" class="btn primary" ref={skip} onClick={() => setWaiting(false)}>
        Show the result now
      </button>
      <span class="reveal-bar" aria-hidden="true" />
    </div>
  );
}

export function ResultCard({ store, result }: { store: GameStore; result: LevelResult }): JSX.Element | null {
  const level = store.level.value;
  const main = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    main.current?.focus({ preventScroll: true });
  }, [result]);
  if (!level) return null;
  const isLab = store.screen.value === 'lab';
  // putting the card away: the store forgets the result, and a card that was brought back is put away too
  const dismiss = (): void => {
    reshown.value = false;
    store.actions.dismissResult();
  };
  // Try again takes the card (and the button) away, and the level is the same one, so no screen change moves
  // focus: it goes to the screen's heading, the place a fresh start begins
  const again = (e: Event): void => {
    headingAfter(e.currentTarget as Element);
    store.actions.retry();
  };
  // a friend's challenge is played for the answer: no stars, nothing saved
  const challenge = isChallengeLevel(level);
  const sigma = result.claimSigma;
  const radius = store.claim.value?.radiusM;
  return (
    <div class={`result ${result.correct ? 'is-right' : 'is-wrong'}`} role="group" aria-label="Result">
      <header class="result-head">
        {!isLab && !challenge ? <Stars count={result.stars} size={34} /> : null}
        <h2>{headline(level, result, isLab)}</h2>
      </header>
      <p class="result-message">{result.message}</p>
      {!isLab && !result.correct ? (
        <p class="result-next">
          {challenge
            ? 'Look around to see where it was. Try again starts the challenge over, with the same sky and the same hidden things.'
            : 'Look around to see where it was. Try again starts this expedition over, with the same sky and the same hidden things.'}
        </p>
      ) : null}
      <dl class="result-stats">
        {result.distanceM !== null ? (
          <div><dt>Marker to middle</dt><dd>{meters(result.distanceM)}</dd></div>
        ) : null}
        <div>
          <dt>Detector-days</dt>
          <dd>
            {int(result.detectorDays)}
            {result.parDetectorDays > 0 ? <small> / par {int(result.parDetectorDays)}</small> : null}
          </dd>
        </div>
        {sigma !== null && sigma >= 0 ? (
          <div><dt>Your evidence</dt><dd>{signed(sigma)}{'σ'}<small> {confidence(sigma).word}</small></dd></div>
        ) : null}
      </dl>
      {sigma !== null && sigma < 0 ? (
        // the score is for the exact ball that was marked; what is hidden is often a slab or a box, which a
        // ball of that size fits worse than an empty spot. "Counts say no" beside a right answer would be false.
        <p class="result-evidence" title={`The score of the exact ball you marked: ${signed(sigma)}σ`}>
          Your marker was a ball{radius !== undefined ? ` of radius ${meters(radius)}` : ''}.{' '}
          {result.correct
            ? 'The real thing is not a ball of that size: the counts judge a ball, not your find.'
            : 'The counts fit that ball worse than they fit nothing there.'}
        </p>
      ) : null}
      {!isLab && level.lesson ? (
        <div class="lesson">
          <span class="goal-tag">What this shows</span>
          <p>{level.lesson}</p>
        </div>
      ) : null}
      <div class="result-actions">
        {challenge ? (
          <>
            <button type="button" class="btn" onClick={dismiss}>
              <Icon name="eye" size={16} /> Look around
            </button>
            <button type="button" class={`btn${result.correct ? '' : ' primary'}`} ref={result.correct ? undefined : main}
              onClick={again}>
              <Icon name="reset" size={16} /> Try again
            </button>
            <button type="button" class={`btn${result.correct ? ' primary' : ''}`} ref={result.correct ? main : undefined}
              onClick={() => store.actions.openLab(level.siteId)}>
              Make your own <Icon name="next" size={16} />
            </button>
          </>
        ) : isLab ? (
          <>
            <button type="button" class="btn" onClick={again}>Clear counts, try again</button>
            <button type="button" class="btn primary" ref={main} onClick={dismiss}>
              Keep exploring
            </button>
          </>
        ) : (
          <>
            <button type="button" class="btn" onClick={dismiss}>
              <Icon name="eye" size={16} /> Look around
            </button>
            {/* after a miss the way on is to try again; after a find it is the next expedition */}
            <button type="button" class={`btn${result.correct ? '' : ' primary'}`} ref={result.correct ? undefined : main}
              onClick={again}>
              <Icon name="reset" size={16} /> Try again
            </button>
            <button type="button" class={`btn${result.correct ? ' primary' : ''}`} ref={result.correct ? main : undefined}
              onClick={() => store.actions.nextLevel()}>
              {nextLabel(level, store.levels.length)} <Icon name="next" size={16} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** After the result is put away, so the dug site can be looked at. */
export function AfterDig({ store, onShow, missed = false }: {
  store: GameStore; onShow: (() => void) | null; missed?: boolean;
}): JSX.Element | null {
  const level = store.level.value;
  if (!level) return null;
  const challenge = isChallengeLevel(level);
  return (
    <div class="claim idle after">
      <div class="claim-lead">
        <h2>The stone is open</h2>
        <small>Look around as long as you like.</small>
      </div>
      {onShow ? <button type="button" class="btn" onClick={onShow}>Result</button> : null}
      <button type="button" class={`btn${missed ? ' primary' : ''}`} onClick={(e) => {
        headingAfter(e.currentTarget);
        store.actions.retry();
      }}>Try again</button>
      {challenge ? (
        <button type="button" class={`btn${missed ? '' : ' primary'}`} onClick={() => store.actions.openLab(level.siteId)}>
          Make your own <Icon name="next" size={16} />
        </button>
      ) : (
        <button type="button" class={`btn${missed ? '' : ' primary'}`} onClick={() => store.actions.nextLevel()}>
          {nextLabel(level, store.levels.length)} <Icon name="next" size={16} />
        </button>
      )}
    </div>
  );
}
