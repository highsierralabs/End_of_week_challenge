// The sound of one running app (plan T28): joins the host (host.ts) to the app's services. It
// feeds the chirp the wave history (feed.ts) and the clock, the bed its targets (ambient.ts),
// raises captions (captions.ts), starts on a gesture, follows the visitor's choices, and
// suspends when the tab is hidden or the sound is off. The views read `view`.
//
// The one thing to know before changing anything: there is one controller per `AppServices`
// object (`soundFor`), whoever asks first, the sound panel or the shell; it keeps running when a
// panel closes. No AudioContext exists before a gesture: `attach` only listens, and the context
// is made inside the gesture's own handler (or at once when the page has already had one and the
// sound is on). Volume and mute are the store's `sound` preferences (plan T13) when the services
// carry them, which the shell's services do; the two layer switches are remembered here.
import { computed, signal, type Signal } from '@preact/signals';
import { type GwObserver } from '../contracts/scene';
import { type SimSnapshot } from '../contracts/sim';
import { type AppServices, type Readable } from '../contracts/ui';
import { SIM_TIME_S } from '../contracts/units';
import { AmbientTracker } from './ambient';
import { Captioner } from './captions';
import { autostartAllowed, browserSoundEnv } from './env';
import { ChirpFeed } from './feed';
import { SoundHost, type SoundEnv } from './host';
import { type SoundStatus } from './protocol';

export interface SoundPrefsLike {
  readonly muted: boolean;
  /** 0 to 1. */
  readonly volume: number;
}

export type SoundState = 'off' | 'ready' | 'starting' | 'on' | 'unavailable';

export interface SoundView {
  /** off: switched off (or, in an automated browser, not yet switched on); ready: on, waiting for the visitor's first click or key; on: playing. */
  readonly state: SoundState;
  readonly reason: string;
  readonly muted: boolean;
  readonly volume: number;
  readonly chirp: boolean;
  readonly ambient: boolean;
  /** The engine's last report, or null before one. */
  readonly status: SoundStatus | null;
  /** The warp asked for, to say whether a pitch is true. */
  readonly warp: number;
}

export interface SoundController {
  readonly view: Readable<SoundView>;
  /** The switch's position: true while sound is on, starting, or on and waiting for the first click or key (`view`'s state says which). */
  readonly on: Readable<boolean>;
  /** The engine's last report (about ten a second while running), or null before one. */
  readonly status: Readable<SoundStatus | null>;
  /**
   * The pitch shift applied to the chirp now, as a factor (2^shift: 128 means raised 2^7 times,
   * 1 unshifted); null while no chirp is sounding (sound off, paused, no wave yet). For words,
   * `shiftPhrase(status.shift, warp)` in captions.ts.
   */
  readonly shiftFactor: Readable<number | null>;
  /** Switch sound on or off; on starts it (call from the gesture's handler). */
  setOn(on: boolean): void;
  setVolume(volume: number): void;
  setLayers(layers: { readonly chirp?: boolean; readonly ambient?: boolean }): void;
  /** The sound as it leaves the output gain, for a clip (plan T32); null while no sound is running. */
  recordStream(): MediaStream | null;
  dispose(): void;
}

/** What the controller needs from the page besides the services; tests pass fakes. */
export interface SoundPage {
  readonly env: SoundEnv;
  readonly autostart: boolean;
  /** True when the page has had a gesture already (sticky activation). */
  hasBeenActive(): boolean;
  /** Listen for the visitor's gestures and the page being hidden or shown. Returns the unsubscribe. */
  listen(onGesture: () => void, onVisibility: (hidden: boolean) => void): () => void;
  /** Wall seconds, for captions and smoothing. */
  now(): number;
  storage: { get(): string | null; set(text: string): void };
}

const LAYERS_KEY = 'ergosphere.sound.v1';
/** Seconds the sound stays muted before the context is suspended to spare the CPU. */
const SUSPEND_AFTER_S = 1.5;
/** Seconds between the gain reaching zero for a hidden tab and the context's suspension. */
const HIDE_SUSPEND_S = 0.05;
/** Seconds after a remnant during which the loudness reference stays held (the ringdown). */
const HOLD_AFTER_S = 3;
/** Ambient targets go to the worklet at most this often, seconds. */
const AMBIENT_EVERY_S = 0.1;

/** The output gain for a volume: low by default (0.7 gives about 0.25). */
export function volumeGain(volume: number): number {
  const v = Number.isFinite(volume) ? Math.min(Math.max(volume, 0), 1) : 0;
  return 0.5 * v * v;
}

