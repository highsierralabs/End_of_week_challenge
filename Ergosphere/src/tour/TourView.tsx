// The tour's card (plan T29): the caption of the stop, back and next, where the visitor is in
// the tour, "read the note", "explore from here", and a switch to have captions read aloud.
//
// The one thing to know before changing anything: the keys belong to the card only. Arrow keys
// step and Escape leaves while the focus is inside the card; on the picture the same keys fly
// the camera, as they always do. Nothing here changes the app except through the engine and
// `AppServices`.
import { useEffect, useRef, useState } from 'preact/hooks';
import { type AppServices } from '../contracts/ui';
import { Button, Toggle } from '../ui/kit/Button';
import { Disclosure } from '../ui/kit/Choice';
import { Icon } from '../ui/kit/icons';
import { useReadable } from '../ui/kit/util';
import { type Tour } from './engine';
import { type TourStop } from './types';
import { clearRings, ring } from './highlight';
import { onTourCut, TOUR_PANEL_ID } from './shared';
import { hush, readSpeechPref, speak, speechAvailable, writeSpeechPref } from './speech';
import './tour.css';

/** The cross-fade that stands in for a camera move under reduced motion, milliseconds. */
const FADE_MS = 450;

/** How often the stop's live line is read again, milliseconds (Rev 3). */
const LIVE_MS = 250;

/** The stop's live line (src/tour/live.ts), read a few times a second while the stop is shown. */
function useLiveLine(app: AppServices, stop: TourStop | undefined): string | null {
  const [line, setLine] = useState<string | null>(null);
  useEffect(() => {
    const live = stop?.live;
    if (!live) {
      setLine(null);
      return;
    }
    const read = (): void => {
      try {
        setLine(live(app));
      } catch {
        setLine(null);
      }
    };
    read();
    const id = setInterval(read, LIVE_MS);
    return () => clearInterval(id);
  }, [app, stop]);
  return line;
}

function useCrossFade(): void {
  useEffect(() => {
    const veil = document.createElement('div');
    veil.className = 'eg-tour-veil';
    veil.setAttribute('aria-hidden', 'true');
    // Just after the picture, so the veil darkens the picture and not the panels over it.
    const canvas = document.querySelector('canvas');
    if (canvas?.parentNode) canvas.after(veil);
    else document.body.append(veil);
    const off = onTourCut(() => {
      try {
        veil.animate([{ opacity: 0 }, { opacity: 0.85, offset: 0.35 }, { opacity: 0 }], { duration: FADE_MS, easing: 'ease-out' });
      } catch {
        // No animation support: the cut alone is fine.
      }
    });
    return () => {
      off();
      veil.remove();
    };
  }, []);
}

