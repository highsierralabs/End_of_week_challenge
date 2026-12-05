// The science overlays, one layer of the overlay stage (plan T16): the horizon, the ergosphere,
// the photon orbits, the innermost stable orbits, the tidal radius, orbit paths, the spin axis,
// the reference grid, and the small markers that keep an unresolved body findable. The registry
// finds this file by its name.
//
// The one thing to know before changing anything: overlays are DIAGRAMS. They are drawn with
// straight-line perspective at coordinate positions, after tone mapping, in the colours and
// dash patterns of the interface's legend (src/ui/kit/overlays.ts), and they are not bent by
// the hole. The picture underneath is. Near a hole the two disagree on purpose: the horizon's
// wireframe is smaller than the shadow, and that difference is what the note `overlays-diagram`
// explains. Do not "fix" it by lensing the lines.
import { MAX_HOLES } from '../../contracts/physics';
import { type FrameContext, type RenderLayer, type RenderLayerDef } from '../../contracts/render';
import { type ViewSettings } from '../../contracts/scene';
import { BODY_STRIDE, OFF_MASS, OFF_POS, OFF_RADIUS, OFF_VEL, holesOf, type SimSnapshot } from '../../contracts/sim';
import { type Geometry, type Gfx } from '../../gfx/index';
import { holeFrame, type HoleFrame } from '../../physics/kerr/field';
import { horizonRadius } from '../../physics/kerr/radii';
import { OVERLAY_KEYS, OVERLAY_STYLES, type OverlayKey } from '../../ui/kit/overlays';
import { placePoint, type LensingHole } from '../bodies/apparent';
import { PLANET_MIN_PX, bodyTint, linearToSrgb } from '../bodies/appearance';
import { lensingHoles } from '../bodies/pack';
import { apparentRadiusPx, createFlatView, pixelScale, projectRel, setFlatView } from '../bodies/view';
import { anchorOf, createAnchor } from './anchors';
import { DASH_SLOTS, LineBatch, writeDash } from './lines';
import { CONIC_MAX_POINTS, PATH_INNER_WIDE, WINDOW_MAX_PAIRS, conicPath, edgeOnFade, pathWindow, primaryOf, segmentInWindow, type ConicPath } from './orbitPath';
import { createRayPaths } from './rays';
import { circlePoints, ergosphereMesh, ergosphereWire, holeRings, horizonWire, planGrid, tidalRing, type HoleRings, type Wire } from './overlayGeometry';
import { DASH_STYLES, LINE_FRAG, LINE_VERT, SHELL_FRAG, SHELL_VERT } from './overlays.glsl';

/** Id of the physics note that says why the overlays do not line up with the lensed picture. The "diagram" tag links to it. */
export const DIAGRAM_NOTE_ID = 'overlays-diagram';

/**
 * True when any diagram overlay is switched on, which is when the shell shows its "diagram"
 * tag. Trails and labels are not diagrams: a trail is drawn in the scene and a label is text.
 */
export function diagramOverlaysOn(view: ViewSettings): boolean {
  const o = view.overlays;
  return o.horizon || o.ergosphere || o.photonOrbit || o.isco || o.tidalRadius || o.orbitPaths || o.grid || o.spinAxis;
}

/** What the app may set on the overlays from outside a frame. */
export const overlayOptions = {
  /**
   * Sim lengths in one of the visitor's chosen length units (a kilometre, an astronomical unit),
   * so that the grid's rings fall on round numbers of it. Null: gravitational radii of the hole
   * the frame is centred on.
   */
  gridUnit: null as number | null,
};

/** The grid as last drawn, for whoever labels its rings: the spacing in sim lengths and in the unit used. Zero when the grid is off. */
export const gridDrawn = { step: 0, stepInUnit: 0, rings: 0 };

