// Start the app: the engine, the store, the scene, the sound and the interface, wired together.
//
// Failures are kept small. No WebGL 2, or a 3D view that will not start: a plain page that says what
// to do (showNoWebGL), not a menu over black. A worker that will not start: the same-thread engine,
// silently (createResilientEngine). An exception in the engine: the store turns it into a toast. An
// exception anywhere else: a small notice, and the page stays up.
//
// Performance marks (`mh:boot`, `mh:probe`, `mh:scene`, ...) are left in the page's timeline so a
// cold start can be taken apart: `window.__muonhunt.timings()` returns them.
import { signal } from '@preact/signals';
import { h, render } from 'preact';
import { createAudio } from '../audio/audio';
import type { AudioApi, Sound } from '../contracts';
import { openSession } from '../game/resume';
import { createStore, type MuonStore } from '../game/store';
import { createScene, SceneInitError, type DevSceneApi } from '../render/scene';
import { dailyLevel, LEVELS, SITES } from '../sites';
import { App } from '../ui/App';
import { REVEAL_MS } from '../ui/ResultCard';
import { createResilientEngine, type ResilientEngine } from './engine';
import { hasWebGL2, openStorage, plainDay, plainText, readSceneQuality, todayLocal, type Quality, type QualitySetting } from './env';
import { showNoWebGL } from './fallback';
import { trackModal } from './modal';
import { createRouter, type Router, type RouterWindow } from './router';
import { notifier } from './toast';
import { wire, type WireStats, type Wiring } from './wire';

/** The marks of a start, in milliseconds from the start of the navigation, and the browser's own
 *  navigation timings. */
export interface StartTimings {
  marks: Record<string, number>;
  nav: { responseEnd: number; domInteractive: number; domContentLoaded: number; load: number } | null;
}

/** What `window.__muonhunt` holds: the smoke test's way in. Harmless to a visitor. */
export interface MuonHuntHook {
  /** null when the 3D view could not start (then `failed` says why) */
  store: MuonStore | null;
  scene: DevSceneApi | null;
  engine: ResilientEngine | null;
  audio: AudioApi | null;
  /** the WebGL renderer string, e.g. which GPU */
  renderer: string | null;
  quality: Quality | null;
  /** what `?quality=` asked for: auto (the default), high or low; the scene's own level is `scene.quality()` */
  qualitySetting: QualitySetting | null;
  /** resolves once the interface is up and the scene has drawn a frame (or after a few seconds) */
  ready: Promise<void>;
  failed: string | null;
  wiring(): WireStats | null;
  router(): ReturnType<Router['path']> | null;
  timings(): StartTimings;
  dispose(): void;
}

const NOTICE_TEXT = 'Something went wrong. If the picture looks wrong or stops, reload the page.';

/** One small notice, once, for an exception nobody handled. */
function installNotice(doc: Document, win: Window): () => void {
  let shown = false;
  const say = (): void => {
    if (shown) return;
    shown = true;
    const note = doc.createElement('div');
    note.className = 'app-notice';
    note.setAttribute('role', 'alert');
    note.textContent = `${NOTICE_TEXT} (click to dismiss)`;
    note.addEventListener('click', () => note.remove());
    doc.body.appendChild(note);
  };
  const onError = (event: ErrorEvent): void => {
    // the browser's own harmless note about resize callbacks
    if (/^ResizeObserver loop/.test(event.message)) return;
    say();
  };
  const onRejection = (): void => say();
  win.addEventListener('error', onError);
  win.addEventListener('unhandledrejection', onRejection);
  return () => {
    win.removeEventListener('error', onError);
    win.removeEventListener('unhandledrejection', onRejection);
  };
}

/**
 * Sound may only start inside a user gesture: unlock on the first of them. A key the browser does not
 * count as a gesture (Escape, say) must not use the chance up, so an event before any real activation is
 * let go (`navigator.userActivation`, where there is one); and the listeners stay until the audio says it
 * is settled (awake, or meant to sleep), so a gesture whose wake-up did not take is tried again by the next.
 * Exported for its test.
 */