export function TourView({ app, tour }: { readonly app: AppServices; readonly tour: Tour }) {
  const s = useReadable(tour.state);
  const [speech, setSpeech] = useState(readSpeechPref);
  const canSpeak = speechAvailable();
  const root = useRef<HTMLDivElement>(null);
  // When a step replaces the button that had the focus, the focus comes back into the card, so
  // the arrow keys keep working (seen in Chromium: the end card's buttons are new elements).
  const keepFocus = useRef(false);
  useCrossFade();

  const stop = s.phase === 'running' ? tour.stops[s.index] : undefined;
  const liveLine = useLiveLine(app, stop);
  const position = stop ? s.order.indexOf(s.index) + 1 : 0;
  const total = s.order.length > 0 ? s.order.length : tour.stops.filter((_, i) => tour.available(i)).length;

  // The ring and the voice follow the stop shown, and go when the card does.
  useEffect(() => {
    clearRings();
    const off = stop?.highlight ? ring(stop.highlight) : () => {};
    if (stop && speech && canSpeak) speak(`${stop.title}. ${stop.caption}`);
    return () => {
      off();
    };
  }, [stop, speech, canSpeak]);
  useEffect(() => () => {
    clearRings();
    hush();
  }, []);
  useEffect(() => {
    const el = root.current;
    if (keepFocus.current && el && !el.contains(document.activeElement)) {
      (el.querySelector<HTMLElement>('.ek-btn--primary') ?? el).focus();
    }
    keepFocus.current = false;
  }, [s.phase, s.index]);
  const act = (fn: () => void) => (): void => {
    keepFocus.current = root.current?.contains(document.activeElement) ?? false;
    fn();
  };

  const explore = (): void => {
    tour.leave();
    hush();
    app.closePanel?.(TOUR_PANEL_ID);
  };

  const onKey = (ev: KeyboardEvent): void => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.key === 'ArrowRight' && s.phase === 'running') act(() => tour.next())();
    else if (ev.key === 'ArrowLeft' && s.phase !== 'idle') act(() => tour.back())();
    else if (ev.key === 'Escape' && s.phase !== 'idle') explore();
    else return;
    ev.preventDefault();
    ev.stopPropagation();
  };

  const setVoice = (on: boolean): void => {
    setSpeech(on);
    writeSpeechPref(on);
    if (!on) hush();
  };

  if (s.phase === 'idle') {
    const resume = s.resumeAt >= 0 && tour.available(s.resumeAt) ? s.resumeAt : -1;
    return (
      <div class="eg-tour" onKeyDown={onKey} ref={root} tabIndex={-1}>
        <p class="eg-tour__lead">A walk through what this sandbox shows: what a horizon is, why the disk looks lopsided, how a star is eaten, and how a merger chirps.</p>
        <p class="eg-tour__small">{total} stops. Each moves the camera and sets up the scene; you can step back, take over, or leave at any time.</p>
        <div class="eg-tour__row">
          <Button variant="primary" icon="play" onClick={act(() => void tour.start())}>Start the tour</Button>
          {resume >= 0 && <Button onClick={act(() => void tour.start(resume))}>Continue</Button>}
        </div>
        {s.canReturn && (
          <div class="eg-tour__row">
            <Button variant="quiet" icon="undo" onClick={() => tour.returnToSaved()}>Back to the scene you had</Button>
          </div>
        )}
        <Disclosure title="All stops" class="eg-tour__list">
          <ol class="eg-tour__stops">
            {tour.stops.map((st, i) => tour.available(i) && (
              <li key={st.id}>
                <Button variant="quiet" label={`Start the tour at: ${st.title}`} onClick={act(() => void tour.start(i))}>{st.title}</Button>
              </li>
            ))}
          </ol>
        </Disclosure>
      </div>
    );
  }

  if (s.phase === 'ended' || !stop) {
    return (
      <div class="eg-tour" onKeyDown={onKey} ref={root} tabIndex={-1}>
        <p class="eg-tour__title">That is the end of the tour</p>
        <p class="eg-tour__lead">Everything you saw is in the catalog and the editor, to change and play with.</p>
        <div class="eg-tour__row">
          <Button variant="primary" onClick={explore}>Explore from here</Button>
          {s.canReturn && <Button icon="undo" onClick={() => tour.returnToSaved()}>Back to the scene you had</Button>}
        </div>
        <div class="eg-tour__row">
          <Button variant="quiet" onClick={act(() => tour.back())}>Back to the last stop</Button>
          <Button variant="quiet" icon="reset" onClick={act(() => void tour.start())}>Start again</Button>
        </div>
      </div>
    );
  }

  const first = s.order[0] === s.index;
  const last = s.order[s.order.length - 1] === s.index;
  return (
    <div class="eg-tour" onKeyDown={onKey} ref={root} tabIndex={-1}>
      <p class="eg-tour__count">Stop {position} of {total}</p>
      <div class="eg-tour__dots" role="progressbar" aria-label="Progress through the tour" aria-valuemin={1} aria-valuemax={total} aria-valuenow={position} aria-valuetext={`Stop ${position} of ${total}`}>
        {s.order.map((i) => <span key={i} class="eg-tour__dot" data-state={i === s.index ? 'now' : i < s.index ? 'done' : 'todo'} />)}
      </div>
      <h3 class="eg-tour__title">{stop.title}</h3>
      <p class="eg-tour__caption" aria-live="polite">{stop.caption}</p>
      {liveLine !== null && <p class="eg-tour__live">{liveLine}</p>}
      {stop.tryIt && (
        <p class="eg-tour__try" data-done={s.tried ? 'true' : 'false'}>
          <Icon name={s.tried ? 'check' : 'target'} />
          <span>{s.tried ? `Done: ${stop.tryIt.prompt}` : `Try it: ${stop.tryIt.prompt}`}</span>
        </p>
      )}
      <div class="eg-tour__row eg-tour__nav">
        <Button disabled={first} onClick={act(() => tour.back())} label="Back: previous stop">Back</Button>
        <Button variant="primary" icon="play" onClick={act(() => tour.next())} label={last ? 'Finish the tour' : 'Next stop'}>{last ? 'Finish' : 'Next'}</Button>
      </div>
      <div class="eg-tour__row">
        <Button variant="quiet" icon="info" onClick={() => app.openNote(stop.notes[0]!)}>Read the note</Button>
        <Button variant="quiet" icon="close" onClick={explore}>Explore from here</Button>
      </div>
      {canSpeak && <Toggle checked={speech} onChange={setVoice} label="Read captions aloud" />}
      <p class="eg-tour__small eg-tour__keys">Arrow keys step through the stops while this card has the focus; Escape leaves the tour.</p>
    </div>
  );
}
