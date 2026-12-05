// The embedding diagram as render layers (plan T36): `embed`, the funnels, their special rings and
// the bodies' markers in the scene stage, and `embed.label`, the words that say it is a diagram,
// in the overlay stage. The registry finds this file by its name. Off by default: the switch is
// `embedSettings` (settings.ts), set from the panel in src/ui/embed.
//
// The one thing to know before changing anything: nothing is built until the diagram is first
// switched on, and nothing is drawn until its programs have linked, so the layer costs the
// startup nothing. The funnels are drawn with straight-line perspective and depth-tested against
// the pipeline's depth (the lens picture's hit distance and the bodies), so the shadow is never
// covered; a second, faint pass draws what lies behind a bright lens-stage hit (the disk) and
// nothing behind a dark one (the shadow).
import { type FrameContext, type RenderLayer, type RenderLayerDef } from '../../contracts/render';
import { type DataTexture, type Geometry, type Gfx, type Program } from '../../gfx/index';
import { EMBED_TABLE_LENGTH } from '../../physics/embed/embedding';
import { OVERLAY_STYLES } from '../../ui/kit/overlays';
import { HDR_SAFE_CHUNK, SCENE_DEPTH_CHUNK } from '../pipeline/index';
import { exposureFactor, postControls } from '../post/index';
import { createFlatView, pixelScale, relToCamera, setFlatView, type FlatView } from '../bodies/view';
import { LABEL_FRAG, LABEL_VERT } from '../gw/gw.glsl';
import { LABEL_TOP_PX } from '../gw/layer';
import { EMBED_LINE_FRAG, EMBED_LINE_VERT, EMBED_MARK_FRAG, EMBED_MARK_VERT, EMBED_ZETA_CHUNK } from './embed.glsl';
import { EMBED_HOLES, EMBED_MAX_MARKERS, embedFrame, type EmbedFrame } from './frame';
import { embedLabelLines } from './label';
import { EMBED_BAND_VERTICES, bandsFor, funnelMesh, ringMesh } from './mesh';
import { embedSettings } from './settings';

/** Radiance of the funnel's brightest lines (T26's grid uses 0.32, T16's trails 0.3). */
export const EMBED_RADIANCE = 0.34;
/** Radiance of the special rings, which carry the kit's overlay colours. */
export const EMBED_RING_RADIANCE = 0.7;
/** Radiance and size (CSS pixels) of a body's marker. */
export const EMBED_MARKER_RADIANCE = 1.1;
export const EMBED_MARKER_PX = 7;
/** Lens-stage luminance below which a hidden part stays hidden (the shadow) and above which it shows faintly (the disk). */
export const EMBED_GHOST_LEVELS: readonly [number, number] = [0.004, 0.04];
/** The gain that undoes the exposure is kept within these bounds (a lost or wild exposure must not blind the picture). */
export const EMBED_GAIN_RANGE: readonly [number, number] = [1e-4, 1e4];
/** Gap between the wave label (T26) and this one, CSS pixels, when both are shown. */
const LABEL_BELOW_WAVES_PX = 100;

/** A pale cyan, unlike T26's cool white grid. */
const FUNNEL_COLOUR = [0.55 * EMBED_RADIANCE, 0.82 * EMBED_RADIANCE, 1.0 * EMBED_RADIANCE];

/** sRGB component to linear light. */
function linear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** Colours, strengths and dash patterns of the five special rings, in the kit's overlay styles. */
function ringStyle(retrograde: boolean): { colour: Float32Array; alpha: Float32Array; dash: Float32Array; duty: Float32Array } {
  const keys = ['horizon', 'photonOrbit', 'photonOrbit', 'isco', 'isco'] as const;
  const colour = new Float32Array(15);
  keys.forEach((k, i) => {
    const rgb = OVERLAY_STYLES[k].rgb;
    for (let c = 0; c < 3; c++) colour[3 * i + c] = linear(rgb[c]!) * EMBED_RING_RADIANCE;
  });
  const back = retrograde ? 0.5 : 0;
  // Dashes round the circle, and the lit fraction of each: solid horizon, dotted photon orbit,
  // long dashes for the innermost stable orbit (a second cue to the colour, as in T12's styles).
  return {
    colour,
    alpha: new Float32Array([1, 1, back, 1, back]),
    dash: new Float32Array([0, 96, 96, 32, 32]),
    duty: new Float32Array([1, 0.4, 0.4, 0.72, 0.72]),
  };
}

