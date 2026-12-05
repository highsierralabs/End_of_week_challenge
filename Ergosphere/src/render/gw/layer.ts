// The wave displays as render layers (plan T26): the rippling grid and the coloured slice in the
// scene stage, and the label that prints the exaggeration in the overlay stage. The registry
// finds this file by its name. The tour and the missions ask for `gw.grid` and `gw.slice` by id.
//
// The one thing to know before changing anything: the grid and the slice are drawn with
// straight-line perspective and depth-tested against the lens picture (they write
// `sceneDepth(distance)` like the bodies of plan T16, but write no depth), so a line behind a
// hole's shadow is hidden and the holes are never covered; both fade out within half a
// wavelength of the source. The label must print the factor the grid applies: both read
// `scales.exaggeration` from shared.ts, once per frame.
import { type FrameContext, type RenderLayer, type RenderLayerDef } from '../../contracts/render';
import { type DataTexture, type Geometry, type Gfx, type Program } from '../../gfx/index';
import { HDR_SAFE_CHUNK, SCENE_DEPTH_CHUNK } from '../pipeline/index';
import { createFlatView, pixelScale, setFlatView, type FlatView } from '../bodies/view';
import { latticeRings, planeLattice, type GridShape } from './geometry';
import { GRID_FRAG, GRID_VERT, GW_FIELD_CHUNK, LABEL_FRAG, LABEL_VERT, SLICE_FRAG, SLICE_VERT } from './gw.glsl';
import { GRID_HALF_CELLS, SPACING_PER_WAVELENGTH } from './scale';
import { releaseShared, updateWaveFrame, type WaveFrame } from './shared';
import { compactLabel, cornerLabel, labelLines } from './text';

/** Radiance of a grid line at full brightness (the trails of plan T16 use 0.3). */
export const GRID_RADIANCE = 0.32;
/** Colour of the grid lines, a cool white. */
const GRID_COLOUR = [0.75 * GRID_RADIANCE, 0.85 * GRID_RADIANCE, 1.0 * GRID_RADIANCE];
/** The label's top edge sits this many CSS pixels below the top of the picture, under the app's top bar and its tags. */
export const LABEL_TOP_PX = 104;
/** Type size of the label, CSS pixels: ordinary and compact (text.ts `compactLabel`). */
const LABEL_FONT_PX = 12;
const LABEL_FONT_COMPACT_PX = 10.5;
/** Polish rev (2026-12-05): the one-line label of a short picture, CSS pixels from the picture's left and top edges: under the scene's name, which the top bar (58 px tall on a phone held sideways) holds. */
export const LABEL_CORNER_LEFT_PX = 8;
export const LABEL_CORNER_TOP_PX = 62;


export function registerWaveChunks(gfx: Gfx): void {
  if (!gfx.hasChunk('gwfield')) gfx.registerChunk('gwfield', GW_FIELD_CHUNK);
  if (!gfx.hasChunk('scenedepth')) gfx.registerChunk('scenedepth', SCENE_DEPTH_CHUNK);
  if (!gfx.hasChunk('hdrsafe')) gfx.registerChunk('hdrsafe', HDR_SAFE_CHUNK);
}

/** The camera's axes as the vertex shaders take them. */
function cameraUniforms(view: FlatView, out: { u_right: Float32Array; u_up: Float32Array; u_fwd: Float32Array; u_tan: Float32Array }): void {
  out.u_right.set([view.rx, view.ry, view.rz]);
  out.u_up.set([view.ux, view.uy, view.uz]);
  out.u_fwd.set([view.fx, view.fy, view.fz]);
  out.u_tan[0] = view.tanX;
  out.u_tan[1] = view.tanY;
}

function frameUniforms(fr: WaveFrame): Record<string, number | Float32Array | WebGLTexture | null> {
  return {
    ...fr.history,
    u_src: fr.src,
    u_rStart: fr.rStart,
    u_rFull: fr.rFull,
    u_rOuter: fr.rOuter,
  };
}

/** Counts the kit's users of the shared state, so the texture goes with the last layer. */
const users = new WeakMap<object, number>();
function retain(gfx: Gfx): void {
  users.set(gfx, (users.get(gfx) ?? 0) + 1);
}
function release(gfx: Gfx): void {
  const n = (users.get(gfx) ?? 1) - 1;
  users.set(gfx, n);
  if (n <= 0) releaseShared(gfx);
}

