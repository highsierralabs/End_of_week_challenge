// Start: the first thing a visitor sees. Browsers let a page make sound only after a gesture, so
// the studio waits behind this overlay until "Start the studio" is pressed. It names the song
// that is loaded, shows progress while the sound engine starts, and on failure says why in plain
// words and offers to carry on without sound.
//
// Before changing it: `host.start()` must be called directly in the click handler (it makes the
// AudioContext synchronously, inside the gesture). It never rejects; a failure leaves
// `host.state === 'failed'` with `host.error` set, and it can be called again.

import { useLayoutEffect, useRef } from 'preact/hooks';
import { Button, Spinner } from '../kit';
import { type App } from '../../app/app';
import { keyName } from '../../app/format';
import './Start.css';

export interface StartProps {
  app: App;
  /** The overlay is done: sound runs, or the visitor chose to carry on without it. */
  onDone: (withSound: boolean) => void;
}

export function Start({ app, onDone }: StartProps) {
  const { store, host } = app;
  const audio = store.audioState.value;
  const song = store.song.value;
  const box = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    box.current?.querySelector<HTMLButtonElement>('.st-go')?.focus({ preventScroll: true });
  }, [audio === 'failed']);

  const start = () => {
    void host.start().then(() => {
      if (host.state !== 'running') return;
      if (app.shared) store.play();
      onDone(true);
    });
  };

  const starting = audio === 'starting';
  const failed = audio === 'failed';

  return (
    <div ref={box} class="st" role="dialog" aria-modal="true" aria-labelledby="st-title" aria-describedby="st-line">
      <div class="st-sky" aria-hidden="true">
        <div class="st-horizon">
          <div class="st-floor" />
        </div>
      </div>
      <div class="st-card">
        <div class="st-logo" aria-hidden="true">
          <div class="st-sun" />
        </div>
        <h1 id="st-title" class="st-brand">
          After<span>glow</span>
        </h1>
        <p id="st-line" class="st-line">A synth studio in your browser.</p>
        <p class="st-sub">
          Write an 80s track on a step grid, shape three synthesized instruments, mix it, watch it move, and take it
          away as sound, a link or a video.
        </p>
        <div class="st-song">
          <span class="ag-caps">{app.shared ? 'Shared with you' : 'Ready to play'}</span>
          <span class="st-song__title">{song.title}</span>
          <span class="st-song__meta ag-num">
            {song.bpm} bpm, {keyName(song.key.root, song.key.scale)}, {song.tracks.length} {song.tracks.length === 1 ? 'track' : 'tracks'}
          </span>
        </div>
        {failed ? (
          <div class="st-fail" role="alert">
            <p>{host.error || 'Sound could not start.'}</p>
            <p class="st-fail__hint">You can try again, or look around and edit without sound.</p>
            <div class="st-actions">
              <Button variant="lit" size="lg" class="st-go" onClick={start}>
                Try again
              </Button>
              <Button size="lg" onClick={() => onDone(false)}>
                Carry on without sound
              </Button>
            </div>
          </div>
        ) : (
          <div class="st-actions">
            <Button variant="lit" size="lg" icon={starting ? undefined : 'play'} class="st-go" onClick={start} aria-busy={starting}>
              {starting ? 'Starting the sound' : app.shared ? 'Start and play' : 'Start the studio'}
            </Button>
            {starting && <Spinner label="Starting the sound" size={22} />}
          </div>
        )}
        <p class="st-fine">
          Sound starts when you press the button, as browsers require. Everything is made in this page and nothing is
          sent anywhere.
        </p>
      </div>
    </div>
  );
}
