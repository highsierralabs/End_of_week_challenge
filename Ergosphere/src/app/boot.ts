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
import { linkCapture } from '../capture/link';
import { GfxError, createGfx, explainTier, readDevice, type Gfx, type TierPick } from '../gfx/index';
import { setToolOverlayHost } from '../interact/overlay';
import { BLACKBODY_CHUNK, DISK_CHUNK, DISK_SELF_TEST } from '../physics/disk/disk.glsl';
import { diskSelfTest } from '../physics/disk/selftest';
import { registry } from '../registry/lazy';
import { layers } from '../registry/layers';
import { scenarios } from '../registry/scenarios';
import { type LensDebugView } from '../render/lens/constants';
import { lensDebugView, setLensDebugView } from '../render/lens/debug';
import { lensPreparing, onLensPreparing } from '../render/lens/prepare';
import { swarmPreparing } from '../render/swarm/engine';
import { linkGas } from '../render/gas/link';
import { labelAnchors, type LabelAnchor } from '../render/overlays/anchors';
import { DIAGRAM_NOTE_ID, diagramOverlaysOn, overlayOptions } from '../render/overlays/layer';
import { chooseFrame, createFrame, createPipeline, runPipelineSelfTest } from '../render/pipeline/index';
import { postControls, runPostSelfTest } from '../render/post/index';
import { STARS_FAINT_URL, fetchStars, loadSky, type Sky, type StarCatalog } from '../render/sky/index';
import { createSimClient } from '../sim/core/client';
import { isMergerExtra } from '../sim/systems/merger/wire';
import type { Fluid, TdeDriver, TdeExtra } from '../sph/index';
import { createStore, type TierChoice } from '../state/index';
import { dismissToast, toast } from '../ui/kit/Toast';
import { formatNumber } from '../ui/kit/quantity-core';
import { setPitchShift } from '../ui/gw/sound-link';
import { requestNote } from '../ui/notes/request';
import { FIRST_PANEL_ID, NARROW_QUERY, initialLayout, isNarrow, isOpen, reduceLayout, savedLayout, withoutPanel, type LayoutState } from '../ui/shell/layout';
import { afterFirstPicture, lazyPanelDef, lazyToolDef } from '../ui/shell/lazy';
import { requestInspector } from '../ui/editor/request';
import { EDITOR_PANEL_ID, GUIDE_PANELS, holeToEdit, isBuildScenario, sheetClearedByScene } from './guides';
import { type BootState, type Fault, type HudInfo, type ShellContext, type ShellDialog } from './context';
import { eventLine, layerLine } from './events';
import { FIRST_SCENARIO, firstScenarioId, firstViewPose, pullBackFor } from './firstView';
import { createLabelLayer } from './labels';
import { createLoop, runLoop } from './loop';
import { pickBody, placeLabels, type PlacedLabel } from './pick';
import { SWARM_PREPARING_TEXT, preparingCaption } from './preparing';
import { browserPrefStorage, readPrefs, writePrefs, type ShellPrefs } from './prefs';
import { nextRig, rigOffered, shipInScene, shipInSnapshot } from './rigs';