/** Marker colour by kind (linear radiance). */
function markerColour(kind: string, out: Float32Array, o: number, alpha: number): void {
  const c = kind === 'star' ? [1.0, 0.68, 0.32] : kind === 'planet' ? [0.5, 0.8, 1.0] : kind === 'probe' ? [0.9, 0.9, 0.9] : [1.0, 0.55, 0.5];
  for (let i = 0; i < 3; i++) out[o + i] = c[i]! * EMBED_MARKER_RADIANCE * alpha;
}

/** What the scene layer drew last, for the label (same frame, earlier stage). */
const drawn = { holes: 0, exaggeration: 1, requested: 1 };

function registerChunks(gfx: Gfx): void {
  if (!gfx.hasChunk('embedzeta')) gfx.registerChunk('embedzeta', EMBED_ZETA_CHUNK);
  if (!gfx.hasChunk('scenedepth')) gfx.registerChunk('scenedepth', SCENE_DEPTH_CHUNK);
  if (!gfx.hasChunk('hdrsafe')) gfx.registerChunk('hdrsafe', HDR_SAFE_CHUNK);
}

interface Built {
  readonly grid: Program;
  readonly gridGhost: Program;
  readonly rings: Program;
  readonly ringsGhost: Program;
  readonly points: Program;
  readonly pointsGhost: Program;
  readonly drops: Program;
  readonly funnel: Geometry;
  readonly ringGeom: Geometry;
  readonly markGeom: Geometry;
  readonly dropGeom: Geometry;
  readonly table: DataTexture;
  readonly tableData: Float32Array;
  readonly markPos: Float32Array;
  readonly markColour: Float32Array;
  readonly dropPos: Float32Array;
  readonly dropColour: Float32Array;
}

function build(gfx: Gfx): Built {
  registerChunks(gfx);
  const program = (vert: string, frag: string, name: string, defines: Record<string, boolean>): Program => gfx.program(vert, frag, { name, defines });
  const f = funnelMesh();
  const r = ringMesh();
  const tableData = new Float32Array(EMBED_TABLE_LENGTH * EMBED_HOLES);
  const markPos = new Float32Array(3 * EMBED_MAX_MARKERS);
  const markColour = new Float32Array(4 * EMBED_MAX_MARKERS);
  const dropPos = new Float32Array(6 * (EMBED_MAX_MARKERS + EMBED_HOLES));
  const dropColour = new Float32Array(8 * (EMBED_MAX_MARKERS + EMBED_HOLES));
  return {
    grid: program(EMBED_LINE_VERT, EMBED_LINE_FRAG, 'embedding funnel', {}),
    gridGhost: program(EMBED_LINE_VERT, EMBED_LINE_FRAG, 'embedding funnel, hidden part', { EMBED_GHOST: true }),
    rings: program(EMBED_LINE_VERT, EMBED_LINE_FRAG, 'embedding rings', { EMBED_RINGS: true }),
    ringsGhost: program(EMBED_LINE_VERT, EMBED_LINE_FRAG, 'embedding rings, hidden part', { EMBED_RINGS: true, EMBED_GHOST: true }),
    points: program(EMBED_MARK_VERT, EMBED_MARK_FRAG, 'embedding markers', { EMBED_POINTS: true }),
    pointsGhost: program(EMBED_MARK_VERT, EMBED_MARK_FRAG, 'embedding markers, hidden part', { EMBED_POINTS: true, EMBED_GHOST: true }),
    drops: program(EMBED_MARK_VERT, EMBED_MARK_FRAG, 'embedding drop lines', {}),
    funnel: gfx.geometry({ mode: 'lines', attributes: { a_mesh: { data: f.first, size: 2 }, a_cs: { data: f.cs, size: 2 } } }),
    ringGeom: gfx.geometry({ mode: 'lines', attributes: { a_ring: { data: r.first, size: 2 }, a_cs: { data: r.cs, size: 2 } } }),
    markGeom: gfx.geometry({ mode: 'points', attributes: { a_pos: { data: markPos, size: 3 }, a_colour: { data: markColour, size: 4 } }, dynamic: true }),
    dropGeom: gfx.geometry({ mode: 'lines', attributes: { a_pos: { data: dropPos, size: 3 }, a_colour: { data: dropColour, size: 4 } }, dynamic: true }),
    table: gfx.dataTexture({ width: EMBED_TABLE_LENGTH, height: EMBED_HOLES, format: 'r32f', data: tableData, filter: 'nearest' }),
    tableData,
    markPos,
    markColour,
    dropPos,
    dropColour,
  };
}

