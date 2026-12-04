// The boot: makes the graphics kit, the simulation client, the store, the camera and the
// pipeline, joins them with the frame loop, loads the first scene and returns what the shell's
// views need (plan T14, architecture.md section 4).
//
// The one thing to know before changing anything: the order of the steps is the contract
// between five modules, each of which wrote down what it needs (plans T06, T08, T11, T13, T05).
// The listeners on the store (`onLoad`) are attached before any scene is loaded, or the first
// scene would get no camera. The pipeline is the only caller of the kit's frame timer and the
// only writer of the canvas's size. The camera is the only listener on the canvas: clicks come
// from its `onTap`, tools go to its `setTool`. And nothing here may fail because a layer, a
// panel or a system is missing or broken: the registry's lists are taken as they are, and
// whatever is switched off is named to the visitor once.
import { computed, effect, signal, type Signal } from '@preact/signals';
import { type HookParts, isPoseLike } from './hook';
import { TIER_BUDGET, QUALITY_TIERS, type CameraState, type QualityTier } from '../contracts/render';
import { type SimSnapshot } from '../contracts/sim';
import { type AppServices, type Tool } from '../contracts/ui';
import { SIM_TIME_S, UNITS } from '../contracts/units';
import { createCameraController, poseLookingAt } from '../camera/index';
import { GfxError, createGfx, explainTier, readDevice, type Gfx, type TierPick } from '../gfx/index';
import { layers } from '../registry/layers';
import { notes } from '../registry/notes';
import { panels } from '../registry/panels';
import { scenarios } from '../registry/scenarios';
import { systems } from '../registry/systems';
import { rigs, tools } from '../registry/tools';
import { labelAnchors, type LabelAnchor } from '../render/overlays/anchors';
import { DIAGRAM_NOTE_ID, diagramOverlaysOn, overlayOptions } from '../render/overlays/layer';
import { chooseFrame, createFrame, createPipeline, runPipelineSelfTest } from '../render/pipeline/index';
import { postControls, runPostSelfTest } from '../render/post/index';
import { loadSky, type Sky } from '../render/sky/index';
import { createSimClient } from '../sim/core/client';
import { createStore, type TierChoice } from '../state/index';
import { dismissToast, toast } from '../ui/kit/Toast';
import { formatNumber } from '../ui/kit/quantity-core';
import { requestNote } from '../ui/notes/request';
import { initialLayout, isNarrow, reduceLayout, savedLayout, type LayoutState } from '../ui/shell/layout';
import { type BootState, type Fault, type HudInfo, type ShellContext, type ShellDialog } from './context';
import { eventLine, layerLine } from './events';
import { firstScenarioId, pullBackFor } from './firstView';
import { createLabelLayer } from './labels';
import { createLoop, runLoop } from './loop';
import { pickBody, placeLabels, type PlacedLabel } from './pick';
import { browserPrefStorage, readPrefs, writePrefs, type ShellPrefs } from './prefs';

/** How long a caption stays, milliseconds. */
const CAPTION_MS = 7000;
/** The boot waits this long for the star map before drawing without it, milliseconds. */
const SKY_WAIT_MS = 6000;
/** Frames between two looks at which body the camera follows. */
const FOCUS_EVERY = 12;

export class BootError extends Error {}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const describe = (e: unknown): string => (e instanceof Error ? e.message : String(e));

function forcedTier(search: string): QualityTier | null {
  const asked = new URLSearchParams(search).get('tier');
  return asked !== null && (QUALITY_TIERS as readonly string[]).includes(asked) ? (asked as QualityTier) : null;
}

export interface BootResult {
  readonly shell: ShellContext;
  readonly hookParts: HookParts;
  /** Resolves when the first frame of the first scene is on screen. */
  readonly firstFrame: Promise<void>;
}

/**
 * Bring the app up on `canvas`. `status` is told what is going on; the caller shows it. Throws
 * `BootError` with a sentence for the visitor when the app cannot run here.
 */
