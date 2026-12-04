// The stage: runs one VizScene at a time on a WebGL2 canvas, feeds it a VizFrame each animation
// frame, and finishes the picture with the shared post pass. It sizes the drawing buffer to the
// canvas (device pixels, capped), pauses while the page is hidden, survives a lost context, and
// stills the camera under prefers-reduced-motion.
//
// Before changing: scenes derive positional motion (camera, scrolling, drift) only from
// `frame.time` and `frame.beat`. Reduced motion works by handing scenes a copy of the frame with
// those two fields frozen, while every level, impulse and colour still flows. A scene that moved
// its camera from anything else would ignore reduced motion.

import { type VizFrame, type VizPalette, type VizScene } from '../contracts';
import { paletteForSong } from './palettes';
import { createPost, type Post } from './post';
import { SCENES } from './scenes';

export interface StageOptions {
  /** Scene id to start with; defaults to the first in SCENES. */
  scene?: string;
  /** Palette index, or null (the default) to follow `frame.palette`, the song's own. */
  palette?: number | null;
  /** Force still mode on or off; null or absent follows prefers-reduced-motion. */
  still?: boolean | null;
  /** 0..1 strength of bloom, grain, scan lines and colour fringing. Default 1. */
  post?: number;
  /** Most drawing-buffer pixels; defaults to 1920x1080, or about 1.1 million on a narrow screen. */
  maxPixels?: number;
  /** Device pixel ratio to use instead of window.devicePixelRatio (capped at 2 either way). */
  pixelRatio?: number;
  /** Called when a scene fails to compile or render; the stage keeps running and shows black. */
  onError?: (error: Error) => void;
}

export interface Stage {
  readonly canvas: HTMLCanvasElement;
  /** The current scene's id. */
  readonly sceneId: string;
  /** The palette in use (after following the song when set to null). */
  readonly palette: VizPalette;
  /** Animation frames per second over the last half second or so; 0 when not running. */
  readonly fps: number;
  readonly running: boolean;
  /** Whether cameras and backgrounds are held still now. */
  readonly still: boolean;
  /** Drawing-buffer size in pixels. */
  readonly width: number;
  readonly height: number;
  setScene(id: string): void;
  setPalette(index: number | null): void;
  /** true or false forces still mode; null follows prefers-reduced-motion again. */
  setStill(still: boolean | null): void;
  setPost(strength: number): void;
  start(): void;
  stop(): void;
  /** Re-measure the canvas now (a ResizeObserver also does this). */
  resize(): void;
  /** Draw one frame now, running or not. */
  renderOnce(): void;
  /** Draw a frame and encode it as PNG. */
  snapshot(): Promise<Blob>;
  dispose(): void;
}

const DESKTOP_PIXELS = 1920 * 1080;
const PHONE_PIXELS = 1_100_000;

