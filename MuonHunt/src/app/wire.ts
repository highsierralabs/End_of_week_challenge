// The wiring between the store, the scene and the audio.
//
// The store is the one truth. Effects copy what it holds into the scene and the sound, and the
// scene's events go back as store actions. Nothing here keeps game state of its own beyond what
// the scene was last told (so it knows when a site really has to be rebuilt).
//
// Order matters in one place: `setSite` empties the scene (telescopes, sight lines, 3D picture,
// marker, opened stone), so every time it runs the rest is sent again, in `pushAll`.
import { effect, signal, untracked, type ReadonlySignal } from '@preact/signals';
import type { AudioApi, Body, GameStore, Peak, SceneApi, SceneEvent, SiteDef, Sound } from '../contracts';
import { REVEAL_MS } from '../ui/ResultCard';

/** The scene, with the members the app uses beyond the contract when it has them (src/render). */
export type WiredScene = SceneApi & { resetView?: (ms?: number) => Promise<void> };

export interface WireOptions {
  store: GameStore;
  scene: WiredScene;
  audio: AudioApi;
  /** the site drawn behind the title and the campaign list */
  titleSite: SiteDef;
  /** true while the page is hidden: the sound goes quiet (default: never) */
  hidden?: ReadonlySignal<boolean>;
  /** How long the result card waits for the stone to open, ms: the chime and the stars sound when
   *  the card appears. Default `REVEAL_MS`, the interface's own wait; pass 0 where it does not wait
   *  (reduced motion). */
  cardDelayMs?: number;
  /** run `fn` after `ms`; returns a cancel function (default: setTimeout) */
  later?: (fn: () => void, ms: number) => () => void;
}

export interface WireStats {
  /** how many times the scene was told to build a site */
  siteBuilds: number;
  /** how many times the camera was sent back to a site's opening view */
  homeFlights: number;
  /** reveals started, and how many of them have finished */
  reveals: number;
  revealsDone: number;
  /** muon-hit events turned into ticks */
  ticks: number;
  /** every sound asked for with `play`, in order (the last 60) */
  sounds: Sound[];
  /** exceptions caught in a wiring effect or handler */
  errors: number;
  lastError: string | null;
}

export interface Wiring {
  stats(): WireStats;
  dispose(): void;
}

/** The stars sound this long after the chime (the card shows its stars as it appears). */
export const STARS_AFTER_CHIME_MS = 700;
/** Never sooner than this after the dig's thud, even when the card does not wait (reduced motion). */
export const MIN_CHIME_MS = 400;
/** How long the camera takes to fly back to a site's opening view (ms). */
export const HOME_FLIGHT_MS = 900;
/** In the lab, how long the hidden bodies must stay unchanged before the scene shows them (ms). */
export const REVEAL_SETTLE_MS = 350;

const defaultLater = (fn: () => void, ms: number): (() => void) => {
  const id = setTimeout(fn, ms);
  return () => clearTimeout(id);
};

const peakKey = (peaks: Peak[]): string =>
  peaks.map((p) => `${p.detectorId}:${p.sign}:${p.sigma.toFixed(1)}:${p.u.toFixed(3)}:${p.v.toFixed(3)}`).join('|');