export function unlockOnGesture(audio: AudioApi, win: Window): () => void {
  const types = ['pointerdown', 'pointerup', 'keydown', 'touchend'] as const;
  const stop = (): void => {
    for (const type of types) win.removeEventListener(type, onGesture, true);
  };
  function onGesture(event: Event): void {
    const activation = (win.navigator as { userActivation?: { isActive: boolean; hasBeenActive: boolean } } | undefined)?.userActivation;
    if (activation && !activation.isActive && !activation.hasBeenActive) return;
    audio.unlock();
    const settled = (audio as { settled?: () => boolean }).settled;
    // an audio that cannot say: a mouse press counts at pointerdown, a touch only at its end, so wait for that one
    if (settled ? settled.call(audio) : event.type !== 'pointerdown') stop();
  }
  for (const type of types) win.addEventListener(type, onGesture, true);
  return stop;
}

const mark = (name: string): void => {
  try {
    performance.mark(`mh:${name}`);
  } catch {
    // no Performance API: nothing to measure
  }
};

function readTimings(): StartTimings {
  const marks: Record<string, number> = {};
  let nav: StartTimings['nav'] = null;
  try {
    for (const m of performance.getEntriesByType('mark')) {
      if (m.name.startsWith('mh:')) marks[m.name.slice(3)] = Math.round(m.startTime);
    }
    const entry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (entry) {
      nav = {
        responseEnd: Math.round(entry.responseEnd),
        domInteractive: Math.round(entry.domInteractive),
        domContentLoaded: Math.round(entry.domContentLoadedEventEnd),
        load: Math.round(entry.loadEventEnd),
      };
    }
  } catch {
    // no Performance API
  }
  return { marks, nav };
}