export function browserPage(): SoundPage {
  const nav = typeof navigator !== 'undefined' ? navigator : null;
  return {
    env: browserSoundEnv(),
    autostart: autostartAllowed(typeof location !== 'undefined' ? location.search : '', nav?.webdriver === true),
    hasBeenActive: () => (nav as unknown as { userActivation?: { hasBeenActive?: boolean } } | null)?.userActivation?.hasBeenActive === true,
    listen(onGesture, onVisibility) {
      const opts = { capture: true, passive: true } as const;
      const vis = (): void => onVisibility(document.hidden);
      window.addEventListener('pointerdown', onGesture, opts);
      window.addEventListener('keydown', onGesture, opts);
      document.addEventListener('visibilitychange', vis);
      return () => {
        window.removeEventListener('pointerdown', onGesture, opts);
        window.removeEventListener('keydown', onGesture, opts);
        document.removeEventListener('visibilitychange', vis);
      };
    },
    now: () => performance.now() / 1000,
    storage: {
      get() {
        try {
          return localStorage.getItem(LAYERS_KEY);
        } catch {
          return null;
        }
      },
      set(text) {
        try {
          localStorage.setItem(LAYERS_KEY, text);
        } catch {
          // Storage refused: the choice lasts for this visit.
        }
      },
    },
  };
}

interface PrefsSource {
  readonly sound?: Readable<SoundPrefsLike>;
  setSound?(patch: Partial<SoundPrefsLike>): void;
}

function readLayers(text: string | null): { chirp: boolean; ambient: boolean } {
  try {
    const o = JSON.parse(text ?? '') as { chirp?: unknown; ambient?: unknown };
    return { chirp: o.chirp !== false, ambient: o.ambient !== false };
  } catch {
    return { chirp: true, ambient: true };
  }
}

const controllers = new WeakMap<object, SoundController>();

/** The sound of this app, made on first use. */
export function soundFor(app: AppServices, page?: SoundPage): SoundController {
  let c = controllers.get(app);
  if (!c) {
    c = createSoundController(app, page ?? browserPage());
    controllers.set(app, c);
  }
  return c;
}