export function createStage(canvas: HTMLCanvasElement, getFrame: () => VizFrame, opts: StageOptions = {}): Stage {
  const maybe = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
  if (!maybe) throw new Error('WebGL2 is not available');
  const gl: WebGL2RenderingContext = maybe;

  let post: Post | null = null;
  let scene: VizScene | null = null;
  let sceneId = SCENES.some((s) => s.id === opts.scene) ? opts.scene! : SCENES[0]!.id;
  let paletteIndex: number | null = opts.palette ?? null;
  let palette = paletteForSong(paletteIndex ?? 0);
  let forcedStill: boolean | null = opts.still ?? null;
  let strength = clamp01(opts.post ?? 1);
  let running = false;
  let disposed = false;
  let lost = false;
  let raf = 0;
  let fps = 0;
  let lastTs = 0;
  let width = canvas.width;
  let height = canvas.height;
  let sizeDirty = true;
  let grainSeed = 0;
  let sceneBroken = false;

  const motionQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  let reduced = motionQuery?.matches ?? false;
  const onMotion = (e: MediaQueryListEvent): void => { reduced = e.matches; };
  motionQuery?.addEventListener('change', onMotion);

  // The frame handed to scenes in still mode: a reused copy with time and beat frozen.
  const stillFrame = {} as VizFrame;
  let stillHeld = false;
  let stillTime = 0;
  let stillBeat = 0;

  function report(e: unknown): void {
    const err = e instanceof Error ? e : new Error(String(e));
    if (opts.onError) opts.onError(err);
    else console.error(err);
  }

  function isStill(): boolean {
    return forcedStill ?? reduced;
  }

  function initGl(): void {
    try {
      post = createPost(gl);
    } catch (e) {
      post = null;
      report(e);
    }
    initScene();
  }

  function initScene(): void {
    sceneBroken = false;
    const entry = SCENES.find((s) => s.id === sceneId) ?? SCENES[0]!;
    scene = entry.create();
    try {
      scene.init(gl);
    } catch (e) {
      sceneBroken = true;
      report(e);
    }
  }

  function measure(): void {
    sizeDirty = false;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(1, rect.width || canvas.clientWidth || 1);
    const cssH = Math.max(1, rect.height || canvas.clientHeight || 1);
    const dpr = Math.min(2, Math.max(0.5, opts.pixelRatio ?? (typeof devicePixelRatio === 'number' ? devicePixelRatio : 1)));
    let w = cssW * dpr;
    let h = cssH * dpr;
    const cap = opts.maxPixels ?? (Math.min(cssW, cssH) < 600 ? PHONE_PIXELS : DESKTOP_PIXELS);
    if (w * h > cap) {
      const k = Math.sqrt(cap / (w * h));
      w *= k;
      h *= k;
    }
    w = Math.max(1, Math.round(w));
    h = Math.max(1, Math.round(h));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    width = w;
    height = h;
  }

  function sceneFrame(f: VizFrame): VizFrame {
    if (!isStill()) {
      stillHeld = false;
      return f;
    }
    if (!stillHeld) {
      stillHeld = true;
      stillTime = f.time;
      stillBeat = f.beat;
    }
    Object.assign(stillFrame, f);
    stillFrame.time = stillTime;
    stillFrame.beat = stillBeat;
    return stillFrame;
  }

  function renderOnce(): void {
    if (disposed || lost || gl.isContextLost()) return;
    if (sizeDirty) measure();
    let f: VizFrame;
    try {
      f = getFrame();
    } catch (e) {
      report(e);
      return;
    }
    palette = paletteForSong(paletteIndex ?? f.palette);
    const sf = sceneFrame(f);
    if (!post) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, width, height);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }
    post.begin(width, height);
    if (scene && !sceneBroken) {
      try {
        scene.render(gl, sf, palette, width, height);
      } catch (e) {
        sceneBroken = true;
        report(e);
      }
    }
    if (!isStill()) grainSeed = (grainSeed + 1) % 997;
    post.end(isStill() ? strength * 0.6 : strength, grainSeed, palette);
  }

  function tick(ts: number): void {
    raf = 0;
    if (!running || disposed || lost) return;
    if (lastTs > 0) {
      const dt = (ts - lastTs) / 1000;
      if (dt > 0 && dt < 1) {
        const inst = 1 / dt;
        fps = fps === 0 ? inst : fps + (inst - fps) * Math.min(1, dt * 2);
      }
    }
    lastTs = ts;
    renderOnce();
    schedule();
  }

  function schedule(): void {
    if (raf || !running || disposed || lost) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    raf = requestAnimationFrame(tick);
  }

  function cancel(): void {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    lastTs = 0;
  }

  const onLost = (e: Event): void => {
    e.preventDefault();
    lost = true;
    cancel();
    post = null;
    scene = null;
  };
  const onRestored = (): void => {
    lost = false;
    sizeDirty = true;
    initGl();
    if (running) schedule();
    else renderOnce();
  };
  const onVisibility = (): void => {
    if (document.hidden) cancel();
    else schedule();
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { sizeDirty = true; }) : null;
  observer?.observe(canvas);

  initGl();

  function clamp01(v: number): number {
    return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1;
  }

  return {
    canvas,
    get sceneId() { return sceneId; },
    get palette() { return palette; },
    get fps() { return running ? fps : 0; },
    get running() { return running; },
    get still() { return isStill(); },
    get width() { return width; },
    get height() { return height; },
    setScene(id) {
      if (!SCENES.some((s) => s.id === id) || id === sceneId) return;
      if (scene && !lost) {
        try { scene.dispose(gl); } catch (e) { report(e); }
      }
      sceneId = id;
      scene = null;
      if (!lost) initScene();
    },
    setPalette(index) {
      paletteIndex = index === null || !Number.isFinite(index) ? null : Math.floor(index);
    },
    setStill(still) {
      forcedStill = still;
    },
    setPost(s) {
      strength = clamp01(s);
    },
    start() {
      if (disposed || running) return;
      running = true;
      fps = 0;
      schedule();
    },
    stop() {
      running = false;
      cancel();
      fps = 0;
    },
    resize() {
      sizeDirty = true;
      measure();
    },
    renderOnce,
    snapshot() {
      // Without preserveDrawingBuffer the canvas is only readable in the task that drew it, so
      // draw and encode together.
      renderOnce();
      return new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('snapshot failed'))), 'image/png');
      });
    },
    dispose() {
      if (disposed) return;
      running = false;
      cancel();
      observer?.disconnect();
      motionQuery?.removeEventListener('change', onMotion);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
      if (!lost) {
        try { scene?.dispose(gl); } catch (e) { report(e); }
        post?.dispose();
      }
      scene = null;
      post = null;
      disposed = true;
    },
  };
}
