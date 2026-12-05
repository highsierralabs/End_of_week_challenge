// The "Trace a ray" tool's state and behaviour, with no page in it (plan T20 Rev 5): the rays
// traced so far, which is being looked at, the keyboard cursor, following the camera, and the
// moves that trace, pin, step to the next photon sub-ring and look at a path from the side.
//
// The one thing to know before changing anything: there is one session per app
// (`raySessionFor`), shared by the tool, which feeds it pointer events, the palette, which reads
// and sets its signals, and the marks over the canvas. Rays are kept here and handed to the
// ray-path layer (src/render/overlays/rayStore.ts) by `publish`; the tool publishes an empty
// list when it is put down and the session's rays again when it is taken up. A trace never
// changes the world: nothing here calls `edit` or `send`.
import { type Signal, signal } from '@preact/signals';
import { type Vec3 } from '../../contracts/math';
import { holesOf } from '../../contracts/sim';
import { type AppServices, type ToolPointer } from '../../contracts/ui';
import { fitDistance, poseLookingAt } from '../../camera/pose';
import { OVERLAY_STYLES } from '../../ui/kit/overlays';
import { bodiesOf } from '../../ui/editor/model';
import { setRayPaths } from '../../render/overlays/rayStore';
import { toolCanvas } from '../overlay';
import { type ReadoutContext, rayCaption, rayLines } from './readout';
import { type StarIndex, loadStarIndex } from './stars';
import { type RayBody, type RayTrace, tracePixel } from './trace';

/** The most rays kept at once (pinned and the one being looked at together). */
export const MAX_RAYS = 8;
/** Movement below this many CSS pixels is a click, not a drag: the camera's own thresholds (plan T11). */
export const CLICK_SLOP = { mouse: 3, pen: 5, touch: 8 } as const;
/** Wall milliseconds of re-tracing a frame may spend while following the camera. */
export const FOLLOW_BUDGET_MS = 10;

/**
 * The colours of rays 1 to 8, as theme tokens: six of the overlay palette (Okabe and Ito's, told
 * apart with any colour vision), its neutral, and the kit's "ok" green. Each ray also carries its
 * number, so colour is never the only cue.
 */
export const RAY_TOKENS = ['--ov-photon-orbit', '--ov-ergosphere', '--ov-tidal-radius', '--ov-isco', '--ov-horizon', '--ov-alert', '--ov-orbit-paths', '--c-ok'] as const;
const FALLBACK_RGB: readonly (readonly [number, number, number])[] = [
  OVERLAY_STYLES.photonOrbit.rgb, OVERLAY_STYLES.ergosphere.rgb, OVERLAY_STYLES.tidalRadius.rgb, OVERLAY_STYLES.isco.rgb,
  OVERLAY_STYLES.horizon.rgb, OVERLAY_STYLES.alert.rgb, OVERLAY_STYLES.orbitPaths.rgb, OVERLAY_STYLES.orbitPaths.rgb,
];