/** How long a caption stays, milliseconds. */
const CAPTION_MS = 7000;
/** The boot waits this long for the star map before drawing without it, milliseconds. */
const SKY_WAIT_MS = 6000;
/** Frames between two looks at which body the camera follows. */
const FOCUS_EVERY = 12;
/** Frames the camera waits for a new scene's first snapshot before it moves against what it has. */
const HOLD_FRAMES_MAX = 240;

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
  // V and I are the shell's (Rev 2): V must pass over the ship's rig while there is no ship (see rigs.ts).
  const camera = createCameraController(canvas, { snapshot: store.snapshot, reducedMotion, shortcuts: false });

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
  // Photos and clips (plan T32) reach the picture through this link; their panel loads later.
  linkCapture({ canvas, gfx, pipeline, post });
  // The gas (plan T22): a star a hole pulls apart becomes particles on the GPU. Rev 5 (backlog
  // D6): its code loads after the first picture, or before it when the scene being opened has a
  // star or a cloud. Until then the worker has not heard that a fluid exists and turns no star
  // into gas: it waits while the star is still on its way in (src/sim/systems/tde/system.ts).
  let fluid: Fluid | null = null;
  let tde: TdeDriver | null = null;
  let fluidFrameBudgetMs: (targetFps: number) => number = () => 0;
  let fluidLoad: Promise<void> | null = null;
  const loadFluid = (): Promise<void> => {
    fluidLoad ??= import('../sph/index').then(
      (m) => {
        const made = m.createFluid(gfx, TIER_BUDGET[tier.peek().tier]);
        fluid = made;
        // The gas's render layer (plan T23) draws from this fluid.
        linkGas(made);
        tde = m.createTdeDriver(made, (command) => client.send(command));
        fluidFrameBudgetMs = m.fluidFrameBudgetMs;
      },
      (e: unknown) => {
        fluidLoad = null;
        toast(`The gas simulation could not be loaded, so stars stay points: ${describe(e)}`, { tone: 'danger', timeout: 0 });
      },
    );
    return fluidLoad;
  };
  /** True while the gas sets the pace of time; the worker cannot know it, so the time bar is told here. */
  const fluidPacing = signal(false);
  // Rev 8 (backlog D4): the gas's programs are compiled, and their first draws made one per frame,
  // when the worker first asks for a star to become gas, not after every first picture and not for
  // every scene with a star (the Sun is one): on Direct3D 11 each first draw of a program writing
  // several attachments stalls the browser (gfx/warm.ts). Simulated time is held meanwhile, so the
  // star waits at the moment it is torn; the worker lists it in every snapshot until the gas
  // answers, so nothing is lost. The picture keeps moving and the caption says why.
  let fluidPrepared = false;
  let fluidHold = false;
  const prepareFluid = (made: Fluid): void => {
    if (!made.available || fluidPrepared || fluidHold) return;
    fluidHold = true;
    say('Preparing the gas simulation.');
    void made.prepare().finally(() => {
      fluidHold = false;
      fluidPrepared = true;
    });
  };
  const gasAsked = (snapshot: SimSnapshot): boolean => {
    const extra = snapshot.extras.tde as Partial<TdeExtra> | undefined;
    return Array.isArray(extra?.resolving) && extra.resolving.length > 0;
  };

  const sizeToBox = (): void => {
    if (canvas.clientWidth > 0 && canvas.clientHeight > 0) pipeline.resize(canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio);
  };
  new ResizeObserver(sizeToBox).observe(canvas);
  sizeToBox();

  let sky: Sky | null = null;
  let skyCube = 0;
  /**
   * The fainter stars (plan T05's second file), fetched once after the first picture (Rev 5,
   * backlog D6) and drawn into every sky made from then on. `loadSky` would fetch them as soon as
   * the bright ones are in, which on a fast connection put about 114 kB and their drawing before
   * the first picture.
   */
  let faintStars: StarCatalog | null = null;
  const fetchSky = async (): Promise<void> => {
    const want = TIER_BUDGET[tier.peek().tier].skyCube;
    if (sky !== null && skyCube === want) return;
    try {
      const next = await loadSky(gfx, TIER_BUDGET[tier.peek().tier], { faintUrl: null });
      if (faintStars) next.addStars(faintStars);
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
  // Rev 3: a phone held sideways is narrow too (NARROW_QUERY), and the CSS uses the same query.
  const narrowQuery = typeof matchMedia === 'function' ? matchMedia(NARROW_QUERY) : null;
  const finePointer = typeof matchMedia === 'function' ? !matchMedia('(pointer: coarse)').matches : true;
  const narrow = signal(narrowQuery ? narrowQuery.matches : isNarrow(window.innerWidth, window.innerHeight, !finePointer));
  narrowQuery?.addEventListener('change', () => { narrow.value = narrowQuery.matches; });

  // Rev 5 (backlog D6): tabs and tool buttons come from the registry's manifest; each panel's and
  // tool's code loads when it is first used (src/ui/shell/lazy.tsx).
  const panels = registry.panels.map((entry) => lazyPanelDef(entry, registry));
  const tools = registry.tools.map((entry) => lazyToolDef(entry, registry));
  const layout = signal<LayoutState>(initialLayout(panels, !startPrefs.visited, startPrefs.panels, finePointer));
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

  // Rev 4: the camera's notice (src/camera/notice.ts): inside a horizon, or a shadow filling the
  // view, with the way out ("Hold S, or scroll out, to back away"). It changes only after the view
  // has held for a moment, so it is said once per change, through the caption.
  effect(() => {
    const n = camera.notice.value;
    if (n) say(n.text);
  });
  // Rev 8 (backlog D4): the lens's program for several holes is made ready only when a scene needs
  // it, and its first draw stops the picture for a few seconds on some GPUs (plan T04 Rev 8).
  onLensPreparing((on) => {
    if (on) say('Preparing the picture for several black holes. It may pause for a few seconds.');
  });
  // Rev 10 (T33 Rev 4): the swarm's programs stall the page briefly while a scene with particles
  // loads. Polled once a frame (afterFrame below); cleared when done unless something else has
  // taken the caption meanwhile.
  const swarmCaption = preparingCaption();
  const watchSwarm = (): void => {
    const step = swarmCaption.update(swarmPreparing(gfx), performance.now());
    if (step === 'show') say(SWARM_PREPARING_TEXT);
    else if (step === 'clear' && caption.peek() === SWARM_PREPARING_TEXT) {
      if (captionTimer !== null) clearTimeout(captionTimer);
      captionTimer = null;
      caption.value = '';
    }
  };

  // From the manifest, so `has` is right before any panel's or tool's code has loaded (Rev 5).
  const features = new Set<string>([...registry.systemIds, ...panels.map((p) => p.id), ...tools.map((t) => t.id), ...layers.map((l) => l.id), ...camera.rigList().map((r) => r.id)]);
  const noteIds = registry.noteIds;
  // Changes only when a ship comes or goes, so the camera switch redraws then and not per snapshot.
  const shipAboard = computed(() => shipInSnapshot(store.snapshot.value));

  // Rev 4: on the narrow layout a sheet covers most of the picture, and on a phone the picture
  // takes no drag or pinch while it is up. A scene opened from a sheet (the catalog, the editor's
  // file, the disruption panel's button) is what the visitor wants to see, so that sheet closes.
  // The guided panels (tour, missions) stay: their card is what the scene is being opened for.
  const clearSheet = (): void => {
    const id = sheetClearedByScene(layout.peek(), narrow.peek());
    if (id !== null) panel({ type: 'close', id });
  };

  // Rev 9 (visitor QA): "Build your own" (a scenario of the 'build' group) opens the editor with
  // the hole selected: the scene is a hole to change, and the catalog's button said so. The hole
  // is selected when the first snapshot holding it arrives, so a late answer of the old scene
  // cannot deselect it. Not on a phone while a guided sheet is up: its card stays.
  let selectOnArrival: string | null = null;
  let buildPending: string | null = null;
  /** Call after the scene's sheet was cleared: a sheet still up then is a guided one. */
  const openEditorForBuilding = (): void => {
    if (narrow.peek() && layout.peek().sheet !== null) return;
    if (panels.some((p) => p.id === EDITOR_PANEL_ID)) panel({ type: 'open', id: EDITOR_PANEL_ID });
  };
  store.onLoad((scene, reason) => {
    if (reason === 'undo' || reason === 'redo') return;
    const building = reason === 'scenario' && buildPending !== null && store.scenario.peek() === buildPending;
    selectOnArrival = building ? holeToEdit(scene) : null;
    // The editor shows the hole's inspector once it is selected (on a phone the list is a step before it).
    requestInspector(selectOnArrival);
    buildPending = null;
  });
  client.snapshot.subscribe((snap) => {
    if (snap === null || selectOnArrival === null) return;
    if (snap.meta.some((m) => m.id === selectOnArrival)) {
      store.select(selectOnArrival);
      selectOnArrival = null;
    }
  });
  // Rev 9: while a guided panel (a mission, the tour) is on screen the warp is the guide's, so the
  // store only offers its advice (plan T13 Rev 6).
  effect(() => {
    const l = layout.value;
    const n = narrow.value;
    store.setWarpOffersOnly(GUIDE_PANELS.some((g) => isOpen(l, g.id, n)));
  });

  // The store, spread, so its extras (the scene's name, files, links) ride along for the editor (plan T15).
  const app: AppServices = {
    ...store,
    openScenario(id) {
      const building = isBuildScenario(store.scenarioIndex, id);
      // Before the open: a scenario whose file is in loads at once, and onLoad looks for this.
      if (building) buildPending = id;
      store.openScenario(id);
      clearSheet();
      if (building) openEditorForBuilding();
    },
    loadScene(scene) {
      store.loadScene(scene);
      clearSheet();
    },
    camera,
    openNote(id) {
      requestNote(id);
      panel({ type: 'open', id: 'notes' });
    },
    caption: say,
    has: (featureId) => features.has(featureId),
    // CCR-8: the tour and the missions open and close panels by id. An id the build lacks does nothing.
    openPanel(id) {
      if (panels.some((p) => p.id === id)) panel({ type: 'open', id });
    },
    closePanel(id) {
      if (panels.some((p) => p.id === id)) panel({ type: 'close', id });
    },
  };

  // The sound (plan T28), made once the app exists; it waits for the visitor's gesture to play.
  // What it shifts the chirp's pitch by is handed to the wave panel's read-out (Rev 3).
  // Rev 5 (backlog D6): after the first picture, so its code is not in the first load.
  void afterFirstPicture().then(() => import('../audio/controller')).then((m) => {
    m.soundFor(app).shiftFactor.subscribe(setPitchShift);
  });

  // --- Tools ----------------------------------------------------------------------------------
  // The tool contract hands a tool no element, so the tools' drawing layer is told where the
  // picture is (plan T20). `app` above is the one object given to both `ToolDef.create` here and
  // `ToolDef.palette` in the shell's view: a tool and its palette find their shared state by it.
  setToolOverlayHost(canvas);
  let tool: Tool | null = null;
  /** The tool last asked for: a tool whose code arrives after another was asked for is not taken up (Rev 5). */
  let wantedTool: string | null = null;
  const setTool = (id: string | null): void => {
    wantedTool = id;
    if (tool) {
      camera.setTool(null);
      tool.cancel();
      tool.dispose();
      tool = null;
    }
    const def = id === null ? undefined : tools.find((t) => t.id === id);
    if (def && id !== null && registry.loadedTool(id) === null) {
      // Rev 5: the tool's code loads on its first use; it is taken up when it arrives, if still wanted.
      activeTool.value = null;
      canvas.classList.toggle('eg-view--tool', false);
      void afterFirstPicture().then(() => registry.loadTool(id)).then(
        () => { if (wantedTool === id) setTool(id); },
        (e: unknown) => { if (wantedTool === id) toast(`The ${def.title} tool could not be loaded: ${describe(e)}`, { tone: 'danger' }); },
      );
      return;
    }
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

  /**
   * Answers still to come before the one to the newest load (Rev 3). Until it arrives the newest
   * snapshot is the old scene's, and a camera moved against it would keep out of the old scene's
   * bodies: GW150914 opened after TON 618 was placed about 1.3e11 away instead of about 3,600.
   */
  let answersBeforeScene = 0;
  /** The first visit's first scenario while it is being opened: it gets `firstViewPose` (Rev 3). */
  let firstViewFor: string | null = null;
  let heldFrames = 0;
  store.onLoad((scene, reason) => {
    tde?.reset();
    // A scene with a star or a cloud may tear one apart: the gas's code is wanted now (Rev 5).
    if (scene.bodies.some((b) => b.kind === 'star' || b.kind === 'cloud')) void loadFluid();
    // Answers already owed come first (the worker answers in order); the load's comes after them.
    answersBeforeScene = loop.awaiting + 1;
    loop.expectAnswer();
    if (reason !== 'undo' && reason !== 'redo') {
      camera.placeFor(scene);
      // A scene with no ship cannot be seen from the ship's rig (rigs.ts): back to orbit.
      if (!rigOffered(camera.rig.peek(), shipInScene(scene.bodies))) camera.setRig('orbit');
      if (reason === 'scenario') {
        // The first visit's first scene gets the first view's camera (Rev 3, firstView.ts).
        if (firstViewFor !== null) {
          const due = store.scenario.peek() === firstViewFor;
          firstViewFor = null;
          const first = due ? firstViewPose(scene, camera.pose().fovY) : null;
          if (first) camera.applyPose(first);
        }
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
    targetTime: (dt) => {
      const want = store.targetTime(dt);
      const snapshot = client.snapshot.peek();
      if (snapshot === null || tde === null || fluid === null) return want;
      // Rev 8: time waits while the gas's programs are prepared (prepareFluid above).
      if (!fluidPrepared && gasAsked(snapshot)) prepareFluid(fluid);
      if (fluidHold) return Math.min(want, snapshot.t);
      // While gas exists it sets the pace: the worker is advanced only as far as the gas got.
      const step = tde.frame(snapshot, fluidFrameBudgetMs(TIER_BUDGET[tier.peek().tier].targetFps), want);
      pipeline.setFluid(fluid.textures);
      if (step.active !== fluidPacing.peek()) fluidPacing.value = step.active;
      return step.active ? Math.min(want, Math.max(snapshot.t, fluid.time)) : want;
    },
    send: (command) => client.send(command),
    snapshot: () => client.snapshot.peek(),
    budgetMs: () => TIER_BUDGET[tier.peek().tier].workerMs,
    updateCamera: (dt, snapshot) => {
      // The camera waits for the new scene's first snapshot; the old scene is drawn as it was.
      // An answer the loop gave up on (STALL_S) never comes: stop waiting after as many frames.
      if (answersBeforeScene > 0 && ++heldFrames > HOLD_FRAMES_MAX) answersBeforeScene = 0;
      const held = answersBeforeScene > 0 ? camera.state() : null;
      if (held === null) heldFrames = 0;
      return held ?? camera.update(dt, snapshot);
    },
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
      watchSwarm();
      if (++sinceFocus >= FOCUS_EVERY) {
        sinceFocus = 0;
        setFocus(camera.pose().target ?? store.loaded.peek().focus);
        // What the gas has to tell the visitor: a star given fewer particles than it asked for, or none.
        if (tde) for (const line of tde.notices()) toast(line, { timeout: 10_000 });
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
    answersCounted: true,
  });
  // Every answer is counted as the client receives it (Rev 3): an advance's and a load's can
  // both arrive between two frames, and the loop must not wait for one it already has.
  client.snapshot.subscribe((snap) => {
    if (snap === null) return;
    loop.answered();
    if (answersBeforeScene > 0) answersBeforeScene--;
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
    if (id === null) return;
    // The first view is the first scene's alone; the next load of any scenario takes the mark off.
    firstViewFor = id === FIRST_SCENARIO ? id : null;
    store.openScenario(id);
  };
  const link = await store.loadFromLocation();
  if (link !== null && !link.ok) toast(`The link could not be opened: ${link.reason}`, { tone: 'danger', timeout: 0 });
  if (link !== null && link.ok && link.repairs.length > 0) toast(`The linked scene was repaired on the way in: ${link.repairs[0]}`, { timeout: 10_000 });
  if (link === null || !link.ok) {
    if (!store.loadLastSession()) openFirst();
  }
  // Rev 12 (release-candidate test): someone opening a shared link wants to see what was shared, so
  // a first visit by a link does not open the catalog over it (the hint stays away too: `linked`).
  // Not saved: the next plain visit opens it as a first visit would.
  const linked = link !== null && link.ok;
  if (linked && !startPrefs.visited) layout.value = withoutPanel(layout.peek(), FIRST_PANEL_ID);

  // A first scene with a star or a cloud has asked for the gas's code (onLoad above): wait for it,
  // so the worker hears of the fluid before the star can pass its hole. Otherwise it comes after
  // the first picture.
  if (fluidLoad) await fluidLoad;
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
  void firstFrame.then(() => {
    void loadFluid();
    fetchStars(STARS_FAINT_URL).then(
      (faint) => {
        faintStars = faint;
        sky?.addStars(faint);
      },
      // Without them the sky is the bright stars (plan T05).
      () => undefined,
    );
  }, () => {});

  // --- What the views and the test hook get ---------------------------------------------------
  // The shader self-tests of every plan that has one (architecture.md section 10). The cases
  // and their references are loaded only when the hook asks, so they are not in the first load.
  const selfTest: HookParts['selfTest'] = async () => {
    const out = [...(await runPipelineSelfTest(gfx)), ...(await runPostSelfTest(gfx))];

    const kerr = await import('../physics/kerr/selftest');
    const kerrReport = await kerr.runKerrSelfTest(gfx);
    out.push({ name: 'kerr', cases: kerrReport.count, worstError: kerrReport.worst.error, tolerance: kerr.KERR_SELF_TEST_TOLERANCE, pass: kerrReport.pass });

    // Plan T03's disk and blackbody test, put together as the header of its selftest.ts says.
    // Its verdict gives the worst error as a multiple of that output's own allowance, so the
    // tolerance reported here is 1.
    // A static import: the cases' module is in the first load anyway (src/physics/disk/index.ts imports it).
    const disk = diskSelfTest();
    gfx.registerChunk('disk', DISK_CHUNK);
    gfx.registerChunk('blackbody', BLACKBODY_CHUNK);
    const table = gfx.dataTexture({ width: disk.table.width, height: 1, format: 'rgba32f', data: disk.table.data });
    try {
      const got = await gfx.runSelfTest('disk', DISK_SELF_TEST, disk.inputs, { texelsIn: disk.texelsIn, outputs: disk.outputs, uniforms: { u_blackbodyTable: table.texture } });
      const verdict = disk.compare(got);
      out.push({ name: 'disk and blackbody (GLSL against TypeScript)', cases: disk.cases, worstError: verdict.worst, tolerance: 1, pass: verdict.ok });
    } finally {
      table.dispose();
    }

    const sph = await import('../physics/tidal/selftest');
    const sphReport = await sph.runSphSelfTest(gfx);
    out.push({ name: 'sph kernel (GLSL against TypeScript)', cases: sphReport.count, worstError: sphReport.worst.error, tolerance: sph.SPH_SELF_TEST_TOLERANCE, pass: sphReport.pass });

    // Plan T22's GPU fluid against its CPU reference, one result per quantity (Rev 3).
    const fluidReport = await (await import('../sph/selftest')).runFluidSelfTest(gfx);
    for (const row of fluidReport.rows) {
      out.push({ name: `fluid: ${row.name}`, cases: fluidReport.particles, worstError: row.worst, tolerance: row.tolerance, pass: row.pass });
    }

    // Plan T23 Rev 6's gas volume weight, GLSL against TypeScript (Rev 8).
    out.push(...(await (await import('../render/gas/selftest')).runGasSelfTest(gfx)));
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
    linked,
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
    shipAboard,
    fluidPacing,
    nextRig() {
      const id = nextRig(camera.rigs(), camera.rig.peek(), shipAboard.peek());
      if (id !== null) camera.setRig(id);
    },
    toggleInside() {
      const on = !camera.goInside.peek();
      camera.setGoInside(on);
      say(on ? 'The camera may now cross a horizon.' : 'The camera now stops outside every horizon.');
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
    // Rev 8: a scene whose lens is still preparing (several holes, T04 Rev 8) is not drawn as it is
    // meant to look yet, and its first full frame stalls the GPU for seconds; while the gas's
    // programs are prepared, time is held. Scripts wait past both, then for a fresh answer.
    afterAnswer: async () => {
      await loop.afterAnswer();
      let waited = false;
      while (lensPreparing() || fluidHold) {
        waited = true;
        await loop.afterFrames(1);
      }
      if (waited) {
        await loop.afterAnswer();
        await loop.afterFrames(2);
      }
    },
    afterFrames: (count) => loop.afterFrames(count),
    probes: {
      stats: () => pipeline.stats(),
      loop: () => ({ ...loop.stats, awaiting: loop.awaiting }),
      time: () => ({ ...store.time.peek(), t: client.snapshot.peek()?.t ?? 0, seconds: (client.snapshot.peek()?.t ?? 0) * SIM_TIME_S, loadedT: store.loaded.peek().t }),
      diag() {
        // Rev 3: the momentum the merger model booked as radiated (plan T25), and the sum of it
        // and the bodies' momentum, which is what a merger conserves, as totals of their own.
        const snap = client.snapshot.peek();
        if (!snap) return null;
        const merger = snap.extras.merger;
        const radiated = isMergerExtra(merger) ? merger.books.radiatedMomentum : null;
        const m = snap.diag.momentum;
        return {
          ...snap.diag,
          radiatedMomentum: radiated,
          momentumWithRadiated: radiated ? [m[0] + radiated[0], m[1] + radiated[1], m[2] + radiated[2]] : m,
        };
      },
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
      lensDebug(args) {
        // An unknown name turns the debug picture off (plan T04's `setLensDebugView`).
        setLensDebugView(typeof args === 'string' ? (args as LensDebugView) : 'off');
        return lensDebugView();
      },
      // Before the gas's code has loaded (Rev 5): no particles, and the reason says so.
      fluid: () => (fluid ? { pacing: fluidPacing.peek(), time: fluid.time, unavailable: fluid.unavailableReason, ...fluid.stats } : { pacing: false, time: 0, unavailable: 'not loaded yet', particles: 0 }),
      features: () => [...features].sort(),
      // Rev 3: one system's payload in the newest snapshot (args: its id, such as 'tde'), for the smoke checks.
      extra(args) {
        const extras = client.snapshot.peek()?.extras;
        return typeof args === 'string' && extras ? extras[args] ?? null : null;
      },
      // Rev 3, for the share check: change and read the view settings and the observer.
      view(args) {
        if (typeof args === 'object' && args !== null) store.setView(args as Parameters<typeof store.setView>[0]);
        return store.view.peek();
      },
      observer(args) {
        if (typeof args === 'object' && args !== null) store.setObserver(args as Parameters<typeof store.setObserver>[0]);
        return store.observer.peek();
      },
      tier(args) {
        if (args === 'auto' || (typeof args === 'string' && (QUALITY_TIERS as readonly string[]).includes(args))) store.setTier(args as TierChoice);
        return tier.peek();
      },
    },
  };

  return { shell, hookParts, firstFrame };
}
