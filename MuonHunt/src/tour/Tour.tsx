// The guided tour on screen: a caption card with progress dots and controls, a small radiograph on a
// phone, a curtain while the level opens, and a shield so the 3D scene cannot be poked mid-story.
// On a wide window the radiograph is the real panel of the level screen, shown by the app (see
// tour.css and the `spot` the tour reports).
import { effect } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect, useMemo, useRef } from 'preact/hooks';
import type { GameStore, ImageMode } from '../contracts';
import { SoundButton } from '../ui/Menus';
import { count, meters, plural } from '../ui/format';
import { hostRock } from '../ui/pixels';
import { Legend, PixelCanvas } from '../ui/Radiograph';
import { useFocusTrap } from '../ui/focus';
import { Icon } from '../ui/widgets';
import { createTour, type ExitReason, type TourController, type TourEnv } from './controller';
import { centerOf, distance3, isLast } from './logic';
import type { TourStep } from './steps';
import './tour.css';

export type TourSpot = 'none' | 'radiograph';

export interface TourProps {
  store: GameStore;
  env?: TourEnv;
  compact: boolean;
  /** a phone on its side */
  sideways: boolean;
  /** which part of the level screen to show behind the card */
  onSpot: (spot: TourSpot) => void;
  onDone: (reason: ExitReason) => void;
}

/** two bars: the shared icon set has a play triangle but no pause */
function PauseMark(): JSX.Element {
  return (
    <svg class="icon" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="currentColor">
      <path d="M6 5h4.2v14H6zM13.800 5H18v14h-4.200z" />
    </svg>
  );
}

const MODE_NAME: Record<ImageMode, string> = { sigma: 'Excess', counts: 'Counted', expected: 'Expected', thickness: 'Rock depth' };

/** The live line under a stop's words: what the real game is showing right now. */
function Chip({ store, step, opened }: { store: GameStore; step: TourStep; opened: boolean }): JSX.Element | null {
  if (step.chip === 'counts') {
    const first = store.placements.value[0];
    const image = first ? store.exposure.value?.images.find((i) => i.detectorId === first.id) : undefined;
    if (!image || image.days <= 0) return <p class="tour-chip is-quiet">Telescope A has not counted yet.</p>;
    return (
      <p class="tour-chip">
        <b>{plural(image.days, 'day')}</b> counted, <b>{count(image.total)}</b> muons
      </p>
    );
  }
  if (step.chip === 'marker') {
    const claim = store.claim.value;
    if (!claim) return <p class="tour-chip is-quiet">&nbsp;</p>;
    if (!opened) {
      return (
        <p class="tour-chip">
          Marker <b>{meters(claim.center[1])}</b> up, on the line of sight
        </p>
      );
    }
    const room = centerOf(store.level.value?.secrets[0]);
    if (!room) return null;
    return (
      <p class="tour-chip is-good">
        Marker to the middle of the room: <b>{meters(distance3(claim.center, room))}</b>
      </p>
    );
  }
  return null;
}

/** The radiograph for a phone: the real picture drawn by the real canvas, in a small card. */
function MiniRadiograph({ store, sideways }: { store: GameStore; sideways: boolean }): JSX.Element | null {
  const site = store.site.value;
  const placement = store.placements.value[0];
  if (!site || !placement) return null;
  const exposure = store.exposure.value;
  const image = exposure?.images.find((i) => i.detectorId === placement.id) ?? null;
  const rock = hostRock(site);
  const mode = store.view.value.imageMode;
  const empty = !image || image.days <= 0;
  return (
    <aside class="tour-radio panel" data-inset={sideways ? 'left' : 'top'} aria-label="Radiograph of the telescope">
      <div class={`tour-radio-frame${empty ? ' is-empty' : ''}`}>
        <PixelCanvas image={empty ? null : image} mode={mode} density={rock.density} version={exposure} detail={false} />
        {empty ? <span class="tour-radio-wait">{store.running.value ? 'Counting' : 'Nothing counted yet'}</span> : null}
      </div>
      <div class="tour-radio-text">
        <p class="eyebrow">Radiograph</p>
        <h3>{MODE_NAME[mode]}</h3>
        <p class="tour-radio-meta">
          {image && image.days > 0 ? `${plural(image.days, 'day')}, ${count(image.total)} muons` : 'Each square is a direction'}
        </p>
        <Legend image={image} mode={mode} density={rock.density} rock={rock.name} />
      </div>
    </aside>
  );
}

function useController(props: TourProps): TourController {
  const compactRef = useRef(props.compact);
  compactRef.current = props.compact;
  const exit = useRef(props.onDone);
  exit.current = props.onDone;
  const ctl = useMemo(() => {
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    return createTour({
      store: props.store,
      env: props.env,
      manual: reduced,
      compact: () => compactRef.current,
      onExit: (reason) => exit.current(reason),
    });
  }, []);
  useEffect(() => {
    void ctl.start();
    return () => ctl.dispose();
  }, [ctl]);
  return ctl;
}

