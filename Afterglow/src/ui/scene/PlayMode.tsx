// Play mode: the scene full screen with the song's title, for watching and for showing someone.
// The title, the section and a thin progress line sit low on the screen and fade away a moment
// after the pointer stops moving; any movement, touch or key brings them back. Play plays the
// song from the top; Escape, the close button and the back gesture leave. The screen is kept
// awake while it is open, where the browser allows.
//
// Before changing: the progress line and the time are written to the DOM from one animation
// frame loop, not through signals or state, so a running song costs no re-render per frame. The
// layer goes full screen with the Fullscreen API where allowed and is a fixed layer over the
// page otherwise; leaving full screen by the browser's own means (Escape there) closes play mode,
// because the Escape key never reaches the page while full screen. Play lifts the studio's section
// loop (the whole song plays, not the first section over and over); closing gives it back.

import { createPortal } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { setViz } from '../../state';
import { PALETTES, SCENES } from '../../viz';
import { Button, IconButton } from '../kit';
import { type AppLike } from './app';
import { nextScene, playProgress, resolveScene, wrapPalette } from './sceneMath';
import { playWholeSong, restoreStudioLoop } from './transport';
import { useStage } from './useStage';
import './scene.css';

const SCENE_IDS = SCENES.map((s) => s.id);
/** Milliseconds without movement before the controls fade while the song plays. */
const IDLE_MS = 2600;

export interface PlayModeProps {
  app: AppLike;
  open: boolean;
  onClose: () => void;
}

export function PlayMode(props: PlayModeProps) {
  if (!props.open) return null;
  return createPortal(<PlayLayer {...props} />, document.body);
}

type WakeLockLike = { release(): Promise<void> };