export function wire(options: WireOptions): Wiring {
  const { store, scene, audio, titleSite } = options;
  const hidden = options.hidden ?? signal(false);
  const later = options.later ?? defaultLater;
  const chimeAfterMs = Math.max(options.cardDelayMs ?? REVEAL_MS, MIN_CHIME_MS);

  const stats: WireStats = { siteBuilds: 0, homeFlights: 0, reveals: 0, revealsDone: 0, ticks: 0, sounds: [], errors: 0, lastError: null };
  const stops: Array<() => void> = [];
  const cancels = new Set<() => void>();
  let disposed = false;

  const fail = (where: string, error: unknown): void => {
    stats.errors++;
    stats.lastError = `${where}: ${error instanceof Error ? error.message : String(error)}`;
    console.error(`muonhunt wiring: ${stats.lastError}`, error);
  };
  /** an effect whose exceptions are caught and counted, so one bad frame never stops the others */
  const watch = (name: string, run: () => void): void => {
    stops.push(
      effect(() => {
        try {
          run();
        } catch (error) {
          fail(name, error);
        }
      }),
    );
  };

  const play = (sound: Sound): void => {
    stats.sounds.push(sound);
    if (stats.sounds.length > 60) stats.sounds.shift();
    audio.play(sound);
  };

  // ---- store -> scene -------------------------------------------------------------------------

  let sceneSite: SiteDef | null = null;
  let scenePads = '';
  let sceneMode: 'title' | 'play' | null = null;
  let sentPeaks: string | null = null;

  const syncDetectors = (): void => scene.setDetectors(store.placements.value, store.selected.value);
  const syncExposing = (): void => scene.setExposing(store.running.value);
  const syncPeaks = (force: boolean): void => {
    const peaks = store.exposure.value?.peaks ?? [];
    const show = store.view.value.showBeams;
    const key = `${show ? 1 : 0}#${peakKey(peaks)}`;
    if (!force && key === sentPeaks) return;
    sentPeaks = key;
    scene.setPeaks(peaks, show);
  };
  const syncRecon = (): void => {
    const picture = store.recon.value;
    const view = store.view.value;
    scene.setRecon(picture, { visible: view.showRecon && picture !== null, threshold: view.reconThreshold, slice: view.reconSlice });
  };
  const syncClaim = (): void => {
    const claim = store.claim.value;
    // The marker can be dragged until the answer is in, and not after: a submitted result locks it. A
    // finished expedition or challenge also stays locked after its result is put away (the stone is
    // open: `revealed`). In the lab `revealed` only means the hidden things are shown, and the marker is
    // free until an answer is submitted.
    const finished = store.screen.value !== 'lab' && store.revealed.value !== null;
    const open = store.result.value === null && !finished;
    scene.setClaim(claim ? { center: [...claim.center], radiusM: claim.radiusM, sign: claim.sign } : null, open);
  };
  // The stone opens on `revealed`. After a dig that happens at once. In the lab the bodies change
  // with every edit and every slider tick, and each reveal replays the opening sweep (and nudges
  // the camera: see the report on plan T04), so edits are settled first: only the last one in a
  // burst is shown, and the same bodies are never shown twice.
  let sentReveal: string | null = null;
  let cancelReveal: (() => void) | null = null;
  const showReveal = (bodies: Body[]): void => {
    stats.reveals++;
    scene.reveal([...bodies]).then(
      () => {
        stats.revealsDone++;
      },
      (error: unknown) => fail('reveal', error),
    );
  };
  const syncReveal = (force = false): void => {
    const bodies = store.revealed.value;
    const editing = store.screen.value === 'lab' && store.result.value === null;
    cancelReveal?.();
    cancelReveal = null;
    if (bodies === null) {
      sentReveal = null;
      void scene.reveal(null);
      return;
    }
    const key = JSON.stringify(bodies);
    if (!force && key === sentReveal) return;
    if (!editing) {
      sentReveal = key;
      showReveal(bodies);
      return;
    }
    const cancel = later(() => {
      cancels.delete(cancel);
      cancelReveal = null;
      sentReveal = key;
      showReveal(bodies);
    }, REVEAL_SETTLE_MS);
    cancelReveal = () => {
      cancel();
      cancels.delete(cancel);
    };
    cancels.add(cancel);
  };

  /** fly the camera back to the site's opening view: the scene's own `resetView`, else a flight to `site.view` */
  const goHome = (site: SiteDef): void => {
    stats.homeFlights++;
    const { target, distance, azimuthDeg, elevationDeg } = site.view;
    const flight = scene.resetView
      ? scene.resetView(HOME_FLIGHT_MS)
      : scene.flyTo({ target: [...target], distance, azimuthDeg, elevationDeg }, HOME_FLIGHT_MS);
    flight.catch((error: unknown) => fail('camera', error));
  };

  /** everything the scene forgets when a site is built */
  const pushAll = (): void => {
    syncDetectors();
    syncExposing();
    syncPeaks(true);
    syncRecon();
    syncClaim();
    syncReveal(true);
  };

  // The site and the mode. On the title and campaign screens there is no site: the title site
  // stands behind the menus, in title mode. In a level or the lab, the level's own site, with
  // only the level's pads open, in play mode.
  //
  // The order of the two calls decides how the camera moves. Into play: setSite first (it starts
  // from the title view of the new site), then setMode, which glides to the play view while the
  // stone turns from solid to glass. Into title: setMode first, so setSite starts at the title
  // view at once instead of swinging round from the play view. The first boot is "into title".
  watch('site', () => {
    const site = store.site.value;
    const pads = site ? (store.level.value?.pads ?? []) : [];
    untracked(() => {
      const target = site ?? titleSite;
      const mode = site ? 'play' : 'title';
      const key = mode === 'play' ? pads.join(',') : '';
      const rebuild = target !== sceneSite || (mode === 'play' && key !== scenePads);
      if (mode === 'title' && sceneMode !== 'title') {
        scene.setMode('title');
        sceneMode = 'title';
      }
      if (rebuild) {
        scene.setSite(target, mode === 'play' ? [...pads] : []);
        stats.siteBuilds++;
        sceneSite = target;
        scenePads = key;
      }
      const entering = mode === 'play' && sceneMode !== 'play';
      if (entering) {
        scene.setMode('play');
        sceneMode = 'play';
      }
      if (rebuild) pushAll();
      // another level on the same site with the same pads: nothing is rebuilt, so the camera, which
      // the visitor may have turned and zoomed, is sent back to the site's opening view
      else if (mode === 'play' && !entering && site) goHome(site);
    });
  });

  // Try again: the same level starts over (the store resets the attempt without changing the level
  // or the site), so only the counts going back to nothing says so. Send the camera home as well.
  let seen: { screen: string; level: unknown; site: unknown } | null = null;
  watch('restart', () => {
    const screen = store.screen.value;
    const level = store.level.value;
    const site = store.site.value;
    const exposure = store.exposure.value;
    untracked(() => {
      const unchanged = seen !== null && seen.screen === screen && seen.level === level && seen.site === site;
      seen = { screen, level, site };
      if (unchanged && exposure === null && site && (screen === 'level' || screen === 'lab')) goHome(site);
    });
  });

  watch('detectors', syncDetectors);
  watch('exposing', syncExposing);
  watch('peaks', () => syncPeaks(false));
  watch('recon', syncRecon);
  watch('claim', syncClaim);
  watch('reveal', syncReveal);

  // ---- scene -> store, audio ------------------------------------------------------------------

  const off = scene.on((event: SceneEvent) => {
    try {
      switch (event.type) {
        case 'pad':
          store.actions.addDetector(event.padId);
          break;
        case 'detector':
          store.actions.select(event.id);
          break;
        case 'claim-move':
          store.actions.updateClaim({ center: event.center });
          break;
        case 'muon-hit':
          stats.ticks++;
          audio.tick();
          break;
      }
    } catch (error) {
      fail(`scene event ${event.type}`, error);
    }
  });

  // ---- store -> sound -------------------------------------------------------------------------

  watch('mute', () => audio.setMuted(store.view.value.muted || hidden.value));
  watch('ambience', () => {
    const screen = store.screen.value;
    audio.ambience(screen === 'level' || screen === 'lab');
  });

  let placed = store.placements.peek().length;
  watch('place', () => {
    const count = store.placements.value.length;
    untracked(() => {
      if (count > placed) play('place');
      placed = count;
    });
  });

  let where = `${store.screen.peek()}:${store.level.peek()?.id ?? ''}`;
  watch('page', () => {
    const here = `${store.screen.value}:${store.level.value?.id ?? ''}`;
    untracked(() => {
      if (here !== where) play('page');
      where = here;
    });
  });

  let counting = false;
  watch('count', () => {
    const now = store.running.value;
    untracked(() => {
      if (now && !counting) play('click');
      counting = now;
    });
  });

  // The dig: a thud as the stone starts to open, then, when the result card appears, the chime or the
  // low double thud, then the stars.
  let cancelResult: (() => void) | null = null;
  const forget = (cancel: () => void): void => {
    cancels.add(cancel);
  };
  watch('result', () => {
    const result = store.result.value;
    untracked(() => {
      cancelResult?.();
      cancelResult = null;
      if (!result) return;
      play('dig');
      const timers = [
        later(() => play(result.correct ? 'find' : 'miss'), chimeAfterMs),
        ...(result.correct && result.stars > 0 ? [later(() => play('star'), chimeAfterMs + STARS_AFTER_CHIME_MS)] : []),
      ];
      cancelResult = () => {
        for (const cancel of timers) {
          cancel();
          cancels.delete(cancel);
        }
      };
      for (const cancel of timers) forget(cancel);
    });
  });

  return {
    stats: () => ({ ...stats, sounds: [...stats.sounds] }),
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const stop of stops) stop();
      off();
      for (const cancel of cancels) cancel();
      cancels.clear();
    },
  };
}