function createGrid(gfx: Gfx): RenderLayer {
  registerWaveChunks(gfx);
  retain(gfx);
  const programs: Record<'planes' | 'lattice', Program> = {
    planes: gfx.program(GRID_VERT, GRID_FRAG, { name: 'wave grid' }),
    lattice: gfx.program(GRID_VERT, GRID_FRAG, { name: 'wave rings', defines: { GW_RINGS: true } }),
  };
  const geometries: Partial<Record<'planes' | 'lattice', Geometry>> = {};
  const shapeOf = (style: 'planes' | 'lattice'): Geometry => {
    let g = geometries[style];
    if (!g) {
      const shape: GridShape = style === 'planes' ? planeLattice(GRID_HALF_CELLS) : latticeRings(GRID_HALF_CELLS);
      g = gfx.geometry({ mode: 'lines', attributes: { a_cell: { data: shape.cell, size: 3 }, a_corner: { data: shape.corner, size: 3 }, a_normal: { data: shape.normal, size: 3 } } });
      geometries[style] = g;
    }
    return g;
  };
  const view = createFlatView();
  const cam = { u_right: new Float32Array(3), u_up: new Float32Array(3), u_fwd: new Float32Array(3), u_tan: new Float32Array(2) };
  const colour = new Float32Array(GRID_COLOUR);
  return {
    draw(ctx: FrameContext): void {
      if (!ctx.view.waves.grid) return;
      const fr = updateWaveFrame(gfx, ctx);
      if (!fr.active) return;
      setFlatView(view, ctx.camera, ctx.frame, ctx.width, ctx.height);
      cameraUniforms(view, cam);
      const style = ctx.view.waves.gridStyle === 'lattice' ? 'lattice' : 'planes';
      const program = programs[style];
      gfx.state({ blend: 'add', depthTest: true, depthWrite: false });
      gfx.uniforms(program, {
        ...frameUniforms(fr),
        ...cam,
        u_e1: fr.e1,
        u_e2: fr.e2,
        u_e3: fr.e3,
        u_spacing: fr.spacing,
        u_gain: fr.gain,
        u_maxShift: fr.maxShift,
        u_colour: colour,
      });
      shapeOf(style).draw(program);
      gfx.state();
    },
    dispose(): void {
      programs.planes.dispose();
      programs.lattice.dispose();
      geometries.planes?.dispose();
      geometries.lattice?.dispose();
      release(gfx);
    },
  };
}

