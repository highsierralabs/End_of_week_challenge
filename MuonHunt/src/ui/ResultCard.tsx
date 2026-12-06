// What the dig found.
import type { JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { GameStore, LevelDef, LevelResult } from '../contracts';
import { confidence, int, meters, signed } from './format';
import { Icon, Stars } from './widgets';

function headline(level: LevelDef, result: LevelResult, isLab: boolean): string {
  if (level.answer.kind === 'choose') return result.correct ? 'Correct' : 'Not quite';
  if (!result.correct) return 'Not this time';
  if (result.distanceM === null) return 'Right: nothing there';
  return result.precise && !isLab ? 'Spot on' : 'Found it';
}

export function nextLabel(level: LevelDef, total: number): string {
  return level.order > 0 && level.order < total ? 'Next expedition' : 'All expeditions';
}

export function ResultCard({ store, result }: { store: GameStore; result: LevelResult }): JSX.Element | null {
  const level = store.level.value;
  const main = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    main.current?.focus({ preventScroll: true });
  }, [result]);
  if (!level) return null;
  const isLab = store.screen.value === 'lab';
  const sigma = result.claimSigma;
  return (
    <div class={`result ${result.correct ? 'is-right' : 'is-wrong'}`} role="dialog" aria-label="Result" aria-live="polite">
      <header class="result-head">
        {!isLab ? <Stars count={result.stars} size={34} /> : null}
        <h2>{headline(level, result, isLab)}</h2>
      </header>
      <p class="result-message">{result.message}</p>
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
        {sigma !== null ? (
          <div><dt>Your evidence</dt><dd>{signed(sigma)}{'σ'}<small> {confidence(sigma).word}</small></dd></div>
        ) : null}
      </dl>
      {!isLab && level.lesson ? (
        <div class="lesson">
          <span class="goal-tag">What this shows</span>
          <p>{level.lesson}</p>
        </div>
      ) : null}
      <div class="result-actions">
        {isLab ? (
          <>
            <button type="button" class="btn" onClick={() => store.actions.retry()}>Clear counts, try again</button>
            <button type="button" class="btn primary" ref={main} onClick={() => store.actions.dismissResult()}>
              Keep exploring
            </button>
          </>
        ) : (
          <>
            <button type="button" class="btn" onClick={() => store.actions.dismissResult()}>
              <Icon name="eye" size={16} /> Look around
            </button>
            <button type="button" class="btn" onClick={() => store.actions.retry()}>
              <Icon name="reset" size={16} /> Try again
            </button>
            <button type="button" class="btn primary" ref={main} onClick={() => store.actions.nextLevel()}>
              {nextLabel(level, store.levels.length)} <Icon name="next" size={16} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** After the result is put away, so the dug site can be looked at. */
export function AfterDig({ store, onShow }: { store: GameStore; onShow: (() => void) | null }): JSX.Element | null {
  const level = store.level.value;
  if (!level) return null;
  return (
    <div class="claim idle after">
      <div class="claim-lead">
        <h2>The stone is open</h2>
        <small>Look around as long as you like.</small>
      </div>
      {onShow ? <button type="button" class="btn" onClick={onShow}>Result</button> : null}
      <button type="button" class="btn" onClick={() => store.actions.retry()}>Try again</button>
      <button type="button" class="btn primary" onClick={() => store.actions.nextLevel()}>
        {nextLabel(level, store.levels.length)} <Icon name="next" size={16} />
      </button>
    </div>
  );
}