function PlayLayer({ app, onClose }: PlayModeProps) {
  const { store, host } = app;
  const song = store.song.value;
  const sceneId = resolveScene(song.viz.scene, SCENE_IDS);
  const palette = wrapPalette(song.viz.palette, PALETTES.length);
  const { canvasRef, error } = useStage('play', host, sceneId, palette);
  const playing = store.transport.value.playing;
  const [shown, setShown] = useState(true);
  const layer = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLDivElement>(null);
  const time = useRef<HTMLSpanElement>(null);
  const section = useRef<HTMLSpanElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sceneLabel = SCENES.find((s) => s.id === sceneId)?.label ?? sceneId;

  const wake = (): void => {
    setShown(true);
    if (idle.current !== null) clearTimeout(idle.current);
    idle.current = setTimeout(() => {
      if (playingRef.current) setShown(false);
    }, IDLE_MS);
  };

  // Hide the controls a moment after playback starts; show them whenever it stops.
  useEffect(() => {
    if (playing) wake();
    else setShown(true);
  }, [playing]);
  useEffect(() => () => {
    if (idle.current !== null) clearTimeout(idle.current);
  }, []);

  // Make the page behind inert and take focus, as a dialog does; give both back on close.
  useLayoutEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const made: Element[] = [];
    const root = layer.current;
    for (const el of Array.from(document.body.children)) {
      if (el !== root && !el.contains(root) && !el.hasAttribute('inert')) {
        el.setAttribute('inert', '');
        made.push(el);
      }
    }
    root?.focus({ preventScroll: true });
    return () => {
      for (const el of made) el.removeAttribute('inert');
      if (before && before.isConnected) before.focus({ preventScroll: true });
    };
  }, []);

  // Full screen where allowed; leaving it by the browser's means leaves play mode.
  useEffect(() => {
    const el = layer.current;
    let entered = false;
    const onChange = (): void => {
      if (document.fullscreenElement === el) entered = true;
      else if (entered) close.current();
    };
    document.addEventListener('fullscreenchange', onChange);
    if (el && typeof el.requestFullscreen === 'function' && document.fullscreenEnabled) {
      el.requestFullscreen({ navigationUI: 'hide' }).catch(() => undefined);
    }
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      if (document.fullscreenElement === el) void document.exitFullscreen().catch(() => undefined);
    };
  }, []);

  // The back gesture closes play mode: an entry is pushed on open and taken off on close.
  useEffect(() => {
    const mark = { afterglowPlayMode: Math.random() };
    history.pushState(mark, '');
    let popped = false;
    const onPop = (): void => {
      popped = true;
      close.current();
    };
    addEventListener('popstate', onPop);
    return () => {
      removeEventListener('popstate', onPop);
      const st = history.state as { afterglowPlayMode?: number } | null;
      if (!popped && st?.afterglowPlayMode === mark.afterglowPlayMode) history.back();
    };
  }, []);

  // Keep the screen awake while open, and again after the tab comes back.
  useEffect(() => {
    let lock: WakeLockLike | null = null;
    let gone = false;
    const nav = navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<WakeLockLike> } };
    const take = (): void => {
      if (!nav.wakeLock || document.hidden) return;
      nav.wakeLock.request('screen').then(
        (l) => {
          if (gone) void l.release().catch(() => undefined);
          else lock = l;
        },
        () => undefined,
      );
    };
    const onVisible = (): void => {
      if (!document.hidden) take();
    };
    take();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release().catch(() => undefined);
    };
  }, []);

  // The progress line and the time, once per animation frame.
  useEffect(() => {
    let raf = 0;
    let lastTime = '';
    let lastSection = '';
    const tick = (): void => {
      raf = requestAnimationFrame(tick);
      const p = playProgress(store.song.peek(), host.positionNow());
      if (fill.current) fill.current.style.transform = `scaleX(${p.fraction})`;
      if (time.current && p.time !== lastTime) {
        lastTime = p.time;
        time.current.textContent = p.time;
      }
      if (section.current && p.section !== lastSection) {
        lastSection = p.section;
        section.current.textContent = p.section;
      }
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [store, host]);

  // Whether play mode lifted the studio's loop to play the whole song: if so, closing puts it back.
  const tookTransport = useRef(false);
  const appRef = useRef(app);
  appRef.current = app;
  useEffect(() => () => {
    if (tookTransport.current) restoreStudioLoop(appRef.current);
  }, []);

  const togglePlay = (): void => {
    if (host.state !== 'running') void host.start();
    if (store.transport.peek().playing) store.stop();
    else {
      tookTransport.current = true;
      playWholeSong(host);
    }
  };
  const next = (): void => {
    const id = nextScene(sceneId, SCENE_IDS);
    store.edit('Change scene', (s) => setViz(s, { scene: id }));
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    wake();
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close.current();
    } else if ((e.key === ' ' || e.key === 'k') && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      togglePlay();
    } else if (e.key === 'n' || e.key === 'ArrowRight') {
      e.preventDefault();
      next();
    }
  };

  return (
    <div
      ref={layer}
      class={`ag-play${shown ? '' : ' ag-play--quiet'}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Play mode: ${song.title}`}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onPointerMove={wake}
      onPointerDown={wake}
      onFocusCapture={wake}
    >
      <canvas ref={canvasRef} class="ag-play__canvas" role="img" aria-label={`The scene: ${sceneLabel}`} />
      {error && <p class="ag-play__error">{error}</p>}
      <div class="ag-play__top">
        <IconButton icon="close" label="Close play mode" variant="ghost" size="lg" class="ag-play__close" onClick={() => close.current()} />
      </div>
      <div class="ag-play__bottom">
        <div class="ag-play__card">
          <span class="ag-play__eyebrow">{playing ? 'Now playing' : 'Ready to play'}</span>
          <h2 class="ag-play__title">{song.title}</h2>
          <p class="ag-play__meta">
            <span ref={section} class="ag-play__section" />
            <span class="ag-play__sep" aria-hidden="true" />
            <span ref={time} class="ag-play__time ag-num" />
          </p>
        </div>
        <div class="ag-play__controls">
          <Button variant={playing ? 'lit' : 'solid'} tone="accent" size="lg" icon={playing ? 'stop' : 'play'} onClick={togglePlay}>
            {playing ? 'Stop' : 'Play from the start'}
          </Button>
          <Button variant="ghost" size="lg" icon="chevronRight" onClick={next} aria-label={`Next scene (now ${sceneLabel})`}>
            Next scene
          </Button>
        </div>
      </div>
      <div class="ag-play__progress" aria-hidden="true">
        <div ref={fill} class="ag-play__fill" />
      </div>
    </div>
  );
}