function disposeBuilt(b: Built): void {
  for (const p of [b.grid, b.gridGhost, b.rings, b.ringsGhost, b.points, b.pointsGhost, b.drops]) p.dispose();
  for (const g of [b.funnel, b.ringGeom, b.markGeom, b.dropGeom]) g.dispose();
  b.table.dispose();
}

function createEmbed(gfx: Gfx): RenderLayer {
  let built: Built | null = null;
  let tableKey = '';
  const post = postControls(gfx);
  const prevNormal: [number, number, number] = [0, 0, 1];
  const view: FlatView = createFlatView();
  const rel = new Float64Array(3);
  const u = {
    u_centre: new Float32Array(3 * EMBED_HOLES),
    u_mass: new Float32Array(EMBED_HOLES),
    u_rim: new Float32Array(EMBED_HOLES),
    u_rimZeta: new Float32Array(EMBED_HOLES),
    u_n: new Float32Array(3),
    u_e1: new Float32Array(3),
    u_e2: new Float32Array(3),
    u_right: new Float32Array(3),
    u_up: new Float32Array(3),
    u_fwd: new Float32Array(3),
    u_tan: new Float32Array(2),
    u_colour: new Float32Array(FUNNEL_COLOUR),
    u_invViewport: new Float32Array(2),
    u_ghostLevels: new Float32Array(EMBED_GHOST_LEVELS),
  };
  const ringR = new Float32Array(5);
  const styles = { pro: ringStyle(false), both: ringStyle(true) };

  const ready = (b: Built): boolean => [b.grid, b.gridGhost, b.rings, b.ringsGhost, b.points, b.pointsGhost, b.drops].every((p) => p.ready());

  const uploadTables = (b: Built, fr: EmbedFrame): void => {
    const key = fr.holes.map((h) => h.table.chi).join(',');
    if (key === tableKey) return;
    tableKey = key;
    b.tableData.fill(0);
    fr.holes.forEach((h, k) => {
      for (let j = 0; j < EMBED_TABLE_LENGTH; j++) b.tableData[k * EMBED_TABLE_LENGTH + j] = h.table.zeta[j]!;
    });
    b.table.update(b.tableData);
  };

  return {
    draw(ctx: FrameContext): void {
      const settings = embedSettings.peek();
      drawn.holes = 0;
      if (!settings.on) return;
      if (!built) built = build(gfx);
      const b = built;
      if (!ready(b)) return;
      const fr = embedFrame(ctx.snapshot, ctx.camera.pos, settings.exaggeration, prevNormal);
      if (fr.holes.length === 0) return;
      uploadTables(b, fr);
      setFlatView(view, ctx.camera, ctx.frame, ctx.width, ctx.height);
      const unit = view.unit;
      let nearest = Infinity;
      fr.holes.forEach((h, k) => {
        relToCamera(view, h.centre[0], h.centre[1], h.centre[2], rel);
        u.u_centre[3 * k] = rel[0]!;
        u.u_centre[3 * k + 1] = rel[1]!;
        u.u_centre[3 * k + 2] = rel[2]!;
        u.u_mass[k] = h.mass / unit;
        u.u_rim[k] = h.rim / unit;
        u.u_rimZeta[k] = h.rimZeta;
        nearest = Math.min(nearest, h.rim / unit);
      });
      u.u_n.set(fr.normal);
      u.u_e1.set(fr.e1);
      u.u_e2.set(fr.e2);
      u.u_right.set([view.rx, view.ry, view.rz]);
      u.u_up.set([view.ux, view.uy, view.uz]);
      u.u_fwd.set([view.fx, view.fy, view.fz]);
      u.u_tan[0] = view.tanX;
      u.u_tan[1] = view.tanY;
      u.u_invViewport[0] = 1 / Math.max(1, ctx.width);
      u.u_invViewport[1] = 1 / Math.max(1, ctx.height);
      const scale = pixelScale(gfx.canvas, ctx.width);
      // The picture is exposed after this stage; dividing by last frame's exposure keeps the
      // diagram one brightness on screen (it is a diagram, not light in the scene).
      const exposure = exposureFactor(post.exposureStops, ctx.view.exposureTrim);
      const gain = Math.min(EMBED_GAIN_RANGE[1], Math.max(EMBED_GAIN_RANGE[0], 1 / (exposure > 0 ? exposure : 1)));
      const common = {
        u_gain: gain,
        ...u,
        u_embedTable: b.table.texture,
        u_count: fr.holes.length,
        u_exag: fr.exaggeration,
        u_focal: view.focal,
        u_pixelScale: scale,
        u_near: 1e-6 * nearest,
        u_lensColour: ctx.targets.lens.textures[0] ?? null,
        u_lensDistance: ctx.targets.lensDistance,
      };

      const pass = (ghost: boolean): void => {
        const gl = gfx.gl;
        gfx.state({ blend: 'add', depthTest: true, depthWrite: false });
        // The hidden parts: only fragments behind what is already in the depth buffer.
        if (ghost) gl.depthFunc(gl.GREATER);
        const grid = ghost ? b.gridGhost : b.grid;
        const rings = ghost ? b.ringsGhost : b.rings;
        gfx.uniforms(grid, common);
        gfx.uniforms(rings, common);
        fr.holes.forEach((h, k) => {
          gfx.uniforms(grid, { u_self: k });
          b.funnel.draw(grid, bandsFor(h.rim / h.mass) * EMBED_BAND_VERTICES);
          const style = h.rings.retrograde ? styles.both : styles.pro;
          ringR.set(h.rings.radii);
          gfx.uniforms(rings, { u_self: k, u_ringR: ringR, u_ringColour: style.colour, u_ringAlpha: style.alpha, u_ringDash: style.dash, u_ringDuty: style.duty });
          b.ringGeom.draw(rings);
        });
        if (markers > 0) {
          const points = ghost ? b.pointsGhost : b.points;
          gfx.uniforms(points, common);
          b.markGeom.draw(points, markers);
        }
        if (ghost) gl.depthFunc(gl.LEQUAL);
      };

      // Markers and drop lines, camera-relative, in Float64 until the last step.
      let markers = 0;
      for (const m of fr.markers) {
        const o = markers;
        relToCamera(view, m.marker[0], m.marker[1], m.marker[2], rel);
        b.markPos[3 * o] = rel[0]!;
        b.markPos[3 * o + 1] = rel[1]!;
        b.markPos[3 * o + 2] = rel[2]!;
        b.dropPos[6 * o] = rel[0]!;
        b.dropPos[6 * o + 1] = rel[1]!;
        b.dropPos[6 * o + 2] = rel[2]!;
        relToCamera(view, m.body[0], m.body[1], m.body[2], rel);
        b.dropPos[6 * o + 3] = rel[0]!;
        b.dropPos[6 * o + 4] = rel[1]!;
        b.dropPos[6 * o + 5] = rel[2]!;
        markerColour(m.kind, b.markColour, 4 * o, m.alpha);
        const selected = ctx.selection !== null && ctx.snapshot.meta[m.index]?.id === ctx.selection;
        b.markColour[4 * o + 3] = (selected ? 1.5 : 1) * EMBED_MARKER_PX * scale;
        for (let e = 0; e < 2; e++) {
          markerColour(m.kind, b.dropColour, 8 * o + 4 * e, 0.35);
          b.dropColour[8 * o + 4 * e + 3] = 0.6 * m.alpha;
        }
        markers++;
      }
      // A line from each hole down to its funnel's throat, in the horizon's colour, so the
      // funnel is seen to belong to its hole.
      let drops = markers;
      fr.holes.forEach((h, k) => {
        const o = drops;
        relToCamera(view, h.centre[0], h.centre[1], h.centre[2], rel);
        b.dropPos.set([rel[0]!, rel[1]!, rel[2]!], 6 * o);
        const t = fr.throats[k]!;
        relToCamera(view, t[0], t[1], t[2], rel);
        b.dropPos.set([rel[0]!, rel[1]!, rel[2]!], 6 * o + 3);
        for (let e = 0; e < 2; e++) {
          b.dropColour.set(styles.pro.colour.subarray(0, 3), 8 * o + 4 * e);
          b.dropColour[8 * o + 4 * e + 3] = 0.45;
        }
        drops++;
      });
      if (markers > 0) {
        b.markGeom.set('a_pos', b.markPos);
        b.markGeom.set('a_colour', b.markColour);
      }
      b.dropGeom.set('a_pos', b.dropPos);
      b.dropGeom.set('a_colour', b.dropColour);

      pass(false);
      gfx.uniforms(b.drops, common);
      b.dropGeom.draw(b.drops, 2 * drops);
      pass(true);
      gfx.state();
      drawn.holes = fr.holes.length;
      drawn.exaggeration = fr.exaggeration;
      drawn.requested = fr.requested;
    },
    dispose(): void {
      if (built) disposeBuilt(built);
      built = null;
    },
  };
}

