// The missions panel's content (plan T30): the list with completion marks, a mission's brief with
// its levers and hints, the goals' progress while it plays, and the result card.
//
// The one thing to know before changing anything: this file only shows the controller's signals
// and calls its methods; the rules (what wins, what is refused) live in the engine and the
// controller, where the tests reach them. Every control here is a kit control with an
// accessible name, and every colour and space comes from the theme's tokens (missions.css).
import { useState } from 'preact/hooks';
import { type AppServices } from '../contracts/ui';
import { Button, Icon, Progress, Select, Slider } from '../ui/kit';
import { controllerFor, type MissionController } from './controller';
import { DAILY_ID, dateText, shareLine } from './daily';
import { type GoalView, type RunStatus } from './engine';
import { GROUP_TITLES } from './list';
import { MISSION_GROUPS, type Lever, type Levers, type MissionDef } from './types';
import './missions.css';

/** Rev 4: today's challenge at the head of the list, with its best score so far. */
function DailyCard({ c }: { readonly c: MissionController }) {
  const d = c.daily.value;
  if (!d) return null;
  const best = c.dailyBests.value[d.key];
  const score = d.mission.score;
  return (
    <section class="ms-group" aria-label="Today's challenge">
      <h3 class="ms-group__title">Today's challenge, {dateText(d.key)}</h3>
      <button type="button" class="ms-item ms-item--daily" onClick={() => c.choose(DAILY_ID)}>
        <span class="ms-item__title">{d.mission.title}</span>
        <span class={best !== undefined ? 'ms-mark ms-mark--done' : 'ms-mark ms-mark--open'}>
          {best !== undefined && score ? `Best today: ${score.text(best)}` : 'Not played yet'}
        </span>
      </button>
      <p class="ms-note">A new challenge every day, the same for everyone on that date. Your best score stays in this browser.</p>
    </section>
  );
}

/** Rev 4: the daily challenge's score on the result card, its best, and a line to share. */
function DailyResult({ c, m, s }: { readonly c: MissionController; readonly m: MissionDef; readonly s: RunStatus }) {
  const [copied, setCopied] = useState<string | null>(null);
  const d = c.daily.value;
  if (!d || !m.score || s.state !== 'won' || s.score === null) return null;
  const line = shareLine(d, s.score);
  const best = c.dailyBests.value[d.key];
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(line);
      setCopied('Copied.');
    } catch {
      // No clipboard here (an insecure page, a refused permission): the line stays on show to copy by hand.
      setCopied('The line could not be copied here; select it to copy it by hand.');
    }
  };
  return (
    <div class="ms-daily">
      <p class="ms-text"><strong>{m.score.label}: {m.score.text(s.score)}.</strong>{best !== undefined ? ` Best today: ${m.score.text(best)}.` : ''}</p>
      <p class="ms-share" aria-label="A line to share">{line}</p>
      <div class="ms-row">
        <Button icon="copy" onClick={() => { void copy(); }}>Copy the line</Button>
        {copied && <span class="ms-note" role="status">{copied}</span>}
      </div>
    </div>
  );
}

function Mark({ c, id }: { readonly c: MissionController; readonly id: string }) {
  const mark = c.progress.value.done[id];
  if (!mark) return <span class="ms-mark ms-mark--open">Not done yet</span>;
  return (
    <span class="ms-mark ms-mark--done">
      <Icon name="check" />
      {mark.bonus ? 'Done, with the bonus' : 'Done'}
    </span>
  );
}

function DailyMark({ c }: { readonly c: MissionController }) {
  const d = c.daily.value;
  if (!d) return null;
  const best = c.dailyBests.value[d.key];
  return <span class="ms-mark ms-mark--open">{`Daily challenge, ${dateText(d.key)}`}{best !== undefined && d.mission.score ? `. Best: ${d.mission.score.text(best)}` : ''}</span>;
}