export function createSoundController(app: AppServices, page: SoundPage): SoundController {
  const host = new SoundHost(page.env);
  const feed = new ChirpFeed();
  const ambient = new AmbientTracker();
  const captions = new Captioner();
  const store = app as unknown as PrefsSource;
  const localPrefs = signal<SoundPrefsLike>({ muted: false, volume: 0.7 });
  const prefsOf = (): SoundPrefsLike => store.sound?.peek() ?? localPrefs.peek();
  let layers = readLayers(page.storage.get());
  let status: SoundStatus | null = null;
  let hidden = false;
  let lastT = Number.NaN;
  let lastRemnantWall = -1e9;
  let lastAmbient = -1e9;
  let rate = 0;
  let suspendTimer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  /** Set when the visitor turns sound on with the switch: then it starts whatever `autostart` says. */
  let asked = false;
  const stateOf = (): SoundState => {
    const p = prefsOf();
    if (host.state === 'failed') return 'unavailable';
    if (p.muted) return 'off';
    if (host.state === 'running') return 'on';
    if (host.state === 'starting') return 'starting';
    // Without autostart (an automated browser) nothing starts until the switch is pressed.
    return page.autostart || asked ? 'ready' : 'off';
  };
  const viewOf = (): SoundView => {
    const p = prefsOf();
    return { state: stateOf(), reason: host.error, muted: p.muted, volume: p.volume, chirp: layers.chirp, ambient: layers.ambient, status, warp: app.time.peek().warp };
  };
  const view: Signal<SoundView> = signal(viewOf());
  const refresh = (): void => {
    view.value = viewOf();
  };
  const on = computed(() => {
    const st = view.value.state;
    return st === 'on' || st === 'starting' || st === 'ready';
  });
  const statusOut = computed(() => view.value.status);
  const shiftFactor = computed(() => {
    const v = view.value;
    const s = v.status;
    return v.state === 'on' && s && s.state === 'playing' && s.heardHz > 0 ? Math.pow(2, s.shift) : null;
  });

  const say = (text: string | null): void => {
    if (text && layers.chirp && stateOf() === 'on') app.caption(text);
  };

  const sendMix = (): void => host.post({ type: 'mix', chirp: layers.chirp, ambient: layers.ambient, level: 1 });

  /** Output level and whether the context should run, from the preferences and the page. */
  const applyOutput = (): void => {
    const p = prefsOf();
    const audible = !p.muted && !hidden;
    host.setOutput(audible ? volumeGain(p.volume) : 0);
    if (suspendTimer !== null) {
      clearTimeout(suspendTimer);
      suspendTimer = null;
    }
    // The gain is already heading to zero; the context is suspended once it is there, so neither
    // the suspension nor the resume makes an edge (a resume ramps the gain up from zero).
    if (audible) void host.resume();
    else suspendTimer = setTimeout(() => {
      suspendTimer = null;
      if (prefsOf().muted || hidden) void host.suspend();
    }, (hidden ? HIDE_SUSPEND_S : SUSPEND_AFTER_S) * 1000);
    refresh();
  };

  const start = (): void => {
    if (disposed || prefsOf().muted || host.state === 'running' || host.state === 'starting' || host.state === 'failed') return;
    feed.restart();
    ambient.reset();
    void host.start();
    refresh();
  };

  let wasRunning = false;
  host.onState(() => {
    // Also called when the context is suspended or resumed: only the start itself sets things up.
    const running = host.state === 'running';
    if (running && !wasRunning) {
      sendMix();
      feed.restart();
      applyOutput();
      const snap = app.snapshot.peek();
      if (snap) onSnapshot(snap);
      app.caption(captions.started(layers.chirp, layers.ambient));
    }
    wasRunning = running;
    refresh();
  });

  host.onStatus((s) => {
    status = s;
    say(captions.status(s, app.time.peek().warp, page.now()));
    refresh();
  });

  const onSnapshot = (snap: SimSnapshot | null): void => {
    if (host.state !== 'running' || !snap) return;
    // A step back in time, or a new scene: the wave is a different one.
    if (snap.t < lastT) {
      feed.restart();
      ambient.reset();
      captions.reset();
    }
    const merger = snap.extras['merger'] as { active?: readonly unknown[]; jump?: unknown } | undefined;
    if (merger && merger.jump) feed.restart();
    lastT = snap.t;
    const observer: GwObserver = app.observer.peek();
    const msg = feed.update(app.gw.peek(), observer);
    if (msg) host.post(msg);
    // The clock: the warp the simulation achieves, smoothed; exactly the warp asked for when close to it.
    const time = app.time.peek();
    const achieved = Number.isFinite(snap.warpAchieved) && snap.warpAchieved > 0 ? snap.warpAchieved : time.warp;
    rate = rate > 0 ? Math.exp(Math.log(rate) + 0.15 * (Math.log(achieved) - Math.log(rate))) : achieved;
    const used = time.paused ? 0 : Math.abs(rate / time.warp - 1) < 0.03 ? time.warp : rate;
    const now = page.now();
    const holding = (Array.isArray(merger?.active) && merger.active.length > 0) || now - lastRemnantWall < HOLD_AFTER_S;
    host.post({ type: 'clock', rate: used / SIM_TIME_S, hold: holding });
    if (now - lastAmbient >= AMBIENT_EVERY_S) {
      lastAmbient = now;
      const a = ambient.update(snap);
      host.post({ type: 'ambient', ...a });
    }
  };

  const unsubs: (() => void)[] = [];
  unsubs.push(app.snapshot.subscribe((s) => onSnapshot(s)));
  unsubs.push(app.onEvent((ev) => {
    if (ev.type === 'remnant') {
      lastRemnantWall = page.now();
      say(captions.remnant());
    } else if (ev.type === 'merger-start') {
      const merger = app.snapshot.peek()?.extras['merger'] as { active?: readonly { tPeak?: number }[] } | undefined;
      const tPeak = merger?.active?.[0]?.tPeak;
      const warp = app.time.peek().warp;
      if (typeof tPeak === 'number' && warp > 0) say(captions.mergerStart(((tPeak - ev.t) * SIM_TIME_S) / warp));
    }
  }));
  if (store.sound) {
    unsubs.push(store.sound.subscribe(() => {
      if (host.state === 'running' || host.state === 'starting') applyOutput();
      else refresh();
    }));
  }
  unsubs.push(app.time.subscribe(() => refresh()));
  unsubs.push(page.listen(
    () => {
      if (page.autostart) start();
      else if (host.state === 'running') void host.resume();
    },
    (h) => {
      hidden = h;
      if (host.state === 'running') applyOutput();
    },
  ));
  if (page.autostart && page.hasBeenActive()) start();

  const setPrefs = (patch: Partial<SoundPrefsLike>): void => {
    if (store.setSound) store.setSound(patch);
    else localPrefs.value = { ...localPrefs.peek(), ...patch };
  };

  return {
    view,
    on,
    status: statusOut,
    shiftFactor,
    setOn(next) {
      setPrefs({ muted: !next });
      if (next) {
        asked = true;
        if (host.state === 'running') applyOutput();
        else start();
      } else applyOutput();
      refresh();
    },
    setVolume(volume) {
      setPrefs({ volume: Math.min(Math.max(volume, 0), 1) });
      if (host.state === 'running') applyOutput();
      refresh();
    },
    recordStream() {
      return host.stream();
    },
    setLayers(next) {
      layers = { chirp: next.chirp ?? layers.chirp, ambient: next.ambient ?? layers.ambient };
      page.storage.set(JSON.stringify(layers));
      sendMix();
      refresh();
    },
    dispose() {
      disposed = true;
      for (const u of unsubs) u();
      if (suspendTimer !== null) clearTimeout(suspendTimer);
      void host.dispose();
    },
  };
}