/** Line width of the diagram lines in CSS pixels, the width the palette's dash lengths are given for. */
export const LINE_WIDTH_PX = 1.5;
/** Opacity of the half of a wireframe that faces away from the camera. */
export const BACK_FADE = 0.3;
/** Holes that get diagrams, heaviest first. */
export const MAX_DIAGRAM_HOLES = 2 * MAX_HOLES;
/** Bodies smaller than this many pixels get a marker ring of this radius (CSS pixels). */
const MARKER_RING_PX = 7;
/** Radius in CSS pixels of the dot that marks a planet too small to see (Rev 4). */
export const PLANET_DOT_PX = 3;
const SOLID = 0;

const styleOf = (key: OverlayKey): number => OVERLAY_KEYS.indexOf(key) + 1;

/** What is kept per hole between frames: shapes that change only when the hole's mass or spin does. */
interface HoleDiagram {
  mass: number;
  chi: [number, number, number];
  frame: HoleFrame;
  horizon: Wire;
  ergosphere: Wire;
  rings: HoleRings;
  /** Spin magnitude the shell's mesh was built for; -1 before the first build. */
  meshSpin: number;
  shell: Geometry | null;
}

function createOverlays(gfx: Gfx): RenderLayer {
  const lineProgram = gfx.program(LINE_VERT, LINE_FRAG, { name: 'overlay lines' });
  const shellProgram = gfx.program(SHELL_VERT, SHELL_FRAG, { name: 'overlay shell' });
  const batch = new LineBatch();
  let seg = batch.seg;
  const lineSpec = (): Parameters<Gfx['quads']>[0] => ({
    a_seg: { data: batch.seg, size: 4 },
    a_run: { data: batch.run, size: 4 },
    a_look: { data: batch.look, size: 4 },
    a_wide: { data: batch.wide, size: 1 },
  });
  let lines = gfx.quads(lineSpec(), true);

  const view = createFlatView();
  const lensing: LensingHole[] = [];
  const diagrams = new Map<string, HoleDiagram>();
  const dash = new Float32Array(DASH_STYLES * DASH_SLOTS);
  let dashScale = -1;
  const viewport = new Float32Array(2);
  const lineUniforms = { u_viewport: viewport, u_dash: dash };
  const shellUniforms = {
    u_center: new Float32Array(3),
    u_ex: new Float32Array(3),
    u_ey: new Float32Array(3),
    u_ez: new Float32Array(3),
    u_scale: 1,
    u_right: new Float32Array(3),
    u_up: new Float32Array(3),
    u_fwd: new Float32Array(3),
    u_tan: new Float32Array(2),
    u_colour: new Float32Array(3),
    u_opacity: 0.16,
  };
  const ring = new Float64Array(97 * 3);
  const conic = new Float64Array(CONIC_MAX_POINTS * 3);
  const conicInfo: ConicPath = { count: 0, closed: false, bodyAt: 0, e: 0, periapsis: 0 };
  const anchor = createAnchor();
  const spot = new Float64Array(3);
  const tint = new Float32Array(3);
  const neutral = OVERLAY_STYLES.orbitPaths.rgb;
  // Tuples handed to the pure builders, overwritten instead of made anew each frame.
  const normal: [number, number, number] = [0, 0, 1];
  const relPos: [number, number, number] = [0, 0, 0];
  const relVel: [number, number, number] = [0, 0, 0];
  const segA: [number, number, number] = [0, 0, 0];
  const segB: [number, number, number] = [0, 0, 0];
  const segPairs = new Float64Array(2 * WINDOW_MAX_PAIRS);
  let seenRev = -1;

  const diagramOf = (id: string, hole: Parameters<typeof holeFrame>[0]): HoleDiagram => {
    let d = diagrams.get(id);
    if (d && d.mass === hole.mass && d.chi[0] === hole.chi[0] && d.chi[1] === hole.chi[1] && d.chi[2] === hole.chi[2]) return d;
    const frame = holeFrame(hole);
    const next: HoleDiagram = {
      mass: hole.mass,
      chi: [hole.chi[0], hole.chi[1], hole.chi[2]],
      frame,
      horizon: horizonWire(hole),
      ergosphere: ergosphereWire(hole),
      rings: holeRings(frame.hole),
      meshSpin: d ? d.meshSpin : -1,
      shell: d ? d.shell : null,
    };
    d = next;
    diagrams.set(id, d);
    return d;
  };

  /** A wireframe about the point `c` (the hole relative to the camera, sim lengths); the half that faces away is fainter. */
  const drawWire = (wire: Wire, cx: number, cy: number, cz: number): void => {
    const u = view.unit;
    for (let s = 0; s < wire.strips.length; s += 2) {
      const first = wire.strips[s]!;
      const count = wire.strips[s + 1]!;
      for (let i = 0; i < count; i++) {
        const o = (first + i) * 3;
        const x = cx + wire.points[o]!;
        const y = cy + wire.points[o + 1]!;
        const z = cz + wire.points[o + 2]!;
        const facing = -(x * wire.normals[o]! + y * wire.normals[o + 1]! + z * wire.normals[o + 2]!);
        const fade = facing > 0 ? 1 : BACK_FADE;
        if (i === 0) batch.moveTo(x / u, y / u, z / u, fade);
        else batch.lineTo(x / u, y / u, z / u, fade);
      }
    }
  };

  /** A polyline of `count` points (offsets from `c`, sim lengths). */
  const drawPoints = (points: Float64Array, count: number, cx: number, cy: number, cz: number): void => {
    const u = view.unit;
    for (let i = 0; i < count; i++) {
      const x = (cx + points[i * 3]!) / u;
      const y = (cy + points[i * 3 + 1]!) / u;
      const z = (cz + points[i * 3 + 2]!) / u;
      if (i === 0) batch.moveTo(x, y, z);
      else batch.lineTo(x, y, z);
    }
  };

  const pen = (key: OverlayKey, alpha: number, half: number): void => {
    const s = OVERLAY_STYLES[key];
    batch.pen(s.rgb[0], s.rgb[1], s.rgb[2], alpha, styleOf(key), half);
  };

  /** Index of the star the tidal ring about a hole is drawn for: the selected body if it is a star, else the star nearest that hole. */
  const tidalStar = (snapshot: SimSnapshot, selection: string | null, hx: number, hy: number, hz: number): number => {
    const s = snapshot.state;
    const n = Math.min(snapshot.n, snapshot.meta.length);
    let best = -1;
    let bestDist = Infinity;
    for (let i = 0; i < n; i++) {
      const meta = snapshot.meta[i]!;
      if (meta.kind !== 'star' || meta.ghost) continue;
      if (selection !== null && meta.id === selection) return i;
      const k = i * BODY_STRIDE;
      const dist = Math.hypot((s[k + OFF_POS] ?? 0) - hx, (s[k + OFF_POS + 1] ?? 0) - hy, (s[k + OFF_POS + 2] ?? 0) - hz);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
    return best;
  };

  const drawShell = (d: HoleDiagram, cx: number, cy: number, cz: number): void => {
    const spin = Math.abs(d.frame.hole.a) / Math.max(d.frame.hole.mass, 1e-300);
    if (!d.shell || d.meshSpin !== spin) {
      const mesh = ergosphereMesh(d.frame.hole);
      if (d.shell) {
        d.shell.set('a_pos', mesh.positions);
        d.shell.set('a_nrm', mesh.normals);
      } else d.shell = gfx.geometry({ mode: 'triangles', attributes: { a_pos: { data: mesh.positions, size: 3 }, a_nrm: { data: mesh.normals, size: 3 } } });
      d.meshSpin = spin;
    }
    const u = view.unit;
    const m = d.frame.rot;
    const su = shellUniforms;
    su.u_center[0] = cx / u;
    su.u_center[1] = cy / u;
    su.u_center[2] = cz / u;
    for (let c = 0; c < 3; c++) {
      su.u_ex[c] = m[c]!;
      su.u_ey[c] = m[3 + c]!;
      su.u_ez[c] = m[6 + c]!;
      su.u_colour[c] = OVERLAY_STYLES.ergosphere.rgb[c]!;
    }
    su.u_scale = d.frame.hole.mass / u;
    su.u_right[0] = view.rx;
    su.u_right[1] = view.ry;
    su.u_right[2] = view.rz;
    su.u_up[0] = view.ux;
    su.u_up[1] = view.uy;
    su.u_up[2] = view.uz;
    su.u_fwd[0] = view.fx;
    su.u_fwd[1] = view.fy;
    su.u_fwd[2] = view.fz;
    su.u_tan[0] = view.tanX;
    su.u_tan[1] = view.tanY;
    gfx.uniforms(shellProgram, su);
    d.shell.draw(shellProgram);
  };

  return {
    draw(ctx: FrameContext): void {
      const snapshot = ctx.snapshot;
      const on = ctx.view.overlays;
      const s = snapshot.state;
      const n = Math.min(snapshot.n, snapshot.meta.length);
      setFlatView(view, ctx.camera, ctx.frame, ctx.width, ctx.height);
      lensingHoles(snapshot, lensing);
      const scale = pixelScale(gfx.canvas, ctx.width);
      const half = Math.max(0.5, (LINE_WIDTH_PX / 2) * scale);
      if (scale !== dashScale) {
        writeDash(dash, SOLID, [], scale);
        for (const key of OVERLAY_KEYS) writeDash(dash, styleOf(key), OVERLAY_STYLES[key].dash, scale);
        dashScale = scale;
      }
      batch.reset(view);
      gfx.state({ blend: 'alpha' });
      if (snapshot.rev !== seenRev) {
        // Bodies came or went: drop what was kept for holes that are no longer there.
        seenRev = snapshot.rev;
        for (const [id, d] of diagrams) {
          let alive = false;
          for (let i = 0; i < n; i++) if (snapshot.meta[i]!.id === id && snapshot.meta[i]!.kind === 'blackhole') alive = true;
          if (!alive) {
            d.shell?.dispose();
            diagrams.delete(id);
          }
        }
      }

      // ---- per hole: shell first (it lies under its own lines), then the lines ----
      const anyHoleDiagram = on.horizon || on.ergosphere || on.photonOrbit || on.isco || on.tidalRadius || on.spinAxis;
      const holes = anyHoleDiagram || on.grid ? holesOf(snapshot) : [];
      const drawn = Math.min(holes.length, MAX_DIAGRAM_HOLES);
      for (let h = 0; anyHoleDiagram && h < drawn; h++) {
        const entry = holes[h]!;
        const hole = entry.hole;
        if (!(hole.mass > 0)) continue;
        const cx = hole.pos[0] - view.cx;
        const cy = hole.pos[1] - view.cy;
        const cz = hole.pos[2] - view.cz;
        const d = diagramOf(entry.id, hole);
        const rPlus = horizonRadius(d.frame.hole);
        // A hole whose horizon is under a pixel across is a marker's business, not a diagram's.
        if (apparentRadiusPx(view, rPlus, Math.hypot(cx, cy, cz)) < 0.75 && Math.hypot(cx, cy, cz) > rPlus) continue;
        const spinning = Math.abs(d.frame.hole.a) > 1e-4 * d.frame.hole.mass;
        const axis = d.frame.rot;
        normal[0] = axis[6];
        normal[1] = axis[7];
        normal[2] = axis[8];

        if (on.ergosphere && spinning) {
          drawShell(d, cx, cy, cz);
          pen('ergosphere', 0.9, half);
          drawWire(d.ergosphere, cx, cy, cz);
        }
        if (on.horizon) {
          pen('horizon', 1, half);
          drawWire(d.horizon, cx, cy, cz);
        }
        if (on.photonOrbit) {
          pen('photonOrbit', 1, half);
          drawPoints(circlePoints(normal, Math.hypot(d.rings.photonPrograde, d.frame.hole.a), 96, ring), 97, cx, cy, cz);
          if (spinning) drawPoints(circlePoints(normal, Math.hypot(d.rings.photonRetrograde, d.frame.hole.a), 96, ring), 97, cx, cy, cz);
        }
        if (on.isco) {
          pen('isco', 1, half);
          drawPoints(circlePoints(normal, Math.hypot(d.rings.iscoPrograde, d.frame.hole.a), 96, ring), 97, cx, cy, cz);
          if (spinning) drawPoints(circlePoints(normal, Math.hypot(d.rings.iscoRetrograde, d.frame.hole.a), 96, ring), 97, cx, cy, cz);
        }
        if (on.tidalRadius) {
          const star = tidalStar(snapshot, ctx.selection, hole.pos[0], hole.pos[1], hole.pos[2]);
          if (star >= 0) {
            const k = star * BODY_STRIDE;
            const tidal = tidalRing(hole, s[k + OFF_MASS] ?? 0, s[k + OFF_RADIUS] ?? 0);
            if (tidal.radius > 0) {
              // In the plane the star moves in about this hole; the hole's equator when it is not moving round it.
              const rx = (s[k + OFF_POS] ?? 0) - hole.pos[0];
              const ry = (s[k + OFF_POS + 1] ?? 0) - hole.pos[1];
              const rz = (s[k + OFF_POS + 2] ?? 0) - hole.pos[2];
              const vx = (s[k + OFF_VEL] ?? 0) - hole.vel[0];
              const vy = (s[k + OFF_VEL + 1] ?? 0) - hole.vel[1];
              const vz = (s[k + OFF_VEL + 2] ?? 0) - hole.vel[2];
              let nx = ry * vz - rz * vy;
              let ny = rz * vx - rx * vz;
              let nz = rx * vy - ry * vx;
              const len = Math.hypot(nx, ny, nz);
              if (len > 1e-12 * Math.hypot(rx, ry, rz) * Math.hypot(vx, vy, vz) && len > 0) {
                nx /= len;
                ny /= len;
                nz /= len;
              } else {
                nx = axis[6];
                ny = axis[7];
                nz = axis[8];
              }
              normal[0] = nx;
              normal[1] = ny;
              normal[2] = nz;
              pen(tidal.insideHorizon ? 'alert' : 'tidalRadius', 1, half);
              drawPoints(circlePoints(normal, tidal.radius, 96, ring), 97, cx, cy, cz);
            }
          }
        }
        if (on.spinAxis && spinning) {
          // From three horizon radii below to three above, with an arrowhead where the spin points.
          const reach = 3 * rPlus;
          const u = view.unit;
          const ax = axis[6];
          const ay = axis[7];
          const az = axis[8];
          batch.pen(neutral[0], neutral[1], neutral[2], 0.95, SOLID, half);
          batch.moveTo((cx - ax * reach) / u, (cy - ay * reach) / u, (cz - az * reach) / u);
          batch.lineTo((cx + ax * reach) / u, (cy + ay * reach) / u, (cz + az * reach) / u);
          const tipOk = projectRel(view, cx + ax * reach, cy + ay * reach, cz + az * reach, spot);
          const tx = spot[0]!;
          const ty = spot[1]!;
          if (tipOk && projectRel(view, cx + ax * reach * 0.9, cy + ay * reach * 0.9, cz + az * reach * 0.9, spot)) {
            let dx = tx - spot[0]!;
            let dy = ty - spot[1]!;
            const len = Math.hypot(dx, dy);
            if (len > 1e-3) {
              dx /= len;
              dy /= len;
              const size = 9 * scale;
              batch.moveTo2(tx - (dx * 0.9 - dy * 0.45) * size, ty - (dy * 0.9 + dx * 0.45) * size);
              batch.lineTo2(tx, ty);
              batch.lineTo2(tx - (dx * 0.9 + dy * 0.45) * size, ty - (dy * 0.9 - dx * 0.45) * size);
            }
          }
        }
      }

      // ---- the reference grid: rings and spokes in the equatorial plane of the frame's hole ----
      gridDrawn.step = 0;
      gridDrawn.stepInUnit = 0;
      gridDrawn.rings = 0;
      if (on.grid) {
        let gx = ctx.frame.origin[0];
        let gy = ctx.frame.origin[1];
        let gz = ctx.frame.origin[2];
        let nx = 0;
        let ny = 0;
        let nz = 1;
        let unit = overlayOptions.gridUnit ?? 0;
        for (let h = 0; h < holes.length; h++) {
          const entry = holes[h]!;
          if (entry.id !== ctx.frame.holeId) continue;
          const rot = holeFrame(entry.hole).rot;
          gx = entry.hole.pos[0];
          gy = entry.hole.pos[1];
          gz = entry.hole.pos[2];
          nx = rot[6];
          ny = rot[7];
          nz = rot[8];
          if (!(unit > 0)) unit = entry.hole.mass;
        }
        if (!(unit > 0)) unit = view.unit;
        const cx = gx - view.cx;
        const cy = gy - view.cy;
        const cz = gz - view.cz;
        const plan = planGrid(Math.hypot(cx, cy, cz), unit);
        gridDrawn.step = plan.step;
        gridDrawn.stepInUnit = plan.stepInUnit;
        gridDrawn.rings = plan.rings;
        normal[0] = nx;
        normal[1] = ny;
        normal[2] = nz;
        batch.pen(neutral[0], neutral[1], neutral[2], 0.24, SOLID, Math.max(0.5, 0.5 * scale));
        for (let k = 1; k <= plan.rings; k++) drawPoints(circlePoints(normal, k * plan.step, 96, ring), 97, cx, cy, cz);
        const u = view.unit;
        circlePoints(normal, 1, 96, ring);
        for (let k = 0; k < plan.spokes; k++) {
          const o = Math.round((k * 96) / plan.spokes) * 3;
          const inner = plan.step;
          const outer = plan.rings * plan.step;
          batch.moveTo((cx + ring[o]! * inner) / u, (cy + ring[o + 1]! * inner) / u, (cz + ring[o + 2]! * inner) / u);
          // In a few pieces, so that a spoke that leaves the picture is cut near the edge and not at its middle.
          for (let piece = 1; piece <= 8; piece++) {
            const r = inner + ((outer - inner) * piece) / 8;
            batch.lineTo((cx + ring[o]! * r) / u, (cy + ring[o + 1]! * r) / u, (cz + ring[o + 2]! * r) / u);
          }
        }
      }

      // ---- orbit paths: the osculating conic of each body about its primary ----
      if (on.orbitPaths) {
        for (let i = 0; i < n; i++) {
          const meta = snapshot.meta[i]!;
          if (meta.ghost || meta.kind === 'cloud') continue;
          const selected = ctx.selection !== null && meta.id === ctx.selection;
          // Probes can be many: only the one in hand gets a path.
          if (meta.kind === 'probe' && !selected && !meta.piloted) continue;
          const j = primaryOf(snapshot, i);
          if (j < 0) continue;
          const a = i * BODY_STRIDE;
          const b = j * BODY_STRIDE;
          const mu = (s[a + OFF_MASS] ?? 0) + (s[b + OFF_MASS] ?? 0);
          for (let c = 0; c < 3; c++) {
            relPos[c] = (s[a + OFF_POS + c] ?? 0) - (s[b + OFF_POS + c] ?? 0);
            relVel[c] = (s[a + OFF_VEL + c] ?? 0) - (s[b + OFF_VEL + c] ?? 0);
          }
          conicPath(relPos, relVel, mu, conic, conicInfo);
          if (conicInfo.count < 2) continue;
          // Rev 4: a path far larger than the view is a stub round the body, and one seen edge-on is fainter (orbitPath.ts).
          const bx = (s[a + OFF_POS] ?? 0) - view.cx;
          const by = (s[a + OFF_POS + 1] ?? 0) - view.cy;
          const bz = (s[a + OFF_POS + 2] ?? 0) - view.cz;
          let extent = 0;
          for (let q = 0; q < conicInfo.count; q++) {
            extent = Math.max(extent, Math.hypot(conic[q * 3]! - relPos[0], conic[q * 3 + 1]! - relPos[1], conic[q * 3 + 2]! - relPos[2]));
          }
          // Measured against the nearer of the body and what the camera looks at: a body flung far
          // off is still drawn at the scale of the picture, not of its own distance.
          const viewed = Math.hypot(ctx.frame.origin[0] - view.cx, ctx.frame.origin[1] - view.cy, ctx.frame.origin[2] - view.cz);
          let scaleOf = viewed > 0 ? Math.min(Math.hypot(bx, by, bz), viewed) : Math.hypot(bx, by, bz);
          // An open path (the body is leaving, or only passing its primary) is drawn round the
          // body at the scale of its own distance from the primary: its arms are near-straight
          // lines that would otherwise run across the whole picture (the planets swung by the
          // intruding hole, visitor QA 2026-12-05).
          if (!conicInfo.closed) scaleOf = Math.min(scaleOf, Math.hypot(relPos[0], relPos[1], relPos[2]) / PATH_INNER_WIDE);
          const reachWin = pathWindow(extent, scaleOf);
          const px = (s[b + OFF_POS] ?? 0) - view.cx;
          const py = (s[b + OFF_POS + 1] ?? 0) - view.cy;
          const pz = (s[b + OFF_POS + 2] ?? 0) - view.cz;
          const hx = relPos[1] * relVel[2] - relPos[2] * relVel[1];
          const hy = relPos[2] * relVel[0] - relPos[0] * relVel[2];
          const hz = relPos[0] * relVel[1] - relPos[1] * relVel[0];
          const hl = Math.hypot(hx, hy, hz);
          const pl = Math.hypot(px, py, pz);
          const sinElevation = hl > 0 && pl > 0 ? (hx * px + hy * py + hz * pz) / (hl * pl) : 1;
          pen('orbitPaths', (selected ? 1 : 0.6) * edgeOnFade(selected ? 1 : sinElevation), half);
          if (!Number.isFinite(reachWin.outer)) {
            drawPoints(conic, conicInfo.count, px, py, pz);
            continue;
          }
          // A long path: each piece cut to the window round the body, faded by true distance
          // (the vertices of a huge orbit lie far apart, so a fade per vertex would not show).
          const u = view.unit;
          let open = false;
          for (let q = 0; q + 1 < conicInfo.count; q++) {
            for (let c = 0; c < 3; c++) {
              segA[c] = conic[q * 3 + c]! - relPos[c]!;
              segB[c] = conic[(q + 1) * 3 + c]! - relPos[c]!;
            }
            const pairs = segmentInWindow(segA, segB, reachWin, segPairs);
            if (pairs === 0) {
              open = false;
              continue;
            }
            for (let k = 0; k < pairs; k++) {
              const t = segPairs[2 * k]!;
              const fade = segPairs[2 * k + 1]!;
              const x = (px + relPos[0] + segA[0] + t * (segB[0] - segA[0])) / u;
              const y = (py + relPos[1] + segA[1] + t * (segB[1] - segA[1])) / u;
              const z = (pz + relPos[2] + segA[2] + t * (segB[2] - segA[2])) / u;
              // Carry on from the last piece when this one starts where that one ended, so the dashes run on.
              if (k === 0 && !(open && t <= 1e-12)) batch.moveTo(x, y, z, fade);
              else batch.lineTo(x, y, z, fade);
            }
            open = segPairs[2 * (pairs - 1)]! >= 1 - 1e-12;
          }
        }
      }

      // ---- markers: rings round bodies too small to see, probes with a velocity tick, the selection ----
      for (let i = 0; i < n; i++) {
        const meta = snapshot.meta[i]!;
        const selected = ctx.selection !== null && meta.id === ctx.selection;
        const small = meta.kind === 'planet' || meta.kind === 'blackhole';
        if (!selected && !small && meta.kind !== 'probe') continue;
        if (!anchorOf(snapshot, i, view, lensing, anchor)) continue;
        bodyTint(meta.id, meta.kind, meta.color, meta.temperature, tint);
        const r = linearToSrgb(tint[0]!);
        const g = linearToSrgb(tint[1]!);
        const b = linearToSrgb(tint[2]!);
        if (small && anchor.radiusPx < PLANET_MIN_PX) {
          if (meta.kind === 'planet') {
            // Rev 4 (visitor QA, 2026-12-05): a planet reads as a small filled dot of its colour,
            // not a hollow ring; the ring is for the selection. A circle of half the dot's radius
            // drawn with a stroke as wide as the dot fills it.
            const dot = PLANET_DOT_PX * scale;
            batch.pen(r, g, b, 1, SOLID, dot / 2);
            batch.circle2(anchor.px, anchor.py, dot / 2, 12);
          } else {
            batch.pen(r, g, b, 0.8, SOLID, Math.max(0.5, 0.6 * scale));
            batch.circle2(anchor.px, anchor.py, MARKER_RING_PX * scale, 24);
          }
        }
        if (meta.kind === 'probe') {
          const size = 5 * scale;
          batch.pen(r, g, b, 0.95, SOLID, Math.max(0.5, 0.6 * scale));
          batch.moveTo2(anchor.px + size, anchor.py);
          batch.lineTo2(anchor.px, anchor.py + size);
          batch.lineTo2(anchor.px - size, anchor.py);
          batch.lineTo2(anchor.px, anchor.py - size);
          batch.lineTo2(anchor.px + size, anchor.py);
          // The tick points where the probe is going, as the picture shows it.
          const k = i * BODY_STRIDE;
          const vx = s[k + OFF_VEL] ?? 0;
          const vy = s[k + OFF_VEL + 1] ?? 0;
          const vz = s[k + OFF_VEL + 2] ?? 0;
          const speed = Math.hypot(vx, vy, vz);
          if (speed > 0) {
            const ahead = (0.02 * anchor.distance) / speed;
            // The point ahead is placed as the probe itself is (lensing and the camera's optics).
            placePoint(view, lensing, (s[k + OFF_POS] ?? 0) + vx * ahead, (s[k + OFF_POS + 1] ?? 0) + vy * ahead, (s[k + OFF_POS + 2] ?? 0) + vz * ahead, spot);
            if (projectRel(view, spot[0]!, spot[1]!, spot[2]!, spot)) {
              let dx = spot[0]! - anchor.px;
              let dy = spot[1]! - anchor.py;
              const len = Math.hypot(dx, dy);
              if (len > 1e-3) {
                dx /= len;
                dy /= len;
                batch.moveTo2(anchor.px + dx * size, anchor.py + dy * size);
                batch.lineTo2(anchor.px + dx * (size + 12 * scale), anchor.py + dy * (size + 12 * scale));
              }
            }
          }
        }
        if (selected) {
          batch.pen(neutral[0], neutral[1], neutral[2], 0.95, SOLID, half);
          batch.circle2(anchor.px, anchor.py, Math.max(anchor.radiusPx + 6 * scale, 12 * scale), 48);
        }
      }

      // ---- one draw call for every line ----
      if (batch.count > 0) {
        if (batch.seg !== seg) {
          // The arrays grew: the geometry is made again around the new ones.
          lines.dispose();
          lines = gfx.quads(lineSpec(), true);
          seg = batch.seg;
        } else {
          lines.set('a_seg', batch.seg);
          lines.set('a_run', batch.run);
          lines.set('a_look', batch.look);
          lines.set('a_wide', batch.wide);
        }
        viewport[0] = ctx.width;
        viewport[1] = ctx.height;
        gfx.uniforms(lineProgram, lineUniforms);
        lines.draw(lineProgram, batch.count);
      }
      gfx.state();
    },

    dispose(): void {
      lines.dispose();
      for (const d of diagrams.values()) d.shell?.dispose();
      diagrams.clear();
      lineProgram.dispose();
      shellProgram.dispose();
    },
  };
}

export const layers: RenderLayerDef[] = [
  { id: 'overlays', stage: 'overlay', order: 10, create: (gfx: Gfx) => createOverlays(gfx) },
  // Rev 6: traced light rays (rays.ts), in the scene stage after the trails, depth-tested like them.
  { id: 'overlays.rays', stage: 'scene', order: 30, create: (gfx: Gfx) => createRayPaths(gfx) },
];