export function Tour(props: TourProps): JSX.Element {
  const { store, compact, sideways, onSpot } = props;
  const ctl = useController(props);
  const card = useRef<HTMLElement>(null);
  const bar = useRef<HTMLElement>(null);

  const phase = ctl.phase.value;
  // Tab and Shift+Tab stay on the card (the scene behind is not a stop); App returns focus on leaving
  useFocusTrap(card, { active: phase === 'running', restore: false, initial: 'root' });
  const i = ctl.index.value;
  const steps = ctl.steps;
  const step = steps[i]!;
  const last = isLast(i, steps.length);
  const running = phase === 'running';
  const paused = ctl.paused.value;
  const opened = ctl.opened.value;

  // the part of the level screen to show behind the card
  const spot: TourSpot = running ? step.spot : 'none';
  useEffect(() => onSpot(spot), [spot]);
  useEffect(() => () => onSpot('none'), []);

  // the hold's progress, drawn without drawing the card again each frame
  useEffect(() => effect(() => {
    if (bar.current) bar.current.style.transform = `scaleX(${ctl.progress.value})`;
  }), [ctl]);

  // keyboard: arrows step, space pauses, Escape leaves. Captured first, so the app's own Escape
  // (which would cancel the marker) never sees it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key;
      let handled = true;
      if (key === 'Escape') ctl.skip();
      // past the last stop the arrows do nothing: only the button or Escape leaves, never a held key
      else if (key === 'ArrowRight' || key === 'ArrowDown' || key === 'PageDown') {
        if (!isLast(ctl.index.peek(), steps.length)) ctl.next();
      }
      else if (key === 'ArrowLeft' || key === 'ArrowUp' || key === 'PageUp') ctl.back();
      else if (key === ' ' || key === 'Spacebar') ctl.togglePause();
      else if (key === 'Home') ctl.goTo(0);
      else if (key === 'End') ctl.goTo(steps.length - 1);
      else handled = false;
      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    // a space on a focused button clicks it when the key comes up: stop that too
    const onUp = (e: KeyboardEvent): void => {
      if (e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onUp, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onUp, true);
    };
  }, [ctl]);

  // focus the card when it appears, and the way out when the tour is over
  useEffect(() => {
    if (!running) return;
    const target = last ? card.current?.querySelector<HTMLElement>('.btn.primary') : card.current;
    target?.focus({ preventScroll: true });
  }, [running, last]);

  const shown = step;
  return (
    <div class={`tour${compact ? ' is-compact' : ''}${sideways ? ' is-sideways' : ''}`} data-phase={phase}>
      <div class="tour-shield" aria-hidden="true" />
      <div class={`tour-curtain${ctl.curtain.value ? ' is-on' : ''}`} aria-hidden="true" />
      {/* the level opens behind a dark curtain for a moment: say so, rather than show a bare gradient */}
      {phase === 'starting' ? (
        <div class="tour-preparing panel">
          <span class="spinner" aria-hidden="true" />
          <span role="status">Preparing the tour…</span>
          <button type="button" class="tour-skip" onClick={() => ctl.skip()}>
            <Icon name="close" size={14} /> Skip
          </button>
        </div>
      ) : null}
      {compact && running && step.spot === 'radiograph' ? <MiniRadiograph store={store} sideways={sideways} /> : null}
      {running ? (
        <section class={`tour-card panel${last ? ' is-last' : ''}`} role="dialog" aria-modal="true"
          aria-labelledby="tour-title" aria-describedby="tour-text" tabIndex={-1} ref={card}
          data-inset={compact ? (sideways ? 'right' : 'bottom') : undefined}>
          <header class="tour-head">
            <p class="eyebrow">Guided tour · {i + 1} of {steps.length}</p>
            <span class="grow" />
            <SoundButton store={store} />
            <button type="button" class="tour-skip" onClick={() => ctl.skip()}>
              <Icon name="close" size={14} /> {last ? 'Close' : 'Skip'}
            </button>
          </header>
          {/* the live region stays put while its words are replaced, so a screen reader hears each stop */}
          <div class="tour-live" aria-live="polite" aria-atomic="true">
            <div class="tour-words" key={shown.id}>
              <h2 id="tour-title">{shown.title}</h2>
              <p id="tour-text" class="tour-text">{shown.text}</p>
            </div>
          </div>
          <Chip store={store} step={shown} opened={opened} />
          {last ? null : <div class="tour-bar" aria-hidden="true"><i ref={bar} /></div>}
          {compact ? (
            <div class="tour-dots is-static" role="img" aria-label={`Stop ${i + 1} of ${steps.length}`}>
              {steps.map((s, k) => <i key={s.id} class={k === i ? 'on' : k < i ? 'done' : ''} />)}
            </div>
          ) : (
            <ol class="tour-dots" aria-label="Stops of the tour">
              {steps.map((s, k) => (
                <li key={s.id}>
                  <button type="button" class={k === i ? 'on' : k < i ? 'done' : ''} title={s.title}
                    aria-label={`Go to stop ${k + 1}: ${s.title}`} aria-current={k === i ? 'step' : undefined}
                    onClick={() => ctl.goTo(k)} />
                </li>
              ))}
            </ol>
          )}
          <div class="tour-actions">
            <button type="button" class="btn" disabled={i === 0} onClick={() => ctl.back()}>
              <Icon name="back" size={16} /> Back
            </button>
            {last ? (
              <button type="button" class="btn" onClick={() => ctl.restart()}>
                <Icon name="reset" size={16} /> Watch again
              </button>
            ) : ctl.manual ? null : (
              <button type="button" class="btn" onClick={() => ctl.togglePause()}>
                {paused ? <Icon name="play" size={14} /> : <PauseMark />} {paused ? 'Play' : 'Pause'}
              </button>
            )}
            <button type="button" class="btn primary" onClick={() => ctl.next()}>
              {last ? 'Play level 1' : 'Next'} <Icon name="next" size={16} />
            </button>
          </div>
          {compact ? null : (
            <p class="tour-keys">
              {ctl.manual ? 'Arrow keys step through' : 'Arrow keys step, space pauses'}, Esc leaves
            </p>
          )}
        </section>
      ) : null}
    </div>
  );
}