/** A token's colour as sRGB components 0 to 1, read from the page's theme; the overlay palette's without a page. */
export function tokenRgb(index: number): readonly [number, number, number] {
  const fallback = FALLBACK_RGB[index % FALLBACK_RGB.length]!;
  if (typeof document === 'undefined' || typeof getComputedStyle === 'undefined') return fallback;
  const text = getComputedStyle(document.documentElement).getPropertyValue(RAY_TOKENS[index % RAY_TOKENS.length]!).trim();
  const m = /^#([0-9a-f]{6})$/i.exec(text);
  if (!m) return fallback;
  const n = Number.parseInt(m[1]!, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export interface TracedRay {
  /** Unique in the session. */
  readonly key: number;
  /** 1 to 8: the number drawn beside it and read out; its colour is `RAY_TOKENS[label - 1]`. */
  readonly label: number;
  readonly pinned: boolean;
  readonly trace: RayTrace;
  readonly lines: readonly string[];
  /** The camera it was traced from, as a signature: when the camera has moved since, the pixel no longer marks it. */
  readonly cameraKey: string;
}

export interface CanvasSize {
  readonly width: number;
  readonly height: number;
}

export interface RaySession {
  readonly rays: Signal<readonly TracedRay[]>;
  /** Key of the ray being looked at, or null. */
  readonly current: Signal<number | null>;
  /** Re-trace every ray from its pixel when the camera moves. */
  readonly follow: Signal<boolean>;
  /** The keyboard cursor, CSS pixels from the canvas's corner; null when not in use. */
  readonly cursor: Signal<{ readonly x: number; readonly y: number } | null>;
  readonly notice: Signal<string>;
  readonly active: Signal<boolean>;
  /** Trace the pixel; the new ray replaces the unpinned one being looked at. Null when refused. */
  traceAt(px: number, py: number): TracedRay | null;
  pointer(event: ToolPointer): boolean;
  cancel(): void;
  setPinned(key: number, pinned: boolean): void;
  remove(key: number): void;
  clear(): void;
  /** Step from the ray being looked at towards the shadow's edge to the next image order. */
  nextSubring(): TracedRay | null;
  /** Turn the camera to look at a ray's path square on (stops following the camera). */
  lookFromSide(key: number): void;
  moveCursor(dx: number, dy: number): void;
  traceCursor(): TracedRay | null;
  /** Once a frame: re-trace while following, and keep the drawn paths current. */
  refresh(nowMs: number): void;
  publish(): void;
  size(): CanvasSize | null;
  /** The camera signature now (see `TracedRay.cameraKey`). */
  cameraKey(): string;
  readout(): ReadoutContext;
}

export interface RaySessionOptions {
  /** The canvas size in CSS pixels; default: the tool overlay's host element. */
  readonly size?: () => CanvasSize | null;
}

const sessions = new WeakMap<AppServices, RaySession>();

/** The app's one ray session, made on first use. */
export function raySessionFor(app: AppServices, options: RaySessionOptions = {}): RaySession {
  let s = sessions.get(app);
  if (!s) {
    s = createRaySession(app, options);
    sessions.set(app, s);
  }
  return s;
}

function bodiesForRays(app: AppServices): RayBody[] {
  return bodiesOf(app.snapshot.peek())
    .filter((b) => b.kind !== 'blackhole' && b.kind !== 'cloud' && b.radius > 0)
    .map((b) => ({ id: b.id, name: b.name, kind: b.kind, pos: b.pos, radius: b.radius }));
}

export function createRaySession(app: AppServices, options: RaySessionOptions = {}): RaySession {
  const rays = signal<readonly TracedRay[]>([]);
  const current = signal<number | null>(null);
  const follow = signal(false);
  const cursor = signal<{ readonly x: number; readonly y: number } | null>(null);
  const notice = signal('');
  const active = signal(false);
  let nextKey = 1;
  let stars: StarIndex | null = null;
  let press: { id: number; x: number; y: number; kind: ToolPointer['pointerType'] } | null = null;
  let followKey = '';

  const size = (): CanvasSize | null => {
    if (options.size) return options.size();
    const el = toolCanvas();
    if (!el) return null;
    const box = el.getBoundingClientRect();
    return box.width > 0 && box.height > 0 ? { width: box.width, height: box.height } : null;
  };

  const nameOf = (id: string): string => {
    const snap = app.snapshot.peek();
    const meta = snap?.meta.find((m) => m.id === id);
    return meta ? meta.name : id;
  };
  const readout = (): ReadoutContext => ({ length: (x) => app.format(x, 'length', 3), nameOf, stars });

  const cameraKey = (): string => {
    const st = app.camera.state();
    const sz = size();
    if (!st) return '';
    const f = st.tetrad[3];
    const r = st.tetrad[1];
    return [st.pos[0], st.pos[1], st.pos[2], f[1], f[2], f[3], r[1], r[2], r[3], st.fovY, sz?.width ?? 0, sz?.height ?? 0].map((x) => x.toPrecision(12)).join(',');
  };

  const publish = (): void => {
    if (!active.peek()) {
      setRayPaths([]);
      return;
    }
    const cur = current.peek();
    setRayPaths(rays.peek().map((r) => ({
      points: r.trace.path,
      count: r.trace.count,
      tailFrom: r.trace.tailFrom,
      anchorId: r.trace.anchorId,
      anchor: r.trace.anchor,
      rgb: tokenRgb(r.label - 1),
      current: r.key === cur,
    })));
  };

  const say = (text: string): void => {
    notice.value = text;
    app.caption(text);
  };

  /** Trace one pixel with the scene and camera as they are now; null without a camera or canvas. */
  const traceRaw = (px: number, py: number): RayTrace | null => {
    const st = app.camera.state();
    const sz = size();
    if (!st || !sz) return null;
    const snap = app.snapshot.peek();
    const holes = snap ? holesOf(snap).map((h) => ({ id: h.id, hole: h.hole, disk: h.disk })) : [];
    return tracePixel(st, px, py, sz.width, sz.height, holes, bodiesForRays(app));
  };

  const linesOf = (label: number, t: RayTrace): string[] => rayLines(label, t, readout());

  const add = (t: RayTrace): TracedRay | null => {
    const list = rays.peek();
    const cur = current.peek();
    const replace = list.find((r) => r.key === cur && !r.pinned) ?? list.find((r) => !r.pinned) ?? null;
    let label: number;
    if (replace) label = replace.label;
    else {
      if (list.length >= MAX_RAYS) {
        say(`${MAX_RAYS} rays are pinned. Unpin or remove one to trace another.`);
        return null;
      }
      label = 1;
      while (list.some((r) => r.label === label)) label++;
    }
    const ray: TracedRay = { key: nextKey++, label, pinned: false, trace: t, lines: linesOf(label, t), cameraKey: cameraKey() };
    rays.value = replace ? list.map((r) => (r === replace ? ray : r)) : [...list, ray];
    current.value = ray.key;
    publish();
    app.caption(rayCaption(label, t, readout()));
    notice.value = '';
    return ray;
  };

  const traceAt = (px: number, py: number): TracedRay | null => {
    const t = traceRaw(px, py);
    if (!t) {
      say('The picture is not ready yet.');
      return null;
    }
    return add(t);
  };

  // Names of stars arrive a moment after the first trace; the lines are written again then.
  const wantStars = (): void => {
    if (stars) return;
    void loadStarIndex().then((index) => {
      if (!index || stars) return;
      stars = index;
      rays.value = rays.peek().map((r) => ({ ...r, lines: linesOf(r.label, r.trace) }));
    });
  };

  const setPinned = (key: number, pinned: boolean): void => {
    rays.value = rays.peek().map((r) => (r.key === key ? { ...r, pinned } : r));
    publish();
  };

  const remove = (key: number): void => {
    rays.value = rays.peek().filter((r) => r.key !== key);
    if (current.peek() === key) current.value = rays.peek().at(-1)?.key ?? null;
    publish();
  };

  const clear = (): void => {
    rays.value = [];
    current.value = null;
    publish();
    say('Every ray cleared.');
  };

  const nextSubring = (): TracedRay | null => {
    const ray = rays.peek().find((r) => r.key === current.peek());
    const snap = app.snapshot.peek();
    if (!ray || !snap) {
      say('Trace a ray near the shadow first.');
      return null;
    }
    const hole = holesOf(snap).find((h) => h.id === (ray.trace.nearId ?? ''));
    const centre = hole ? app.camera.project(hole.hole.pos) : null;
    if (!centre) {
      say('The hole is not in front of the camera.');
      return null;
    }
    const p = { x: ray.trace.px, y: ray.trace.py };
    const ux = p.x - centre.x;
    const uy = p.y - centre.y;
    const len = Math.hypot(ux, uy);
    if (!(len > 1e-9)) {
      say('This ray is at the middle of the shadow: trace one beside it.');
      return null;
    }
    const at = (d: number): RayTrace | null => traceRaw(centre.x + (ux / len) * d, centre.y + (uy / len) * d);
    // The shadow's edge on the line from the hole's middle through this pixel: a horizon point inside, a lit point outside.
    let inside = -1;
    let outside = ray.trace.source === 'horizon' ? -1 : len;
    for (let i = 0; i <= 24 && (inside < 0 || outside < 0); i++) {
      const d = ray.trace.source === 'horizon' ? len * (1 + i * 0.25) : len * (1 - i / 24);
      const t = at(d);
      if (!t) return null;
      if (t.source === 'horizon') {
        if (inside < 0 || d > inside) inside = d;
        if (ray.trace.source !== 'horizon') break;
      } else if (outside < 0 || d < outside) outside = d;
    }
    if (inside < 0 || outside < 0) {
      say('No shadow edge was found on the line from the hole through this point.');
      return null;
    }
    for (let i = 0; i < 52; i++) {
      const mid = 0.5 * (inside + outside);
      const t = at(mid);
      if (!t) return null;
      if (t.source === 'horizon') inside = mid;
      else outside = mid;
    }
    const edge = outside;
    const want = ray.trace.source === 'horizon' ? 0 : (ray.trace.order ?? 0) + 1;
    const orderAt = (d: number): number => {
      const t = at(edge + d);
      return t && t.source !== 'horizon' ? t.order ?? 0 : -1;
    };
    // Step towards the edge by halves until the order reaches the one wanted, then put the ray
    // in the middle (geometrically) of that sub-ring's band.
    let d = Math.max(len - edge, 1e-6);
    let hi = -1;
    for (let i = 0; i < 60; i++) {
      if (orderAt(d) >= want) {
        hi = d;
        break;
      }
      d *= 0.5;
    }
    if (hi < 0) {
      say('The next sub-ring is narrower than the tracer can follow.');
      return null;
    }
    let lo = hi;
    for (let i = 0; i < 40 && orderAt(lo) < want + 1; i++) lo *= 0.5;
    const target = orderAt(hi) === want ? Math.sqrt(hi * Math.max(lo, hi * 1e-6)) : hi;
    const t = at(edge + target);
    if (!t) return null;
    // The ray stepped from is kept, so the two can be compared.
    if (!ray.pinned) setPinned(ray.key, true);
    const added = add(t);
    const moved = Math.abs(edge + target - len);
    if (added) say(`Ray ${added.label}: ${moved < 1 ? moved.toPrecision(2) : moved.toFixed(1)} pixels ${edge + target < len ? 'nearer the shadow than' : 'out from'} ray ${ray.label}; image order n = ${t.order ?? 0}, about ${t.orbits.toFixed(2)} times round.`);
    return added;
  };

  const lookFromSide = (key: number): void => {
    const ray = rays.peek().find((r) => r.key === key);
    if (!ray) return;
    const t = ray.trace;
    const n = t.tailFrom;
    if (n < 2) return;
    // The plane of the path: through the anchor, the camera's end and the closest approach.
    let far = 0;
    let near = Infinity;
    let ni = 0;
    for (let i = 0; i < n; i++) {
      const r = Math.hypot(t.path[i * 3]!, t.path[i * 3 + 1]!, t.path[i * 3 + 2]!);
      if (r > far) far = r;
      if (r < near) {
        near = r;
        ni = i;
      }
    }
    const a: Vec3 = [t.path[0]!, t.path[1]!, t.path[2]!];
    const pick = ni !== 0 ? ni : n - 1;
    const b: Vec3 = [t.path[pick * 3]!, t.path[pick * 3 + 1]!, t.path[pick * 3 + 2]!];
    let nx = a[1] * b[2] - a[2] * b[1];
    let ny = a[2] * b[0] - a[0] * b[2];
    let nz = a[0] * b[1] - a[1] * b[0];
    const nl = Math.hypot(nx, ny, nz);
    if (!(nl > 0)) {
      say('This ray runs straight through the middle: there is no side to look from.');
      return;
    }
    nx /= nl;
    ny /= nl;
    nz /= nl;
    const st = app.camera.state();
    const sz = size();
    const fovY = st ? st.fovY : Math.PI / 4;
    // Frame the camera's end and the hole, not the far end of a ray that left for the sky.
    const start = Math.hypot(a[0], a[1], a[2]);
    const extent = Math.max(Math.min(far, Math.max(start, 8 * near)), 1e-300) * 0.6;
    follow.value = false;
    const pose = poseLookingAt({ target: t.anchorId, offset: t.anchorId ? [0, 0, 0] : t.anchor, distance: fitDistance(extent, fovY, sz ? sz.width / sz.height : 1.6), azimuth: Math.atan2(ny, nx), elevation: Math.asin(Math.max(-1, Math.min(1, nz))), fovY });
    void app.camera.goTo(pose, 1.2);
    say(`Looking at ray ${ray.label} square on. Its path stays where it was traced; the picture now shows the scene from the side.`);
  };

  const moveCursor = (dx: number, dy: number): void => {
    const sz = size();
    const c = cursor.peek() ?? (sz ? { x: sz.width / 2, y: sz.height / 2 } : { x: 0, y: 0 });
    const w = sz ? sz.width : Infinity;
    const h = sz ? sz.height : Infinity;
    cursor.value = { x: Math.min(Math.max(c.x + dx, 0), w), y: Math.min(Math.max(c.y + dy, 0), h) };
  };

  const traceCursor = (): TracedRay | null => {
    const c = cursor.peek();
    if (!c) {
      moveCursor(0, 0);
      return null;
    }
    return traceAt(c.x, c.y);
  };

  const refresh = (nowMs: number): void => {
    void nowMs;
    if (!follow.peek() || rays.peek().length === 0) return;
    const key = cameraKey();
    if (key === '' || key === followKey) return;
    // Re-trace stale rays within the frame's budget; the rest wait for the next frame.
    const start = typeof performance !== 'undefined' ? performance.now() : 0;
    let changed = false;
    const list = rays.peek().map((r) => {
      if (r.cameraKey === key) return r;
      if (typeof performance !== 'undefined' && performance.now() - start > FOLLOW_BUDGET_MS) return r;
      const t = traceRaw(r.trace.px, r.trace.py);
      if (!t) return r;
      changed = true;
      return { ...r, trace: t, lines: linesOf(r.label, t), cameraKey: key };
    });
    if (changed) {
      rays.value = list;
      publish();
    }
    if (list.every((r) => r.cameraKey === key)) followKey = key;
  };

  const pointer = (e: ToolPointer): boolean => {
    if (e.type === 'down') {
      const main = e.pointerType === 'touch' || (e.buttons & 1) !== 0;
      press = main && !e.ctrl ? { id: e.pointerId, x: e.x, y: e.y, kind: e.pointerType } : null;
      // Not taken: a drag still turns the camera. A click is recognised on release.
      return false;
    }
    if (!press || e.pointerId !== press.id) return false;
    if (e.type === 'move') {
      if (Math.hypot(e.x - press.x, e.y - press.y) > CLICK_SLOP[press.kind]) press = null;
      return false;
    }
    if (e.type === 'up') {
      const p = press;
      press = null;
      if (Math.hypot(e.x - p.x, e.y - p.y) > CLICK_SLOP[p.kind]) return false;
      wantStars();
      traceAt(p.x, p.y);
      return true;
    }
    press = null;
    return false;
  };

  return {
    rays,
    current,
    follow,
    cursor,
    notice,
    active,
    traceAt: (px, py) => {
      wantStars();
      return traceAt(px, py);
    },
    pointer,
    cancel: () => {
      press = null;
    },
    setPinned,
    remove,
    clear,
    nextSubring: () => {
      wantStars();
      return nextSubring();
    },
    lookFromSide,
    moveCursor,
    traceCursor: () => {
      wantStars();
      return traceCursor();
    },
    refresh,
    publish,
    size,
    cameraKey,
    readout,
  };
}
