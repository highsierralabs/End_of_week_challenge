// Where each body is in the picture, for whoever writes its name beside it (plan T16): the app
// shell draws label text in the page, and asks here for the place. Pure and Float64.
//
// The one thing to know before changing anything: an anchor is where the body is DRAWN, which
// near a hole is its first lensed image (src/render/bodies/apparent.ts), not where it is. A
// label put at the true position would sit beside its body. Fractions are measured from the
// top left, the page's way round; the picture's own pixels count from the bottom left.
import { type CameraState, type RenderFrame } from '../../contracts/render';
import { type BodyKind } from '../../contracts/scene';
import { BODY_STRIDE, OFF_MASS, OFF_POS, OFF_RADIUS, type SimSnapshot } from '../../contracts/sim';
import { placeBody, type LensingHole } from '../bodies/apparent';
import { lensingHoles } from '../bodies/pack';
import { apparentRadiusPx, apparentRel, createFlatView, projectRel, setFlatView, type FlatView } from '../bodies/view';

/**
 * Radius of a hole's shadow over its mass, for a hole with no spin seen from far away: the
 * critical impact parameter sqrt(27) M (architecture.md section 10; T02's `photonOrbitImpact`
 * returns it). Used only to say how big a hole looks, for markers and labels.
 */
export const SHADOW_RADIUS_M = Math.sqrt(27);

export interface LabelAnchor {
  id: string;
  name: string;
  kind: BodyKind;
  /** Place in the picture as fractions of its width and height, from the top left. */
  x: number;
  y: number;
  /** The same in device pixels from the bottom left, as the overlay's own lines use. */
  px: number;
  py: number;
  /** Radius of the body's picture in device pixels: a hole's shadow, a star's or planet's disc, 0 for a probe. */
  radiusPx: number;
  /** Coordinate distance from the camera, sim lengths. */
  distance: number;
  /** False when the body is behind the camera or outside the picture; the other fields are then not to be used. */
  onScreen: boolean;
}

const spot = new Float64Array(3);

/** The size a body is drawn at, sim lengths: its radius, or for a hole the radius of its shadow. */
export function drawnRadius(snapshot: SimSnapshot, i: number): number {
  const kind = snapshot.meta[i]!.kind;
  if (kind === 'blackhole') return SHADOW_RADIUS_M * Math.max(snapshot.state[i * BODY_STRIDE + OFF_MASS] ?? 0, 0);
  if (kind === 'probe') return 0;
  return Math.max(snapshot.state[i * BODY_STRIDE + OFF_RADIUS] ?? 0, 0);
}

/**
 * Fill `anchor` for body `i`. Returns `anchor.onScreen`. Bodies turned into gas have no anchor
 * of their own (the gas is the picture) and come back off screen.
 */
export function anchorOf(snapshot: SimSnapshot, i: number, view: FlatView, holes: readonly LensingHole[], anchor: LabelAnchor): boolean {
  const meta = snapshot.meta[i]!;
  const s = snapshot.state;
  const k = i * BODY_STRIDE;
  const x = s[k + OFF_POS] ?? 0;
  const y = s[k + OFF_POS + 1] ?? 0;
  const z = s[k + OFF_POS + 2] ?? 0;
  anchor.id = meta.id;
  anchor.name = meta.name;
  anchor.kind = meta.kind;
  anchor.onScreen = false;
  if (meta.ghost || !Number.isFinite(x + y + z)) return false;
  // A hole is not moved by its own lensing, and the others' is not worth a jump of its label;
  // the camera's optics move it as they move its shadow. Everything else is placed as the bodies
  // layer draws it, at the size it is drawn.
  const radius = drawnRadius(snapshot, i);
  let size = 1;
  if (meta.kind === 'blackhole') apparentRel(view, x - view.cx, y - view.cy, z - view.cz, spot);
  else size = placeBody(view, holes, x, y, z, radius, spot);
  const rx = spot[0]!;
  const ry = spot[1]!;
  const rz = spot[2]!;
  const distance = Math.hypot(rx, ry, rz);
  anchor.distance = distance;
  anchor.radiusPx = apparentRadiusPx(view, radius * size, distance);
  if (!projectRel(view, rx, ry, rz, spot)) return false;
  anchor.px = spot[0]!;
  anchor.py = spot[1]!;
  anchor.x = spot[0]! / view.width;
  anchor.y = 1 - spot[1]! / view.height;
  anchor.onScreen = anchor.x >= 0 && anchor.x <= 1 && anchor.y >= 0 && anchor.y <= 1;
  return anchor.onScreen;
}

export function createAnchor(): LabelAnchor {
  return { id: '', name: '', kind: 'probe', x: 0, y: 0, px: 0, py: 0, radiusPx: 0, distance: 0, onScreen: false };
}

const sharedView = createFlatView();
const sharedHoles: LensingHole[] = [];

/**
 * An anchor for every body of the snapshot, in the snapshot's order, into `out` (its entries
 * are reused). `width` and `height` are the picture's size in device pixels. For the app shell:
 * call it after a frame with that frame's snapshot, camera and frame of reference.
 */
export function labelAnchors(snapshot: SimSnapshot, camera: CameraState, frame: RenderFrame, width: number, height: number, out: LabelAnchor[] = []): LabelAnchor[] {
  const n = Math.min(snapshot.n, snapshot.meta.length);
  setFlatView(sharedView, camera, frame, width, height);
  lensingHoles(snapshot, sharedHoles);
  for (let i = 0; i < n; i++) {
    let anchor = out[i];
    if (!anchor) {
      anchor = createAnchor();
      out[i] = anchor;
    }
    anchorOf(snapshot, i, sharedView, sharedHoles, anchor);
  }
  out.length = n;
  return out;
}