export function boot(doc: Document = document, win: Window = window): MuonHuntHook {
  mark('boot');
  const failedHook = (reason: string): MuonHuntHook => ({
    store: null, scene: null, engine: null, audio: null, renderer: null, quality: null, qualitySetting: null,
    ready: Promise.resolve(), failed: reason, wiring: () => null, router: () => null, timings: readTimings, dispose() {},
  });

  const canvas = doc.getElementById('stage') as HTMLCanvasElement | null;
  const ui = doc.getElementById('ui');
  if (!canvas || !ui) return failedHook('the page has no stage');

  if (!hasWebGL2(() => doc.createElement('canvas'))) {
    showNoWebGL(doc, { detail: 'no WebGL 2 context' });
    return failedHook('no WebGL 2');
  }
  mark('probe');

  const sceneQuality = readSceneQuality(win);
  const quality = sceneQuality.quality;
  const cleanups: Array<() => void> = [];
  let engine: ResilientEngine | null = null;
  let store: MuonStore | null = null;
  let scene: DevSceneApi | null = null;
  let audio: AudioApi | null = null;
  let wiring: Wiring | null = null;
  let router: Router | null = null;

  const undo = (): void => {
    for (const cleanup of cleanups.splice(0).reverse()) {
      try {
        cleanup();
      } catch {
        // tearing down: nothing more to do about it
      }
    }
  };

  try {
    // the scene first: it is what can fail on a machine that only pretends to have WebGL 2
    mark('before-scene');
    scene = createScene(canvas, { quality, adapt: sceneQuality.adapt, phone: sceneQuality.phone });
    mark('scene');
    cleanups.push(() => scene?.dispose());
    audio = createAudio();
    cleanups.push(() => audio?.dispose());
    engine = createResilientEngine();
    cleanups.push(() => engine?.dispose());
    store = createStore({
      engine,
      levels: LEVELS,
      sites: SITES,
      // the daily hunt is today on the visitor's own calendar, and says so plainly
      daily: (isoDate) => ({ ...dailyLevel(isoDate), title: `Daily hunt: ${plainDay(isoDate)}` }),
      storage: openStorage(win),
      // a run survives a reload, Back and Forward in this tab (src/game/resume.ts)
      session: openSession(win),
      today: () => todayLocal(),
    });
    cleanups.push(() => store?.dispose());
    mark('store');
  } catch (error) {
    undo();
    // the scene says in plain words why it could not start, and keeps the technical part apart
    const plain = error instanceof SceneInitError ? plainText(error.message, 240) : undefined;
    const detail = plainText(error instanceof SceneInitError && error.detail ? error.detail : error, 300);
    showNoWebGL(doc, { detail, message: plain });
    return failedHook(plain ? `${plain} ${detail}`.trim() : detail);
  }

  const theScene = scene;
  const theStore = store;
  const theAudio = audio;
  const theEngine = engine;

  const hidden = signal(doc.hidden);
  const onVisibility = (): void => {
    hidden.value = doc.hidden;
  };
  doc.addEventListener('visibilitychange', onVisibility);
  cleanups.push(() => doc.removeEventListener('visibilitychange', onVisibility));

  // the result card waits for the stone to open, except with reduced motion: the chime follows it
  const calm = !!win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  wiring = wire({
    store: theStore, scene: theScene, audio: theAudio, titleSite: SITES.pyramid, hidden, cardDelayMs: calm ? 0 : REVEAL_MS,
  });
  cleanups.push(() => wiring?.dispose());

  cleanups.push(unlockOnGesture(theAudio, win));
  cleanups.push(installNotice(doc, win));

  // Screens are addresses: the page opens at the one in its address (a share link opens that lab),
  // and the Back button walks from a level to the campaign to the title.
  router = createRouter({ store: theStore, win: win as unknown as RouterWindow, notify: notifier(theStore, doc) });
  router.start();
  cleanups.push(() => router?.dispose());

  // while a dialog (How it works, the large radiographs, the tour) covers the scene it is not a Tab stop
  cleanups.push(trackModal(ui, (open) => theScene.setInteractive(!open)));

  const onResize = (): void => theScene.resize();
  win.addEventListener('resize', onResize);
  cleanups.push(() => win.removeEventListener('resize', onResize));

  // the guided tour drives the camera and the stone of the real scene, and plays its own sounds
  const tour = { scene: theScene, play: (sound: Sound) => theAudio.play(sound) };
  render(h(App, { store: theStore, onInsets: (insets) => theScene.setInsets(insets), tour }), ui);
  cleanups.push(() => render(null, ui));
  mark('ui');

  // the first-paint splash in index.html steps aside once there is a picture to show
  const ready = new Promise<void>((resolve) => {
    const started = Date.now();
    const timer = win.setInterval(() => {
      if (theScene.stats().frames > 0 || Date.now() - started > 8000) {
        win.clearInterval(timer);
        mark('frame');
        // With the first picture up, the scene builds every other site in the background, a slice at a
        // time, so that entering the cone or the mine later takes a few milliseconds, not fifty.
        try {
          theScene.prepare(Object.values(theStore.sites));
        } catch (error) {
          console.error('Muon Hunt: the sites could not be prepared ahead; they will be built when entered.', error);
        }
        const splash = doc.getElementById('boot');
        if (splash) {
          splash.classList.add('gone');
          win.setTimeout(() => splash.remove(), 650);
        }
        resolve();
      }
    }, 30);
    cleanups.push(() => win.clearInterval(timer));
  });

  return {
    store: theStore,
    scene: theScene,
    engine: theEngine,
    audio: theAudio,
    renderer: theScene.dev.renderer,
    quality,
    qualitySetting: sceneQuality.setting,
    ready,
    failed: null,
    wiring: () => wiring?.stats() ?? null,
    router: () => router?.path() ?? null,
    timings: readTimings,
    dispose: undo,
  };
}
