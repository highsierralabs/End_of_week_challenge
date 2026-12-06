// Counting: how long, how far along, what it has cost.
import type { JSX } from 'preact';
import { useId, useRef, useState } from 'preact/hooks';
import { isChallengeLevel } from '../challenge';
import type { GameStore } from '../contracts';
import { MAX_RUN_DAYS } from '../game/limits';
import { count, int, signed } from './format';
import { Icon, Switch } from './widgets';

const SPANS: [number, string][] = [[1, '1 day'], [7, '1 week'], [30, '1 month']];

const RUN_NOTE = 'Run counts on, about 10 days a second, until you press Stop (or a year passes).';
const dd = (n: number): string => `detector-day${n === 1 ? '' : 's'}`;

export function CountDock({ store, onCount, compact = false }: {
  store: GameStore; onCount?: () => void; compact?: boolean;
}): JSX.Element | null {
  const [asked, setAsked] = useState<{ days: number; from: number } | null>(null);
  const [help, setHelp] = useState(false);
  const noteId = useId();
  // "Clear the counts" disappears with the counts: focus goes to the first count button, where the visitor
  // would go next, rather than to the page
  const firstCount = useRef<HTMLButtonElement>(null);
  const level = store.level.value;
  if (!level) return null;
  const isLab = store.screen.value === 'lab';
  const exposure = store.exposure.value;
  const running = store.running.value;
  const locked = !isLab && store.revealed.value !== null;
  const ready = store.placements.value.length > 0 && !locked;
  const spent = exposure?.detectorDays ?? 0;
  const par = level.parDetectorDays;
  const over = par > 0 && spent > par;
  // a friend's challenge has no par, but it still tells what the answer cost
  const challenge = isChallengeLevel(level);
  const weather = isLab ? store.lab.value.weather : level.weather;
  const barometer = store.view.value.barometer;
  const telescopes = store.placements.value.length;

  const run = (days: number): void => {
    setHelp(false);
    setAsked({ days, from: exposure?.day ?? 0 });
    store.actions.expose(days);
    onCount?.();
  };

  // how far along the run that was asked for: the buttons say it is happening
  const forever = asked !== null && asked.days >= MAX_RUN_DAYS;
  const done = asked ? Math.max(0, Math.min(asked.days, (exposure?.day ?? 0) - asked.from)) : 0;
  const progress = running && asked && !forever ? (done / asked.days) * 100 : 0;

  return (
    <div class={`dock${compact ? ' is-compact' : ''}`}>
      {!compact ? (
        <div class="dock-head">
          <h2>Count muons</h2>
          <span class={`dock-stats${running ? ' is-running' : ''}`}>
            {running ? <i class="pulse" aria-hidden="true" /> : null}
            {exposure && exposure.day > 0
              ? `Day ${int(exposure.day)} · ${count(exposure.muons)} muons`
              : ready ? 'ready' : locked ? 'closed' : 'place a telescope first'}
          </span>
          {par > 0 ? (
            <button type="button" class="help-dot" aria-expanded={help} aria-label="What is a detector-day?"
              onClick={() => setHelp(!help)}>?</button>
          ) : null}
        </div>
      ) : null}
      {help && !compact ? (
        <p class="dock-help">
          A detector-day is one telescope counting for one day: {telescopes > 1 ? `${telescopes} telescopes for 1 day cost ${telescopes}` : '2 telescopes for 3 days cost 6'}.
          Par is what a good solution needs. Find it precisely, within par, for the third star.
        </p>
      ) : null}
      <div class="count-buttons">
        {SPANS.map(([n, label]) => (
          <button key={n} type="button" class={`btn count${running && asked?.days === n ? ' is-active' : ''}`}
            ref={n === SPANS[0]![0] ? firstCount : undefined}
            aria-disabled={!ready || running} onClick={() => { if (ready && !running) run(n); }}>
            {label}
          </button>
        ))}
        {/* one button for Run and Stop, so focus stays on it when it changes */}
        <button type="button" class={`btn count${running ? ' is-stop' : ''}`} aria-disabled={!ready && !running}
          title={RUN_NOTE} aria-describedby={ready && !running ? noteId : undefined}
          onClick={() => { if (running) store.actions.stop(); else if (ready) run(MAX_RUN_DAYS); }}>
          {running ? <Icon name="stop" size={14} /> : <Icon name="play" size={12} />}
          {running ? ' Stop' : ' Run'}
        </button>
      </div>
      {running ? (
        <div class="run-status">
          <span>
            {forever
              ? `Runs on until you press Stop, or for up to ${MAX_RUN_DAYS} more days`
              : asked ? `Counting ${asked.days} more ${asked.days === 1 ? 'day' : 'days'}` : 'Counting'}
          </span>
          {!forever ? <span class="run-bar" aria-hidden="true"><i style={{ width: `${progress}%` }} /></span> : null}
        </div>
      ) : ready ? (
        // beside the button on a window with room; for a screen reader on a phone, where the
        // running status says the same once it starts
        <p class={compact ? 'sr-only' : 'run-note'} id={noteId}>{RUN_NOTE}</p>
      ) : null}
      {par > 0 ? (
        <div class={`budget${over ? ' is-over' : ''}`}
          title="A detector-day is one telescope counting for one day. Stay within par for the third star.">
          <span>
            {compact && exposure && exposure.day > 0 ? `Day ${int(exposure.day)} · ` : ''}
            <b>{int(spent)}</b> {dd(spent)} used
          </span>
          <span class="budget-par">par <b>{int(par)}</b> {dd(par)}</span>
          <span class="budget-bar" aria-hidden="true">
            <i style={{ width: `${Math.min(100, (spent / par) * 100)}%` }} />
          </span>
        </div>
      ) : null}
      {challenge ? (
        <div class="budget">
          <span>
            {compact && exposure && exposure.day > 0 ? `Day ${int(exposure.day)} · ` : ''}
            <b>{int(spent)}</b> {dd(spent)} used
          </span>
        </div>
      ) : null}
      {compact && par <= 0 && !challenge && exposure && exposure.day > 0 ? (
        <p class="dock-line">Day {int(exposure.day)} · {count(exposure.muons)} muons</p>
      ) : null}
      {level.barometer.toggle && (!isLab || weather) ? (
        <Switch label="Correct for air pressure" checked={barometer} disabled={locked}
          onChange={(on) => store.actions.setView({ barometer: on })}
          hint={weather && exposure && exposure.day > 0
            ? `Heavier air stops more muons. Last day: ${signed(exposure.pressureAnomalyHpa)} hPa from average.`
            : 'Heavier air stops more muons. This allows for it.'} />
      ) : null}
      {!compact && exposure && exposure.day > 0 && !locked ? (
        <button type="button" class="link clear" onClick={() => {
          store.actions.resetCounts();
          firstCount.current?.focus?.({ preventScroll: true });
        }}>
          <Icon name="reset" size={13} /> Clear the counts
        </button>
      ) : null}
    </div>
  );
}
