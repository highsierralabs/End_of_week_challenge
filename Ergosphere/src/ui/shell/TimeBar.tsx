// The time bar (plan T14, architecture.md section 8): reset, play and pause, one step, the
// time warp in words with a button either side, and under it the simulation time that has
// passed, or the warp really reached when the simulation cannot keep up.
//
// The one thing to know before changing anything: the bar redraws when the store's time state
// changes (a press, or the reached warp moving by a few percent), not when a snapshot arrives.
// The elapsed time, which does change with every snapshot, is read on a slow timer of its own;
// subscribing the whole bar to the snapshot would redraw it sixty times a second.
import { useEffect, useState } from 'preact/hooks';
import { SIM_TIME_S } from '../../contracts/units';
import { type ShellContext } from '../../app/context';
import { elapsedText, shortfallText, warpText } from '../../app/timeText';
import { WARP_MAX, WARP_MIN } from '../../state/index';
import { IconButton } from '../kit/Button';
import { useReadable } from '../kit/util';

/** How often the elapsed time is read, milliseconds. */
const ELAPSED_EVERY_MS = 250;

function Elapsed({ shell }: { readonly shell: ShellContext }) {
  const { store } = shell;
  const read = (): string => elapsedText(((store.snapshot.peek()?.t ?? 0) - store.loaded.peek().t) * SIM_TIME_S);
  const [text, setText] = useState(read);
  useEffect(() => {
    const timer = setInterval(() => setText(read()), ELAPSED_EVERY_MS);
    return () => clearInterval(timer);
  });
  return <span class="eg-time__sub ek-num">Elapsed: {text}</span>;
}

export function TimeBar({ shell }: { readonly shell: ShellContext }) {
  const { store } = shell;
  const time = useReadable(store.time);
  // The gas holds time back on the main thread (plan T22), where the worker's limiter cannot see it.
  const fluidPacing = useReadable(shell.fluidPacing);
  const short = shortfallText(time.warp, time.achieved, fluidPacing && time.limiter !== 'paused' ? 'fluid' : time.limiter, time.paused);
  return (
    <div class="eg-box eg-time" role="group" aria-label="Time">
      <IconButton icon="reset" label="Reset to the scene as it was loaded" onClick={() => store.reset()} />
      <IconButton
        icon={time.paused ? 'play' : 'pause'}
        label={time.paused ? 'Play' : 'Pause'}
        variant={time.paused ? 'primary' : 'quiet'}
        onClick={() => store.setPaused(!time.paused)}
      />
      <IconButton icon="step" label="Step once" onClick={() => store.stepOnce()} />
      <span class="eg-rule" aria-hidden="true" />
      <IconButton icon="minus" label="Slow time down" disabled={time.warp <= WARP_MIN * 1.0001} onClick={() => store.nudgeWarp(-1)} />
      <div class="eg-time__warp">
        <span class="eg-time__rate ek-num" aria-live="polite">{time.paused ? `Paused (${warpText(time.warp)})` : warpText(time.warp)}</span>
        {short !== null ? <span class="eg-time__sub eg-time__sub--short ek-num">{short}</span> : <Elapsed shell={shell} />}
      </div>
      <IconButton icon="plus" label="Speed time up" disabled={time.warp >= WARP_MAX * 0.9999} onClick={() => store.nudgeWarp(1)} />
    </div>
  );
}