/** A CSS custom property of the page, or the fallback where there is no page (tests, workers). */
function token(name: string, fallback: string): string {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v.length > 0 ? v : fallback;
}

function createLabel(gfx: Gfx): RenderLayer {
  let program: Program | null = null;
  let quad: Geometry | null = null;
  let texture: DataTexture | null = null;
  const canvas: OffscreenCanvas | HTMLCanvasElement | null =
    typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(1, 1) : typeof document !== 'undefined' ? document.createElement('canvas') : null;
  let texW = 0;
  let texH = 0;
  let lastKey = '';
  const rect = new Float32Array(4);
  const viewport = new Float32Array(2);

  const paint = (lines: readonly string[], scale: number): void => {
    if (!canvas) return;
    const g = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!g) return;
    const fontPx = Math.round(12 * scale);
    const font = `${fontPx}px ${token('--font-ui', 'system-ui, sans-serif')}`;
    g.font = font;
    const pad = Math.round(8 * scale);
    const lineH = Math.round(fontPx * 1.45);
    let width = 0;
    for (const line of lines) width = Math.max(width, Math.ceil(g.measureText(line).width));
    texW = Math.max(1, width + 2 * pad);
    texH = Math.max(1, lines.length * lineH + 2 * pad - Math.round(fontPx * 0.45) + Math.round(4 * scale));
    canvas.width = texW;
    canvas.height = texH;
    g.font = font;
    g.clearRect(0, 0, texW, texH);
    g.fillStyle = token('--c-panel', 'rgba(11, 13, 19, 0.9)');
    g.beginPath();
    g.roundRect(0, 0, texW, texH, Math.round(6 * scale));
    g.fill();
    g.textBaseline = 'top';
    lines.forEach((line, i) => {
      g.fillStyle = i === 0 ? token('--c-text', '#e8e6df') : token('--c-text-dim', '#b6b2a8');
      g.fillText(line, pad, pad + i * lineH);
    });
    const image = g.getImageData(0, 0, texW, texH).data;
    // The kit takes texels bottom row first; a canvas gives the top row first.
    const flipped = new Uint8Array(texW * texH * 4);
    const row = texW * 4;
    for (let y = 0; y < texH; y++) flipped.set(image.subarray((texH - 1 - y) * row, (texH - y) * row), y * row);
    if (!texture) texture = gfx.dataTexture({ width: texW, height: texH, format: 'rgba8', data: flipped, filter: 'nearest' });
    else texture.update(flipped, texW, texH);
  };

  return {
    draw(ctx: FrameContext): void {
      if (!embedSettings.peek().on || drawn.holes === 0) return;
      if (!program) {
        program = gfx.program(LABEL_VERT, LABEL_FRAG, { name: 'embedding label' });
        quad = gfx.quads({ a_one: { data: new Float32Array([1]), size: 1 } });
      }
      if (!program.ready() || !quad) return;
      const lines = embedLabelLines(drawn.exaggeration, drawn.holes, drawn.requested);
      if (lines.length === 0) return;
      const scale = pixelScale(gfx.canvas, ctx.width);
      const key = `${scale}|${lines.join('\n')}`;
      if (key !== lastKey) {
        lastKey = key;
        paint(lines, scale);
      }
      if (!texture) return;
      const waves = ctx.view.waves.grid || ctx.view.waves.slice;
      const top = (LABEL_TOP_PX + (waves ? LABEL_BELOW_WAVES_PX : 0)) * scale;
      rect[0] = Math.round((ctx.width - texW) / 2);
      rect[1] = Math.round(ctx.height - top - texH);
      rect[2] = texW;
      rect[3] = texH;
      viewport[0] = ctx.width;
      viewport[1] = ctx.height;
      gfx.state({ blend: 'alpha' });
      gfx.uniforms(program, { u_rect: rect, u_viewport: viewport, u_text: texture.texture });
      quad.draw(program, 1);
      gfx.state();
    },
    dispose(): void {
      program?.dispose();
      quad?.dispose();
      texture?.dispose();
      program = null;
      quad = null;
      texture = null;
    },
  };
}

export const layers: RenderLayerDef[] = [
  { id: 'embed', stage: 'scene', order: 50, create: (gfx: Gfx) => createEmbed(gfx) },
  { id: 'embed.label', stage: 'overlay', order: 91, create: (gfx: Gfx) => createLabel(gfx) },
];