function MissionList({ c }: { readonly c: MissionController }) {
  const done = c.missions.filter((m) => c.progress.value.done[m.id]).length;
  if (c.missions.length === 0) return <p class="ms-text">No missions can run in this build yet.</p>;
  return (
    <div class="ms">
      <p class="ms-text">Goals to reach with the real physics of the sandbox. Each one teaches a piece of it by making you use it. {done} of {c.missions.length} done.</p>
      <DailyCard c={c} />
      {MISSION_GROUPS.map((group) => {
        const items = c.missions.filter((m) => m.group === group);
        if (items.length === 0) return null;
        return (
          <section key={group} class="ms-group" aria-label={GROUP_TITLES[group]}>
            <h3 class="ms-group__title">{GROUP_TITLES[group]}</h3>
            <ul class="ms-list">
              {items.map((m) => (
                <li key={m.id}>
                  <button type="button" class="ms-item" onClick={() => c.choose(m.id)}>
                    <span class="ms-item__title">{m.title}</span>
                    <Mark c={c} id={m.id} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function LeverControl({ app, lever, levers, c }: { readonly app: AppServices; readonly lever: Lever; readonly levers: Levers; readonly c: MissionController }) {
  if (lever.kind === 'choice') {
    const value = typeof levers[lever.id] === 'string' ? (levers[lever.id] as string) : lever.initial;
    return (
      <div class="ms-lever">
        <Select value={value} onChange={(v) => c.setLever(lever.id, v)} options={lever.options} label={lever.label} />
      </div>
    );
  }
  const value = typeof levers[lever.id] === 'number' ? (levers[lever.id] as number) : lever.initial;
  return (
    <div class="ms-lever">
      <Slider value={value} onChange={(v) => c.setLever(lever.id, v)} min={lever.min} max={lever.max} scale={lever.scale} digits={lever.digits} label={lever.label} valueText={(v) => lever.text(v, app.format)} />
    </div>
  );
}

function Hints({ c, m }: { readonly c: MissionController; readonly m: MissionDef }) {
  const shown = c.hints.value;
  return (
    <div class="ms-hints">
      {m.hints.slice(0, shown).map((h, i) => <p key={i} class="ms-hint"><span class="ms-hint__n">Hint {i + 1}.</span> {h}</p>)}
      {shown < m.hints.length && <Button icon="help" onClick={() => c.hint()}>{shown === 0 ? 'Show a hint' : 'Another hint'}</Button>}
    </div>
  );
}

function GoalText({ goals, title }: { readonly goals: readonly { readonly text: string }[]; readonly title: string }) {
  if (goals.length === 0) return null;
  return (
    <div>
      <h3 class="ms-sub">{title}</h3>
      <ul class="ms-goals">{goals.map((g) => <li key={g.text}>{g.text}</li>)}</ul>
    </div>
  );
}

function Brief({ app, c, m }: { readonly app: AppServices; readonly c: MissionController; readonly m: MissionDef }) {
  return (
    <div class="ms">
      <div class="ms-row">
        <Button variant="quiet" icon="chevron" class="ms-back" onClick={() => c.leave()}>All missions</Button>
        {m.id === DAILY_ID ? <DailyMark c={c} /> : <Mark c={c} id={m.id} />}
      </div>
      <h3 class="ms-title">{m.title}</h3>
      <p class="ms-text">{m.briefFor ? m.briefFor(c.levers.value, app.format) : m.brief}</p>
      <GoalText goals={m.goals} title="Goals" />
      <GoalText goals={m.bonus} title="Bonus" />
      {m.levers.length > 0 && (
        <div class="ms-levers">
          <h3 class="ms-sub">Set-up</h3>
          {m.levers.map((lever) => <LeverControl key={lever.id} app={app} lever={lever} levers={c.levers.value} c={c} />)}
        </div>
      )}
      {m.allow.includes('ship') && <p class="ms-note">Fly with the ship panel's engine and burns. Editing the scene by hand is not part of a mission.</p>}
      {c.notice.value && <p class="ms-notice" role="status">{c.notice.value}</p>}
      <div class="ms-row">
        <Button variant="primary" icon="play" onClick={() => c.launch()}>Start</Button>
      </div>
      <Hints c={c} m={m} />
    </div>
  );
}

function GoalBars({ goals, title }: { readonly goals: readonly GoalView[]; readonly title: string }) {
  if (goals.length === 0) return null;
  return (
    <div>
      <h3 class="ms-sub">{title}</h3>
      <ul class="ms-bars">
        {goals.map((g) => (
          <li key={g.id} class={g.met ? 'ms-bar ms-bar--met' : 'ms-bar'}>
            <div class="ms-bar__head">
              {g.met && <Icon name="check" />}
              <span>{g.text}</span>
            </div>
            <Progress value={g.progress} label={g.text} />
            {g.detail && <p class="ms-bar__detail">{g.detail}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function timeLine(app: AppServices, s: RunStatus): string {
  return `${app.format(s.elapsed, 'time', 2)} of ${app.format(s.limit, 'time', 2)} allowed`;
}

function Play({ app, c, m }: { readonly app: AppServices; readonly c: MissionController; readonly m: MissionDef }) {
  const s = c.status.value;
  return (
    <div class="ms">
      <div class="ms-row">
        {/* Rev 3 (visitor QA): a way back to the list while playing; it ends the attempt, as "Change the set-up" does. */}
        <Button variant="quiet" icon="chevron" class="ms-back" onClick={() => c.leave()}>All missions</Button>
      </div>
      <h3 class="ms-title">{m.title}</h3>
      {s && <GoalBars goals={s.goals} title="Goals" />}
      {s && <GoalBars goals={s.bonus} title="Bonus" />}
      {s && (
        <div>
          <Progress value={Math.min(1, s.elapsed / s.limit)} label="Simulation time used" />
          <p class="ms-bar__detail">Time: {timeLine(app, s)}</p>
        </div>
      )}
      {c.notice.value && <p class="ms-notice" role="status">{c.notice.value}</p>}
      <div class="ms-row">
        <Button icon="reset" onClick={() => c.launch()}>Start again</Button>
        <Button onClick={() => c.setUp()}>Change the set-up</Button>
      </div>
      <Hints c={c} m={m} />
    </div>
  );
}

function Result({ app, c, m }: { readonly app: AppServices; readonly c: MissionController; readonly m: MissionDef }) {
  const s = c.status.value;
  const won = s?.state === 'won';
  const next = c.next();
  const bonusAll = !!s && s.bonus.length > 0 && s.bonus.every((b) => b.met);
  return (
    <div class="ms">
      <div class={won ? 'ms-card ms-card--won' : 'ms-card ms-card--lost'} role="status">
        <h3 class="ms-card__title">{won ? (bonusAll ? 'Mission complete, with the bonus' : 'Mission complete') : 'Not this time'}</h3>
        {!won && s?.reason && <p class="ms-text">{s.reason}</p>}
      </div>
      <h3 class="ms-title">{m.title}</h3>
      {s && (
        <ul class="ms-goals ms-goals--result">
          {[...s.goals, ...s.bonus].map((g) => (
            <li key={g.id} class={g.met ? 'ms-goal--met' : 'ms-goal--missed'}>
              <span class="ms-goal__mark">{g.met ? 'Met' : 'Missed'}</span> {g.text}{g.detail ? `: ${g.detail}.` : '.'}
            </li>
          ))}
        </ul>
      )}
      {s && m.id === DAILY_ID && <DailyResult c={c} m={m} s={s} />}
      {won && <p class="ms-text">{m.why}</p>}
      <div class="ms-row">
        <Button icon="info" onClick={() => app.openNote(m.note)}>Read the physics</Button>
        {won && next && <Button variant="primary" onClick={() => c.choose(next.id)}>Next: {next.title}</Button>}
        {!won && <Button variant="primary" icon="reset" onClick={() => c.setUp()}>Try again</Button>}
      </div>
      <div class="ms-row">
        {won && <Button icon="reset" onClick={() => c.setUp()}>Play it again</Button>}
        <Button variant="quiet" onClick={() => c.leave()}>All missions</Button>
      </div>
      {!won && <Hints c={c} m={m} />}
    </div>
  );
}

export function MissionsView({ app }: { readonly app: AppServices }) {
  const c = controllerFor(app);
  // Read here so the view redraws when they change.
  const view = c.view.value;
  const m = c.mission.value;
  if (view === 'list' || !m) return <MissionList c={c} />;
  if (view === 'brief') return <Brief app={app} c={c} m={m} />;
  if (view === 'play') return <Play app={app} c={c} m={m} />;
  return <Result app={app} c={c} m={m} />;
}
