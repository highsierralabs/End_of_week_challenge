// The tour's card (plan T29): the caption of the stop, back and next, where the visitor is in
// the tour, "read the note", "explore from here", and a switch to have captions read aloud.
//
// The one thing to know before changing anything: the keys belong to the card only. Arrow keys
// step and Escape leaves while the focus is inside the card; on the picture the same keys fly
// the camera, as they always do. Nothing here changes the app except through the engine and
// `AppServices`.
//
// Rev 4: a main stop with side branches offers "Go deeper"; inside a branch the count, the dots
// and back and next are the branch's, and its end card offers a mission and the way back to the
// main tour. Leaving the tour gives the focus back to the control that opened it (audit, WCAG
// 2.4.3), or to the shell's Tour button.
import { useEffect, useRef, useState } from 'preact/hooks';
import { type AppServices } from '../contracts/ui';
import { Button, Toggle } from '../ui/kit/Button';
import { Disclosure } from '../ui/kit/Choice';
import { Icon } from '../ui/kit/icons';
import { useReadable } from '../ui/kit/util';
import { type Tour } from './engine';
import { type TourBranch, type TourStop } from './types';
import { byName, clearRings, ring } from './highlight';
import { missionOffer, openMission } from './missions';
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

/**
 * Where the focus goes when the tour is left and its panel closes (audit, WCAG 2.4.3): the
 * control that had it when the card first showed, if it is still on the page, else the shell's
 * tab button of the tour panel (named by the shell `Show <title>`).
 */
function giveFocusBack(opener: Element | null): void {
  setTimeout(() => {
    const el = opener instanceof HTMLElement && opener.isConnected && opener.getClientRects().length > 0 ? opener : byName('Show Tour') ?? byName('Hide Tour');
    el?.focus();
  }, 0);
}