function createSlice(gfx: Gfx): RenderLayer {
  registerWaveChunks(gfx);
  retain(gfx);
  const program = gfx.program(SLICE_VERT, SLICE_FRAG, { name: 'wave slice' });
  const quad = gfx.quads({ a_one: { data: new Float32Array([1]), size: 1 } });
  const view = createFlatView();
  const cam = { u_right: new Float32Array(3), u_up: new Float32Array(3), u_fwd: new Float32Array(3), u_tan: new Float32Array(2) };
  const a = new Float32Array(3);
  const b = new Float32Array(3);
  return {
    draw(ctx: FrameContext): void {
      if (!ctx.view.waves.slice) return;
      const fr = updateWaveFrame(gfx, ctx);
      if (!fr.active) return;
      setFlatView(view, ctx.camera, ctx.frame, ctx.width, ctx.height);
      cameraUniforms(view, cam);
      const power = ctx.view.waves.sliceScalar === 'power';
      if (power) {
        // A plane through the orbit's axis, turned to face the camera: the energy's pattern in
        // latitude (strongest along the axis) is what there is to see.
        const e3 = fr.e3;
        let mx = view.fx;
        let my = view.fy;
        let mz = view.fz;
        const d = mx * e3[0]! + my * e3[1]! + mz * e3[2]!;
        mx -= d * e3[0]!;
        my -= d * e3[1]!;
        mz -= d * e3[2]!;
        const l = Math.hypot(mx, my, mz);
        if (l > 1e-6) {
          mx /= l;
          my /= l;
          mz /= l;
          // In-plane direction across the view: e3 x m.
          a.set([e3[1]! * mz - e3[2]! * my, e3[2]! * mx - e3[0]! * mz, e3[0]! * my - e3[1]! * mx]);
        } else {
          a.set(fr.e1);
        }
        b.set(e3);
      } else {
        a.set(fr.e1);
        b.set(fr.e2);
      }
      gfx.state({ blend: 'premultiplied', depthTest: true, depthWrite: false });
      gfx.uniforms(program, {
        ...frameUniforms(fr),
        ...cam,
        u_a: a,
        u_b: b,
        u_mode: power ? 1 : 0,
        u_axis: fr.e3,
        u_plusNorm: fr.plusNorm,
        u_fluxNorm: fr.fluxNorm,
        // Rev (visitor QA 3): faded in front of the lens pass's surface over the distance the slice
        // fades in from the source (about a wavelength), so a hole's shadow is never cut by a line.
        u_lensDistance: ctx.targets.lensDistance,
        u_frontFade: fr.rFull,
      });
      quad.draw(program, 1);
      gfx.state();
    },
    dispose(): void {
      program.dispose();
      quad.dispose();
      release(gfx);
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
  registerWaveChunks(gfx);
  retain(gfx);
  const program = gfx.program(LABEL_VERT, LABEL_FRAG, { name: 'wave label' });
  const quad = gfx.quads({ a_one: { data: new Float32Array([1]), size: 1 } });
  const canvas: OffscreenCanvas | HTMLCanvasElement | null =
    typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(1, 1) : typeof document !== 'undefined' ? document.createElement('canvas') : null;
  let texture: DataTexture | null = null;
  let texW = 0;
  let texH = 0;
  let lastText = '';
  const rect = new Float32Array(4);
  const viewport = new Float32Array(2);

  const paint = (lines: readonly string[], scale: number, compact: boolean): void => {
    if (!canvas) return;
    const g = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!g) return;
    const fontPx = Math.round((compact ? LABEL_FONT_COMPACT_PX : LABEL_FONT_PX) * scale);
    const font = `${fontPx}px ${token('--font-ui', 'system-ui, sans-serif')}`;
    g.font = font;
    const pad = Math.round((compact ? 6 : 8) * scale);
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
    const radius = Math.round(6 * scale);
    g.beginPath();
    g.roundRect(0, 0, texW, texH, radius);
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
      const waves = ctx.view.waves;
      if (!waves.grid && !waves.slice) return;
      const fr = updateWaveFrame(gfx, ctx);
      const scale = pixelScale(gfx.canvas, ctx.width);
      const compact = compactLabel(ctx.width / scale, ctx.height / scale);
      const corner = cornerLabel(ctx.width / scale, ctx.height / scale);
      const lines = labelLines({
        compact,
        corner,
        grid: waves.grid,
        gridStyle: waves.gridStyle,
        slice: waves.slice,
        sliceScalar: waves.sliceScalar,
        active: fr.active,
        exaggeration: fr.scales.exaggeration,
        manual: fr.scales.manual,
        spacing: fr.scales.spacing,
        wavelength: fr.scales.spacing / SPACING_PER_WAVELENGTH,
      });
      if (lines.length === 0) return;
      const key = `${scale}|${compact}|${lines.join('\n')}`;
      if (key !== lastText) {
        lastText = key;
        paint(lines, scale, compact);
      }
      if (!texture) return;
      rect[0] = corner ? Math.round(LABEL_CORNER_LEFT_PX * scale) : Math.round((ctx.width - texW) / 2);
      rect[1] = Math.round(ctx.height - (corner ? LABEL_CORNER_TOP_PX : LABEL_TOP_PX) * scale - texH);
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
      program.dispose();
      quad.dispose();
      texture?.dispose();
      release(gfx);
    },
  };
}

export const layers: RenderLayerDef[] = [
  { id: 'gw.slice', stage: 'scene', order: 60, create: (gfx: Gfx) => createSlice(gfx) },
  { id: 'gw.grid', stage: 'scene', order: 61, create: (gfx: Gfx) => createGrid(gfx) },
  { id: 'gw.label', stage: 'overlay', order: 90, create: (gfx: Gfx) => createLabel(gfx) },
];