export async function boot(canvas: HTMLCanvasElement, status: Signal<BootState>, onWebgl2: (present: boolean) => void): Promise<BootResult> {
  // --- Graphics -------------------------------------------------------------------------------
  let gfx: Gfx;
  try {
    gfx = createGfx(canvas);
  } catch (e) {
    onWebgl2(false);
    throw new BootError(e instanceof GfxError ? 'This browser or device has no WebGL2, which Ergosphere needs to draw a black hole. A current Chrome, Edge or Firefox on a device with a working graphics driver will show it.' : describe(e));
  }
  onWebgl2(true);

  // --- Preferences and the world --------------------------------------------------------------
  const storage = browserPrefStorage();
  const startPrefs = readPrefs(storage);
  const prefs = signal<ShellPrefs>(startPrefs);
  const client = createSimClient({ cell: signal });
  const store = createStore(client, { formatNumber: (value, digits) => formatNumber(value, digits) });

  const device = readDevice();
  const forced = forcedTier(location.search);
  const pickFor = (choice: TierChoice): TierPick => explainTier(gfx.caps, device.screen, device.pointer, forced ?? (choice === 'auto' ? null : choice));
  const tier = signal<TierPick>(pickFor(store.tier.peek()));

  const motionQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const reducedMotion = (): boolean => prefs.peek().reducedMotion || (motionQuery?.matches ?? false);
  const camera = createCameraController(canvas, { snapshot: store.snapshot, reducedMotion });

  // --- The picture ----------------------------------------------------------------------------
  const disabledLayers: string[] = [];
  const pipeline = createPipeline(gfx, layers, {
    tier: tier.peek().tier,
    onLayerError: (id, error) => {
      if (!disabledLayers.includes(id)) disabledLayers.push(id);
      toast(layerLine(id, error), { tone: 'danger', timeout: 0 });
    },
  });
  const post = postControls(gfx);

  const sizeToBox = (): void => {
    if (canvas.clientWidth > 0 && canvas.clientHeight > 0) pipeline.resize(canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio);
  };
  new ResizeObserver(sizeToBox).observe(canvas);
  sizeToBox();

  let sky: Sky | null = null;
  let skyCube = 0;
  const fetchSky = async (): Promise<void> => {
    const want = TIER_BUDGET[tier.peek().tier].skyCube;
    if (sky !== null && skyCube === want) return;
    try {
      const next = await loadSky(gfx, TIER_BUDGET[tier.peek().tier]);
      const old = sky;
      sky = next;
      skyCube = want;
      // The `Sky` object itself, never a copy: its texture handle changes after a restored context (plan T05).
      pipeline.setSky(next);
      old?.dispose();
    } catch (e) {
      toast(`The star map could not be loaded, so the sky is black: ${describe(e)}`, { tone: 'danger', timeout: 0 });
    }
  };
  const skyReady = fetchSky();

  let lostToast = 0;
  gfx.onLost(() => {
    lostToast = toast('The graphics driver dropped the picture. It will come back by itself if it can.', { tone: 'danger', timeout: 0 });
  });
  gfx.onRestore(() => {
    dismissToast(lostToast);
    post.resetExposure();
  });

  status.value = { stage: 'compiling', progress: 0, message: 'Compiling shaders' };
  const failures = await pipeline.compile((done, total) => {
    status.value = { stage: 'compiling', progress: total > 0 ? done / total : null, message: 'Compiling shaders' };
  });
  for (const failure of failures) {
    toast(`A shader of the picture ("${failure.program}") did not compile on this GPU; what it draws is off.`, { tone: 'danger', timeout: 0 });
  }

  // --- The shell's own state ------------------------------------------------------------------
  const narrowQuery = typeof matchMedia === 'function' ? matchMedia('(max-width: 899px)') : null;
  const narrow = signal(narrowQuery ? narrowQuery.matches : isNarrow(window.innerWidth));
  narrowQuery?.addEventListener('change', () => { narrow.value = narrowQuery.matches; });

  const layout = signal<LayoutState>(initialLayout(panels, !startPrefs.visited, startPrefs.panels));
  const caption = signal('');
  const fault = signal<Fault | null>(null);
  const activeTool = signal<string | null>(null);
  const dialog = signal<ShellDialog>(null);
  const shareLink = signal<ShellContext['shareLink']['value']>(null);

  const setPrefs = (patch: Partial<ShellPrefs>): void => {
    prefs.value = { ...prefs.peek(), ...patch };
    writePrefs(storage, prefs.peek());
  };
  const panel: ShellContext['panel'] = (action) => {
    layout.value = reduceLayout(layout.peek(), action, panels, narrow.peek());
    setPrefs({ panels: savedLayout(layout.peek()) });
  };
  setPrefs({ visited: true });

  let captionTimer: ReturnType<typeof setTimeout> | null = null;
  const say = (text: string): void => {
    caption.value = text;
    if (captionTimer !== null) clearTimeout(captionTimer);
    captionTimer = setTimeout(() => { caption.value = ''; }, CAPTION_MS);
  };

  const features = new Set<string>([...systems.map((s) => s.id), ...panels.map((p) => p.id), ...tools.map((t) => t.id), ...layers.map((l) => l.id), ...rigs.map((r) => r.id)]);
  const noteIds = new Set(notes.map((n) => n.id));

  // The store, spread, so its extras (the scene's name, files, links) ride along for the editor (plan T15).
  const app: AppServices = {
    ...store,
    camera,
    openNote(id) {
      requestNote(id);
      panel({ type: 'open', id: 'notes' });
    },
    caption: say,
    has: (featureId) => features.has(featureId),
  };

  // --- Tools ----------------------------------------------------------------------------------
  let tool: Tool | null = null;
  const setTool = (id: string | null): void => {
    if (tool) {
      camera.setTool(null);
      tool.cancel();
      tool.dispose();
      tool = null;
    }
    const def = id === null ? undefined : tools.find((t) => t.id === id);
    if (def) {
      try {
        tool = def.create(app);
        camera.setTool(tool);
      } catch (e) {
        tool = null;
        toast(`The ${def.title} tool could not start: ${describe(e)}`, { tone: 'danger' });
      }
    }
    activeTool.value = tool ? def!.id : null;
    canvas.classList.toggle('eg-view--tool', tool !== null);
  };

  // --- Scenes, the camera and the frame of reference ------------------------------------------
  const names = new Map<string, string>();
  let namesRev = -1;
  let focusId: string | null = null;
  const setFocus = (id: string | null): void => {
    if (id === focusId) return;
    focusId = id;
    pipeline.setFocus(id);
  };

  store.onLoad((scene, reason) => {
    loop.expectAnswer();
    if (reason !== 'undo' && reason !== 'redo') {
      camera.placeFor(scene);
      if (reason === 'scenario') {
        // A scenario's view is composed for a wide picture; stand back in a tall window.
        const pull = pullBackFor(canvas.clientHeight > 0 ? canvas.clientWidth / canvas.clientHeight : 1);
        if (pull > 1) {
          const pose = camera.pose();
          camera.applyPose({ ...pose, distance: pose.distance * pull });
        }
      }
      names.clear();
      namesRev = -1;
    }
    setFocus(camera.pose().target ?? scene.focus);
    post.resetExposure();
  });
  store.setCameraSource(() => {
    const pose = camera.pose();
    return { camera: pose, focus: pose.target ?? store.loaded.peek().focus };
  });

  store.onEvent((event) => {
    const line = eventLine(event, (id) => names.get(id) ?? null);
    if (!line) return;
    if (line.kind === 'caption') say(line.text);
    else toast(line.text, { tone: 'danger', timeout: line.kind === 'notice' ? 0 : undefined });
  });

  effect(() => {
    // Before the first scene is in, the page keeps the title of index.html.
    const scene = store.loaded.value;
    if (scene.bodies.length > 0) document.title = `${scene.name} - Ergosphere`;
  });
  effect(() => pipeline.setSelection(store.selection.value));
  effect(() => pipeline.setGw(store.gw.value));
  effect(() => {
    // The grid's rings fall on round numbers of the visitor's length unit when they chose one (plan T16).
    const id = store.units.value.length;
    overlayOptions.gridUnit = UNITS.find((u) => u.dimension === 'length' && u.id === id)?.sim ?? null;
  });
  effect(() => {
    const next = pickFor(store.tier.value);
    if (next.tier === tier.peek().tier && next.reason === tier.peek().reason) return;
    tier.value = next;
    pipeline.setTier(next.tier);
    sizeToBox();
    void fetchSky();
  });
  effect(() => {
    if (prefs.value.reducedMotion) document.documentElement.dataset.reducedMotion = 'true';
    else delete document.documentElement.dataset.reducedMotion;
  });

  // --- Names beside the bodies, and clicks on them --------------------------------------------
  const labels = createLabelLayer();
  const anchors: LabelAnchor[] = [];
  const placed: PlacedLabel[] = [];
  const frameOfReference = createFrame();
  let lastCamera: CameraState | null = null;
  let lastSnapshot: SimSnapshot | null = null;
  let labelsShown = false;

  const findAnchors = (snapshot: SimSnapshot, cam: CameraState): LabelAnchor[] => {
    const width = gfx.gl.drawingBufferWidth;
    const height = gfx.gl.drawingBufferHeight;
    chooseFrame(snapshot, cam, focusId, height > 0 ? width / height : 1, frameOfReference);
    return labelAnchors(snapshot, cam, frameOfReference, width, height, anchors);
  };
  const pixelRatio = (): number => (canvas.clientWidth > 0 ? gfx.gl.drawingBufferWidth / canvas.clientWidth : 1);

  camera.onTap((tap) => {
    if (tap.button > 0 || !lastSnapshot || !lastCamera) return;
    const id = pickBody(findAnchors(lastSnapshot, lastCamera), tap.x, tap.y, canvas.clientWidth, canvas.clientHeight, pixelRatio(), tap.pointerType === 'touch');
    if (tap.double) {
      if (id === null) return;
      store.select(id);
      camera.focus(id);
      setFocus(id);
    } else {
      store.select(id);
    }
  });

  // --- The frame loop -------------------------------------------------------------------------
  let sinceFocus = 0;
  const loop = createLoop({
    targetTime: (dt) => store.targetTime(dt),
    send: (command) => client.send(command),
    snapshot: () => client.snapshot.peek(),
    budgetMs: () => TIER_BUDGET[tier.peek().tier].workerMs,
    updateCamera: (dt, snapshot) => camera.update(dt, snapshot),
    render: (snapshot, cam, dt) => pipeline.render(snapshot, cam, store.view.peek(), dt),
    onSnapshot(snapshot) {
      if (snapshot.rev !== namesRev) {
        namesRev = snapshot.rev;
        for (const m of snapshot.meta) names.set(m.id, m.name);
      }
    },
    afterFrame(snapshot, cam) {
      lastSnapshot = snapshot;
      lastCamera = cam;
      if (++sinceFocus >= FOCUS_EVERY) {
        sinceFocus = 0;
        setFocus(camera.pose().target ?? store.loaded.peek().focus);
      }
      if (store.view.peek().overlays.labels) {
        const ratio = pixelRatio();
        labels.show(placeLabels(findAnchors(snapshot, cam), store.selection.peek(), canvas.clientWidth, canvas.clientHeight, ratio, placed));
        labelsShown = true;
      } else if (labelsShown) {
        labels.clear();
        labelsShown = false;
      }
    },
  });

  const runner = runLoop(
    loop,
    {
      requestFrame: (fn) => requestAnimationFrame(fn),
      cancelFrame: (handle) => cancelAnimationFrame(handle),
      hidden: () => document.hidden,
      onVisibility(fn) {
        document.addEventListener('visibilitychange', fn);
        return () => document.removeEventListener('visibilitychange', fn);
      },
    },
    (error, fatal) => {
      console.error(error);
      if (fatal) fault.value = { text: `The picture stopped after an error: ${describe(error)}`, stopped: true };
    },
    () => { void store.saveSession(); },
  );
  window.addEventListener('pagehide', () => { void store.saveSession(); });

  const reportFault = (what: unknown): void => {
    if (fault.peek() === null) fault.value = { text: `Something went wrong: ${describe(what)}`, stopped: false };
  };
  window.addEventListener('error', (ev) => reportFault(ev.error ?? ev.message));
  window.addEventListener('unhandledrejection', (ev) => reportFault(ev.reason));

  // --- The first scene ------------------------------------------------------------------------
  status.value = { stage: 'loading', progress: null, message: 'Loading the stars' };
  await Promise.race([skyReady, sleep(SKY_WAIT_MS)]);
  status.value = { stage: 'loading', progress: null, message: 'Starting the simulation' };

  const openFirst = (): void => {
    const id = firstScenarioId(scenarios.filter((d) => d.needs.every((n) => features.has(n))));
    if (id !== null) store.openScenario(id);
  };
  const link = await store.loadFromLocation();
  if (link !== null && !link.ok) toast(`The link could not be opened: ${link.reason}`, { tone: 'danger', timeout: 0 });
  if (link !== null && link.ok && link.repairs.length > 0) toast(`The linked scene was repaired on the way in: ${link.repairs[0]}`, { timeout: 10_000 });
  if (link === null || !link.ok) {
    if (!store.loadLastSession()) openFirst();
  }

  runner.start();
  const firstFrame = (async (): Promise<void> => {
    let stop = (): void => {};
    const failed = new Promise<never>((_, reject) => {
      stop = client.mode.subscribe((mode) => {
        if (mode === 'failed') reject(new BootError('The simulation could not start in this browser.'));
      });
    });
    try {
      await Promise.race([loop.afterAnswer(), failed]);
    } finally {
      stop();
    }
  })();

  // --- What the views and the test hook get ---------------------------------------------------
  const selfTest: HookParts['selfTest'] = async () => {
    const out = [...(await runPipelineSelfTest(gfx)), ...(await runPostSelfTest(gfx))];
    const kerr = await import('../physics/kerr/selftest');
    const report = await kerr.runKerrSelfTest(gfx);
    out.push({ name: 'kerr', cases: report.count, worstError: report.worst.error, tolerance: kerr.KERR_SELF_TEST_TOLERANCE, pass: report.pass });
    return out;
  };

  const hud = (): HudInfo => {
    const s = pipeline.stats();
    const snapshot = client.snapshot.peek();
    const mean = loop.stats.meanDt;
    return {
      fps: mean > 0 ? 1 / mean : 0,
      frameMs: mean * 1000,
      gpuMs: s.gpuMs,
      tier: s.tier,
      canvas: `${s.width} x ${s.height} at ${s.pixelRatio.toFixed(2)}`,
      lens: `${s.lensWidth} x ${s.lensHeight} (${s.lensScale.toFixed(2)})`,
      steps: s.maxSteps,
      bodies: snapshot?.n ?? 0,
      sim: client.mode.peek(),
      limiter: snapshot?.limiter ?? 'none',
      integratorSteps: snapshot?.diag.steps ?? 0,
    };
  };

  const shell: ShellContext = {
    app,
    store,
    camera,
    panels,
    tools,
    layout,
    narrow,
    prefs,
    caption,
    fault,
    tier,
    tierForced: forced !== null,
    gpu: { renderer: gfx.caps.renderer, notes: gfx.caps.notes },
    simMode: client.mode,
    activeTool,
    dialog,
    shareLink,
    diagram: computed(() => diagramOverlaysOn(store.view.value)),
    diagramNote: noteIds.has(DIAGRAM_NOTE_ID) ? DIAGRAM_NOTE_ID : null,
    panel,
    setPrefs,
    setTool,
    async share() {
      try {
        const made = await store.shareLink();
        shareLink.value = made;
        try {
          await navigator.clipboard.writeText(made.url);
          toast(made.tooLong ? `Link copied. It is long (${made.length} characters) and some apps cut long links: saving the scene as a file from the editor is safer.` : 'Link copied. Whoever opens it gets this scene as it is now.', { tone: 'ok' });
        } catch {
          // No clipboard here (an insecure page, a refused permission): show the link to copy by hand.
          dialog.value = 'share';
        }
      } catch (e) {
        toast(`A link could not be made: ${describe(e)}`, { tone: 'danger' });
      }
    },
    focusSelection() {
      const id = store.selection.peek();
      if (id === null) return;
      camera.focus(id);
      setFocus(id);
    },
    retry() {
      fault.value = null;
      runner.start();
    },
    hud,
    setLabelHost: (el) => labels.attach(el),
  };

  const hookParts: HookParts = {
    tier: () => tier.peek().tier,
    time: () => client.snapshot.peek()?.t ?? 0,
    bodies: () => client.snapshot.peek()?.n ?? 0,
    scenario: () => store.scenario.peek(),
    disabled() {
      const fromWorker = client.snapshot.peek()?.extras.disabled;
      return [...disabledLayers, ...(Array.isArray(fromWorker) ? fromWorker.filter((x): x is string => typeof x === 'string') : [])];
    },
    open(id) {
      if (!scenarios.some((s) => s.id === id)) return false;
      store.openScenario(id);
      return true;
    },
    send: (command) => store.send(command),
    exportScene: () => store.exportScene(),
    selfTest,
    capture: (width, height) => pipeline.capture(width, height),
    settled: () => store.settled(),
    afterAnswer: () => loop.afterAnswer(),
    afterFrames: (count) => loop.afterFrames(count),
    probes: {
      stats: () => pipeline.stats(),
      loop: () => ({ ...loop.stats, awaiting: loop.awaiting }),
      time: () => ({ ...store.time.peek(), t: client.snapshot.peek()?.t ?? 0, seconds: (client.snapshot.peek()?.t ?? 0) * SIM_TIME_S, loadedT: store.loaded.peek().t }),
      diag: () => client.snapshot.peek()?.diag ?? null,
      pose(args) {
        if (isPoseLike(args)) camera.applyPose(args);
        return camera.pose();
      },
      lookAt(args) {
        const a = (typeof args === 'object' && args !== null ? args : {}) as Record<string, unknown>;
        const num = (x: unknown, fallback: number): number => (typeof x === 'number' && Number.isFinite(x) ? x : fallback);
        const now = camera.pose();
        const pose = poseLookingAt({
          target: typeof a.target === 'string' ? a.target : now.target,
          distance: num(a.distance, now.distance),
          azimuth: num(a.azimuth, 0),
          elevation: num(a.elevation, 0),
          fovY: num(a.fovY, now.fovY),
        });
        camera.applyPose(pose);
        return camera.pose();
      },
      anchors: () => (lastSnapshot && lastCamera ? findAnchors(lastSnapshot, lastCamera).map((a) => ({ ...a })) : []),
      layout: () => ({ ...layout.peek(), narrow: narrow.peek() }),
      features: () => [...features].sort(),
      tier(args) {
        if (args === 'auto' || (typeof args === 'string' && (QUALITY_TIERS as readonly string[]).includes(args))) store.setTier(args as TierChoice);
        return tier.peek();
      },
    },
  };

  return { shell, hookParts, firstFrame };
}