export function TourView({ app, tour }: { readonly app: AppServices; readonly tour: Tour }) {
  const s = useReadable(tour.state);
  const [speech, setSpeech] = useState(readSpeechPref);
  const canSpeak = speechAvailable();
  const root = useRef<HTMLDivElement>(null);
  // The control that opened the tour, read when the card first shows (Rev 4).
  const opener = useRef<Element | null>(typeof document !== 'undefined' ? document.activeElement : null);
  // When a step replaces the button that had the focus, the focus comes back into the card, so
  // the arrow keys keep working (seen in Chromium: the end card's buttons are new elements).
  const keepFocus = useRef(false);
  useCrossFade();

  const branch: TourBranch | null = s.branch !== null ? tour.branches.find((b) => b.id === s.branch) ?? null : null;
  const list = branch ? branch.stops : tour.stops;
  const stop = s.phase === 'running' ? list[s.index] : undefined;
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
    // Starting from the start card waits for the visitor's scene to be kept: the flag waits for the running card.
    if (s.phase === 'idle') return;
    // Always to the primary button: Preact may reuse the focused element for another button of
    // the new card (seen in Chromium, Rev 4: the focus stayed on "Explore from here" at a branch's end).
    if (keepFocus.current && el) {
      (el.querySelector<HTMLElement>('.ek-btn--primary') ?? el).focus();
    }
    keepFocus.current = false;
  }, [s.phase, s.index, s.branch]);
  const act = (fn: () => void) => (): void => {
    keepFocus.current = root.current?.contains(document.activeElement) ?? false;
    fn();
  };

  const explore = (): void => {
    tour.leave();
    hush();
    app.closePanel?.(TOUR_PANEL_ID);
    giveFocusBack(opener.current);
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
    const resumeBranch = s.resumeBranch !== null ? tour.branches.find((b) => b.id === s.resumeBranch) ?? null : null;
    const canResume = s.resumeAt >= 0 && (resumeBranch ? tour.branchAvailable(resumeBranch.id) : tour.available(s.resumeAt));
    const side = tour.branches.filter((b) => tour.branchAvailable(b.id));
    return (
      <div class="eg-tour" onKeyDown={onKey} ref={root} tabIndex={-1}>
        <p class="eg-tour__lead">A walk through what this sandbox shows: what a horizon is, why the disk looks lopsided, how a star is eaten, and how a merger chirps.</p>
        <p class="eg-tour__small">{total} stops{side.length > 0 ? `, and ${side.length} side branches to go deeper on the way` : ''}. Each moves the camera and sets up the scene; you can step back, take over, or leave at any time.</p>
        <div class="eg-tour__row">
          <Button variant="primary" icon="play" onClick={act(() => void tour.start())}>Start the tour</Button>
          {canResume && <Button onClick={act(() => void tour.resume())}>{resumeBranch ? `Continue: ${resumeBranch.title}` : 'Continue'}</Button>}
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
          {side.length > 0 && (
            <>
              <p class="eg-tour__small">Side branches</p>
              <ul class="eg-tour__stops">
                {side.map((b) => (
                  <li key={b.id}>
                    <Button variant="quiet" label={`Start the side branch: ${b.title}`} onClick={act(() => void tour.start(undefined, b.id))}>{b.title}</Button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Disclosure>
      </div>
    );
  }

  if (s.phase === 'ended' && branch) {
    const offer = missionOffer(app, branch);
    const play = (): void => {
      if (!offer) return;
      tour.leave();
      hush();
      openMission(app, offer.id);
    };
    return (
      <div class="eg-tour" onKeyDown={onKey} ref={root} tabIndex={-1}>
        <p class="eg-tour__title">End of the side branch: {branch.title}</p>
        {offer && <p class="eg-tour__lead">Try it yourself in a mission: {offer.title}. The tour waits at the stop you left it, to continue afterwards.</p>}
        <div class="eg-tour__row">
          <Button variant="primary" icon="play" onClick={act(() => tour.backToMain())}>Back to the main tour</Button>
          {offer && <Button icon="target" onClick={play} label={`Play the mission: ${offer.title}`}>{`Mission: ${offer.title}`}</Button>}
        </div>
        <div class="eg-tour__row">
          <Button variant="quiet" onClick={act(() => tour.back())}>Back to the last stop</Button>
          <Button variant="quiet" icon="close" onClick={explore}>Explore from here</Button>
        </div>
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
  const deeper = branch ? [] : tour.branchesAt(s.index);
  return (
    <div class="eg-tour" onKeyDown={onKey} ref={root} tabIndex={-1}>
      <p class="eg-tour__count">{branch ? `Side branch: ${branch.title}. Stop ${position} of ${total}` : `Stop ${position} of ${total}`}</p>
      <div class="eg-tour__dots" data-branch={branch ? 'true' : 'false'} role="progressbar" aria-label={branch ? `Progress through the side branch ${branch.title}` : 'Progress through the tour'} aria-valuemin={1} aria-valuemax={total} aria-valuenow={position} aria-valuetext={`Stop ${position} of ${total}`}>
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
      {deeper.length > 0 && (
        <div class="eg-tour__deeper" role="group" aria-label="Go deeper">
          <p class="eg-tour__small">Go deeper, then come back to this stop:</p>
          {deeper.map((b) => (
            <div key={b.id} class="eg-tour__branch">
              <Button icon="plus" onClick={act(() => tour.enterBranch(b.id))}>{`Go deeper: ${b.title}`}</Button>
              <p class="eg-tour__small">{b.offer}</p>
            </div>
          ))}
        </div>
      )}
      <div class="eg-tour__row eg-tour__nav">
        <Button disabled={first && !branch} onClick={act(() => tour.back())} label={first && branch ? 'Back to the main tour' : 'Back: previous stop'}>Back</Button>
        <Button variant="primary" icon="play" onClick={act(() => tour.next())} label={last ? (branch ? 'Finish the side branch' : 'Finish the tour') : 'Next stop'}>{last ? 'Finish' : 'Next'}</Button>
      </div>
      <div class="eg-tour__row">
        <Button variant="quiet" icon="info" onClick={() => app.openNote(stop.notes[0]!)}>Read the note</Button>
        {branch && <Button variant="quiet" onClick={act(() => tour.backToMain())}>Back to the main tour</Button>}
        <Button variant="quiet" icon="close" onClick={explore}>Explore from here</Button>
      </div>
      {canSpeak && <Toggle checked={speech} onChange={setVoice} label="Read captions aloud" />}
      <p class="eg-tour__small eg-tour__keys">Arrow keys step through the stops while this card has the focus; Escape leaves the tour.</p>
    </div>
  );
}

