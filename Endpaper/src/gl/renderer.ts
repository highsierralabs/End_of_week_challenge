// Draws the bath with WebGL2.
//
// The truth is the list of operations (src/core/ops.ts); a point's colour is found by running
// them backwards. Doing that for every pixel on every frame costs pixels x operations, which is
// too much once a piece has a thousand drops, so three things work together:
//
//   exact   every operation, per texel, into a label texture. Spread over frames, tile by tile.
//   fold    the newest operations applied on top of labels already there, by resampling them
//           with a filter that never invents a label. Fast, slightly rough at the edges.
//   live    the few operations not yet folded, run per pixel on screen each frame, so a drop
//           spreads and a comb crosses smoothly.
//
// While the visitor works, new operations are live, then folded. Whenever the bath is left
// alone the exact pass replaces the folded labels, so the picture at rest is always the true
// one. Pictures and files for export are always traced exactly, at whatever size is asked.

import { FLOW_ROUNDS, OP_FLOATS, packOp, type Op } from '../core/ops';
import { srgbToLinear } from '../core/inks';
import { BARE, type LabelImage, type Palette, type Rgb } from '../core/types';
import { type Lay, type Sheet } from '../core/gestures';
import { FRAG_BENCH, FRAG_LABELS, FRAG_PRINT, FRAG_SHEET, OPS_TEX_WIDTH, VERT } from './glsl';

/** The label textures reach this far beyond the sheet, so colour pushed off it can come back. */
export const LABEL_MARGIN = 0.2;
const TEXELS_PER_OP = OP_FLOATS / 4;
const TILE = 128;
/**
 * Rounds of the stroke solver while a stroke is live or folded. Half the work of the full count;
 * the difference is a few per cent of area right beside the tine, and the exact pass that runs
 * when the bath is left alone, and every export, use them all.
 */
const LIVE_ROUNDS = 3;

/** What an operation costs a pixel to run backwards, roughly, in units of one drop. */
function costOf(op: Op): number {
  switch (op.kind) {
    case 'stroke': return 2 * LIVE_ROUNDS * op.tines;
    case 'row': return 5 * LIVE_ROUNDS;
    case 'noise': return 4;
    case 'comb': return 2;
    default: return 1;
  }
}

export interface BenchView {
  /** Canvas px of the sheet's top-left corner, and px per sheet unit. */
  x: number;
  y: number;
  scale: number;
}

export interface BenchFrame {
  time: number;
  view: BenchView;
  margin: number;
  /** Eight ripples: x, y, start time, strength. */
  ripples: Float32Array;
  bench: Rgb;
  size: Rgb;
  /** 0..1: the sheet's contact line crossing the bath. */
  lay: number;
  /** How much colour is still on the bath (1 before printing). */
  ghost: number;
  dim: number;
  tool: readonly [number, number, number, number];
}

export interface SheetDraw {
  texture: WebGLTexture;
  /** Centre and half size in canvas px. */
  cx: number;
  cy: number;
  hw: number;
  hh: number;
  turn: number;
  lift: number;
  alpha: number;
}

interface Program {
  program: WebGLProgram;
  uniforms: Map<string, WebGLUniformLocation | null>;
}

interface Target {
  texture: WebGLTexture;
  fbo: WebGLFramebuffer;
  width: number;
  height: number;
}

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  private readonly canvas: HTMLCanvasElement;
  private vao!: WebGLVertexArrayObject;
  private pLabels!: Program;
  private pBench!: Program;
  private pPrint!: Program;
  private pSheet!: Program;

  private opsTex!: WebGLTexture;
  private opsRows = 0;
  private opsData = new Float32Array(0);
  private ops: readonly Op[] = [];
  /** Operations below this index are in the texture as they stand. */
  private clean = 0;

  private sheet: Sheet = { w: 1.5, h: 1 };
  private window: [number, number, number, number] = [0, 0, 1, 1];
  private labels!: Target;
  private spare!: Target;
  private exact!: Target;
  private coarse!: Target;
  private maxLabelSide: number;
  /** Widest block one trace may be asked for. */
  readonly maxTexture: number;

  /** Operations [0, baked) are in `labels`. */
  private baked = 0;
  /** True when `labels` came straight from an exact pass, with nothing folded since. */
  private pristine = true;
  private settle: { target: number; tile: number; tiles: number; cols: number } | null = null;
  /** Work allowed per frame for the exact pass, in texels x operations. Adapts to the device. */
  private budget = 2.5e8;
  private inkLinear = new Float32Array(48);
  private paperLinear: [number, number, number] = [1, 1, 1];
  private paperSrgb: [number, number, number] = [1, 1, 1];
  private lost = false;
  private lay: Lay | null = null;
  onRestored: (() => void) | null = null;

  constructor(canvas: HTMLCanvasElement, opts: { maxLabelSide?: number } = {}) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      antialias: false, alpha: false, depth: false, stencil: false,
      preserveDrawingBuffer: false, powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('This page needs WebGL2, which this browser did not provide.');
    this.gl = gl;
    this.maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    this.maxLabelSide = Math.min(opts.maxLabelSide ?? 3072, this.maxTexture);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      // The targets made for tracing went with the old context; they are made again when asked for.
      this.scratch = null;
      this.labelScratch = null;
      this.init();
      this.allocateLabels();
      this.rebuild();
      this.onRestored?.();
    });
    this.init();
    this.allocateLabels();
  }

  private init(): void {
    const gl = this.gl;
    this.pLabels = this.link(VERT, FRAG_LABELS);
    this.pBench = this.link(VERT, FRAG_BENCH);
    this.pPrint = this.link(VERT, FRAG_PRINT);
    this.pSheet = this.link(VERT, FRAG_SHEET);
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    // One triangle that covers the viewport.
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    for (const p of [this.pLabels, this.pBench, this.pPrint, this.pSheet]) {
      gl.bindAttribLocation(p.program, 0, 'aPos');
    }
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.opsTex = gl.createTexture()!;
    this.opsRows = 0;
    this.clean = 0;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
    gl.disable(gl.DEPTH_TEST);
  }

  private link(vs: string, fs: string): Program {
    const gl = this.gl;
    const compile = (type: number, src: string): WebGLShader => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        throw new Error(`Shader did not compile: ${gl.getShaderInfoLog(sh) ?? ''}`);
      }
      return sh;
    };
    const program = gl.createProgram()!;
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(program, 0, 'aPos');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(`Program did not link: ${gl.getProgramInfoLog(program) ?? ''}`);
    }
    return { program, uniforms: new Map() };
  }

  private u(p: Program, name: string): WebGLUniformLocation | null {
    let loc = p.uniforms.get(name);
    if (loc === undefined) {
      loc = this.gl.getUniformLocation(p.program, name);
      p.uniforms.set(name, loc);
    }
    return loc;
  }

  private makeTarget(width: number, height: number, format: 'rg' | 'rgba', linear = false): Target {
    const gl = this.gl;
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (format === 'rg') gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, width, height, 0, gl.RG, gl.UNSIGNED_BYTE, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const filter = linear ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { texture, fbo, width, height };
  }

  private freeTarget(t: Target | undefined): void {
    if (!t) return;
    this.gl.deleteTexture(t.texture);
    this.gl.deleteFramebuffer(t.fbo);
  }

  /** Longest side of the label textures, in texels. */
  get labelSide(): number {
    return Math.max(this.labels.width, this.labels.height);
  }

  /** Choose the label resolution from the size the sheet is shown at, then rebuild. */
  setResolution(sheetLongSidePx: number): void {
    const want = Math.min(this.maxLabelSide, Math.max(1024, Math.ceil(sheetLongSidePx * 1.6 * (1 + 2 * LABEL_MARGIN) / 256) * 256));
    if (Math.abs(want - this.wantSide) < 256) return;
    this.wantSide = want;
    this.allocateLabels();
    this.rebuild();
  }
  private wantSide = 1536;

  private allocateLabels(): void {
    const { w, h } = this.sheet;
    this.window = [-LABEL_MARGIN, -LABEL_MARGIN, w + 2 * LABEL_MARGIN, h + 2 * LABEL_MARGIN];
    const aspect = this.window[2] / this.window[3];
    const side = this.wantSide;
    const tw = aspect >= 1 ? side : Math.round(side * aspect);
    const th = aspect >= 1 ? Math.round(side / aspect) : side;
    for (const t of [this.labels, this.spare, this.exact, this.coarse]) this.freeTarget(t);
    this.labels = this.makeTarget(tw, th, 'rg');
    this.spare = this.makeTarget(tw, th, 'rg');
    this.exact = this.makeTarget(tw, th, 'rg');
    this.coarse = this.makeTarget(Math.ceil(tw / 4), Math.ceil(th / 4), 'rg');
    this.baked = 0;
    this.pristine = true;
    this.settle = null;
    this.clearTarget(this.labels);
  }

  private clearTarget(t: Target): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.viewport(0, 0, t.width, t.height);
    gl.clearColor(1, 0.5, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  setSheet(sheet: Sheet): void {
    this.sheet = sheet;
    this.allocateLabels();
    this.rebuild();
  }

  setPalette(p: Palette): void {
    this.inkLinear.fill(0);
    p.inks.slice(0, 16).forEach((ink, i) => {
      for (let c = 0; c < 3; c++) this.inkLinear[i * 3 + c] = srgbToLinear(ink.rgb[c]!);
    });
    this.paperLinear = [srgbToLinear(p.paper[0]), srgbToLinear(p.paper[1]), srgbToLinear(p.paper[2])];
    this.paperSrgb = [p.paper[0] / 255, p.paper[1] / 255, p.paper[2] / 255];
  }

  /** How the sheet is laid for the prints traced from now on: rocked, or (null) still. */
  setLay(lay: Lay | null): void {
    this.lay = lay;
  }

  private bindLay(p: Program): void {
    const gl = this.gl;
    const l = this.lay;
    gl.uniform4f(this.u(p, 'uLay'), l?.amp ?? 0, l?.wavelength ?? 1, l?.angle ?? 0, l && l.amp > 0 ? 1 : 0);
    gl.uniform1f(this.u(p, 'uSheetW'), this.sheet.w);
  }

  /** The list of operations to draw. The renderer keeps the reference; say what changed. */
  setOps(ops: readonly Op[]): void {
    this.ops = ops;
    this.changed(0);
  }

  /**
   * Operations from `from` on were added, altered or removed. Changing anything already baked
   * forces a rebuild from the first operation.
   */
  changed(from: number): void {
    this.clean = Math.min(this.clean, from);
    if (from < this.baked) this.rebuild();
    if (this.settle && from < this.settle.target) this.settle = null;
  }

  /** Throw the labels away and start again from the operations: quick and coarse now, exact soon. */
  rebuild(): void {
    this.baked = 0;
    this.pristine = true;
    this.settle = null;
    this.clearTarget(this.labels);
    this.needCoarse = true;
  }
  private needCoarse = false;
  private settleSpent = 0;
  private lastPrepare = 0;

  private upload(): void {
    const gl = this.gl;
    const n = this.ops.length;
    const texelsNeeded = Math.max(1, n * TEXELS_PER_OP);
    const rowsNeeded = Math.ceil(texelsNeeded / OPS_TEX_WIDTH);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.opsTex);
    if (rowsNeeded > this.opsRows) {
      const rows = Math.max(64, rowsNeeded * 2);
      const data = new Float32Array(rows * OPS_TEX_WIDTH * 4);
      data.set(this.opsData.subarray(0, Math.min(this.opsData.length, data.length)));
      this.opsData = data;
      this.opsRows = rows;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, OPS_TEX_WIDTH, rows, 0, gl.RGBA, gl.FLOAT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.clean = 0;
    }
    if (this.clean >= n) { this.clean = n; return; }
    for (let i = this.clean; i < n; i++) packOp(this.ops[i]!, this.opsData, i * OP_FLOATS);
    const row0 = Math.floor(this.clean * TEXELS_PER_OP / OPS_TEX_WIDTH);
    const row1 = Math.floor((n * TEXELS_PER_OP - 1) / OPS_TEX_WIDTH);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row0, OPS_TEX_WIDTH, row1 - row0 + 1, gl.RGBA, gl.FLOAT,
      this.opsData.subarray(row0 * OPS_TEX_WIDTH * 4, (row1 + 1) * OPS_TEX_WIDTH * 4));
    this.clean = n;
  }

  private bindCommon(p: Program, labels: WebGLTexture, rounds: number = FLOW_ROUNDS, window: readonly number[] = this.window): void {
    const gl = this.gl;
    gl.useProgram(p.program);
    gl.uniform1i(this.u(p, 'uRounds'), rounds);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.opsTex);
    gl.uniform1i(this.u(p, 'uOps'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, labels);
    gl.uniform1i(this.u(p, 'uLabels'), 1);
    gl.uniform4f(this.u(p, 'uWindow'), window[0]!, window[1]!, window[2]!, window[3]!);
  }

  private bindFinish(p: Program, size: Rgb): void {
    const gl = this.gl;
    gl.uniform3fv(this.u(p, 'uInk'), this.inkLinear);
    gl.uniform3f(this.u(p, 'uPaper'), this.paperLinear[0], this.paperLinear[1], this.paperLinear[2]);
    gl.uniform3f(this.u(p, 'uSize'), srgbToLinear(size[0]), srgbToLinear(size[1]), srgbToLinear(size[2]));
  }

  /** Write labels for operations [first, last) into `into`, over the whole window or one tile. */
  private drawLabels(into: Target, first: number, last: number, from: Target | null,
    tile?: { x: number; y: number; w: number; h: number }): void {
    const gl = this.gl;
    const p = this.pLabels;
    // Folding goes over labels that are already an approximation, at the live count; anything
    // traced from the first operation is exact.
    this.bindCommon(p, (from ?? this.labels).texture, from && last > first ? LIVE_ROUNDS : FLOW_ROUNDS);
    gl.bindFramebuffer(gl.FRAMEBUFFER, into.fbo);
    const t = tile ?? { x: 0, y: 0, w: into.width, h: into.height };
    gl.viewport(t.x, t.y, t.w, t.h);
    const [wx, wy, ww, wh] = this.window;
    gl.uniform4f(this.u(p, 'uTarget'), wx + ww * t.x / into.width, wy + wh * t.y / into.height,
      ww * t.w / into.width, wh * t.h / into.height);
    gl.uniform1i(this.u(p, 'uFirst'), first);
    gl.uniform1i(this.u(p, 'uLast'), last);
    gl.uniform1i(this.u(p, 'uFromLabels'), from ? 1 : 0);
    gl.uniform1i(this.u(p, 'uPrint'), 0);
    gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Fold operations [baked, to) into the labels. */
  private fold(to: number): void {
    if (to <= this.baked) return;
    this.drawLabels(this.spare, this.baked, to, this.labels);
    const t = this.labels; this.labels = this.spare; this.spare = t;
    this.baked = to;
    this.pristine = false;
  }

  /** Number of operations not yet folded into the labels. */
  get pending(): number {
    return this.ops.length - this.baked;
  }

  /** True when the labels on screen are the exact ones for every operation. */
  get settled(): boolean {
    return this.pristine && this.baked === this.ops.length && !this.needCoarse;
  }

  /**
   * Housekeeping before a frame is drawn. `stable` is the number of leading operations that will
   * not change again (a drop still spreading is not stable); `idle` says the visitor's hands are
   * off the bath, so the exact pass may run. Operations are folded once those still live cost a
   * pixel more than `liveLimit` drops' worth.
   */
  prepare(stable: number, idle: boolean, liveLimit: number): void {
    if (this.lost) return;
    this.upload();
    const n = this.ops.length;
    stable = Math.min(stable, n);
    if (this.needCoarse) {
      // A quarter-size exact pass, enlarged: something true to look at straight away.
      this.needCoarse = false;
      if (stable > 0) {
        this.drawLabels(this.coarse, 0, stable, null);
        this.drawLabelsFrom(this.labels, this.coarse);
      }
      this.baked = stable;
      this.pristine = stable === 0;
    }
    let live = 0;
    for (let i = this.baked; i < n && live <= liveLimit; i++) live += costOf(this.ops[i]!);
    if (live > liveLimit || (idle && stable > this.baked)) this.fold(stable);
    if (idle && !this.pristine && !this.settle && stable === n && n > 0) {
      const cols = Math.ceil(this.exact.width / TILE);
      const rows = Math.ceil(this.exact.height / TILE);
      this.settle = { target: n, tile: 0, tiles: cols * rows, cols };
      this.settleSpent = 0;
    }
    // Time counts only while frames are coming: a tab left in the background is not a slow device.
    const now = performance.now();
    if (this.settle && idle && now - this.lastPrepare < 400) this.settleSpent += now - this.lastPrepare;
    this.lastPrepare = now;
    // A device that has not got half way in six seconds of work will take longer than anyone
    // waits: halve the labels' resolution (a quarter of the work) and start from the coarse pass.
    if (this.settle && idle && this.wantSide > 1024 && this.settleSpent > 6000
      && this.settle.tile < this.settle.tiles / 2) {
      this.maxLabelSide = Math.max(1024, Math.round(this.wantSide / 512) * 256);
      this.wantSide = this.maxLabelSide;
      this.allocateLabels();
      this.rebuild();
      return;
    }
    if (this.settle && idle) this.settleStep();
  }

  /** Copy labels from a smaller texture, enlarging without blending. */
  private drawLabelsFrom(into: Target, from: Target): void {
    this.drawLabels(into, 0, 0, from);
  }

  private settleStep(): void {
    const s = this.settle!;
    const perTile = TILE * TILE * Math.max(1, s.target);
    let n = Math.max(1, Math.floor(this.budget / perTile));
    while (n-- > 0 && s.tile < s.tiles) {
      const tx = (s.tile % s.cols) * TILE;
      const ty = Math.floor(s.tile / s.cols) * TILE;
      this.drawLabels(this.exact, 0, s.target, null, {
        x: tx, y: ty, w: Math.min(TILE, this.exact.width - tx), h: Math.min(TILE, this.exact.height - ty),
      });
      s.tile++;
    }
    if (s.tile >= s.tiles) {
      const t = this.labels; this.labels = this.exact; this.exact = t;
      this.baked = s.target;
      this.pristine = true;
      this.settle = null;
    }
  }

  /** Fraction of the exact pass done, or 1 when none is running. */
  get settleProgress(): number {
    return this.settle ? this.settle.tile / this.settle.tiles : 1;
  }

  /** Tell the renderer how long the last frame took, so the exact pass can pace itself. */
  pace(frameMs: number): void {
    if (!this.settle) return;
    if (frameMs > 34) this.budget = Math.max(1.5e7, this.budget * 0.6);
    else if (frameMs < 20) this.budget = Math.min(6e9, this.budget * 1.25);
  }

  resize(width: number, height: number): void {
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
  }

  drawBench(f: BenchFrame): void {
    if (this.lost) return;
    const gl = this.gl;
    const p = this.pBench;
    this.bindCommon(p, this.labels.texture, LIVE_ROUNDS);
    this.bindFinish(p, f.size);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.uniform2f(this.u(p, 'uResolution'), this.canvas.width, this.canvas.height);
    gl.uniform3f(this.u(p, 'uView'), f.view.x, f.view.y, f.view.scale);
    gl.uniform2f(this.u(p, 'uSheet'), this.sheet.w, this.sheet.h);
    gl.uniform1f(this.u(p, 'uMargin'), f.margin);
    gl.uniform1i(this.u(p, 'uFirst'), this.baked);
    gl.uniform1i(this.u(p, 'uLast'), this.ops.length);
    gl.uniform1f(this.u(p, 'uTime'), f.time);
    gl.uniform4fv(this.u(p, 'uRipple'), f.ripples);
    gl.uniform3f(this.u(p, 'uBench'), srgbToLinear(f.bench[0]), srgbToLinear(f.bench[1]), srgbToLinear(f.bench[2]));
    gl.uniform1f(this.u(p, 'uLay'), f.lay);
    gl.uniform1f(this.u(p, 'uGhost'), f.ghost);
    gl.uniform1f(this.u(p, 'uDim'), f.dim);
    gl.uniform4f(this.u(p, 'uTool'), f.tool[0], f.tool[1], f.tool[2], f.tool[3]);
    gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Draw a print lying on (or held above) the bench. Call after drawBench. */
  drawSheet(s: SheetDraw): void {
    if (this.lost) return;
    const gl = this.gl;
    const p = this.pSheet;
    gl.useProgram(p.program);
    gl.bindVertexArray(this.vao);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, s.texture);
    gl.uniform1i(this.u(p, 'uPrint'), 0);
    gl.uniform2f(this.u(p, 'uResolution'), this.canvas.width, this.canvas.height);
    gl.uniform4f(this.u(p, 'uRect'), s.cx, s.cy, s.hw, s.hh);
    gl.uniform1f(this.u(p, 'uTurn'), s.turn);
    gl.uniform1f(this.u(p, 'uLift'), s.lift);
    gl.uniform3f(this.u(p, 'uPaperS'), this.paperSrgb[0], this.paperSrgb[1], this.paperSrgb[2]);
    gl.uniform1f(this.u(p, 'uAlpha'), s.alpha);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
  }

  private printPass(into: Target | null, viewport: [number, number, number, number],
    rect: readonly [number, number, number, number], pixel: readonly [number, number],
    o: { count: number; samples: number; grain: number; quick: boolean }): void {
    const gl = this.gl;
    const p = this.pPrint;
    this.bindCommon(p, this.labels.texture);
    this.bindFinish(p, [255, 255, 255]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, into ? into.fbo : null);
    gl.viewport(viewport[0], viewport[1], viewport[2], viewport[3]);
    gl.uniform4f(this.u(p, 'uTarget'), rect[0], rect[1], rect[2], rect[3]);
    gl.uniform2f(this.u(p, 'uPixel'), pixel[0], pixel[1]);
    gl.uniform1i(this.u(p, 'uFirst'), o.quick ? this.baked : 0);
    gl.uniform1i(this.u(p, 'uLast'), o.count);
    gl.uniform1i(this.u(p, 'uSamples'), o.samples);
    gl.uniform1f(this.u(p, 'uGrain'), o.grain);
    this.bindLay(p);
    gl.uniform1i(this.u(p, 'uFromLabels'), o.quick ? 1 : 0);
    gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /**
   * The print as a texture, made at once from the labels on screen: good enough to look at
   * while the exact one is prepared. The caller owns the texture.
   */
  quickPrint(longSide: number, grain = 1): WebGLTexture {
    const gl = this.gl;
    this.upload();
    if (this.ops.length > this.baked) this.fold(this.ops.length);
    const { w, h } = this.sheet;
    const tw = w >= h ? longSide : Math.round(longSide * w / h);
    const th = w >= h ? Math.round(longSide * h / w) : longSide;
    const t = this.makeTarget(tw, th, 'rgba', true);
    this.printPass(t, [0, 0, tw, th], [0, 0, w, h], [w / tw, h / th],
      { count: this.ops.length, samples: 2, grain, quick: true });
    gl.bindTexture(gl.TEXTURE_2D, t.texture);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.deleteFramebuffer(t.fbo);
    return t.texture;
  }

  /** A texture from RGBA pixels given top row first, with mipmaps. The caller owns it. */
  uploadPrint(pixels: Uint8Array, width: number, height: number): WebGLTexture {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  /** Pixel size of a print whose longer side is `longSide`. */
  printSize(longSide: number): { width: number; height: number } {
    const { w, h } = this.sheet;
    return w >= h ? { width: longSide, height: Math.round(longSide * h / w) } : { width: Math.round(longSide * w / h), height: longSide };
  }

  deleteTexture(t: WebGLTexture | null): void {
    if (t) this.gl.deleteTexture(t);
  }

  /**
   * Trace part of the print exactly and return its pixels: RGBA, top row first.
   * `rect` is in sheet units; the block is outW x outH pixels of an image whose pixels are
   * `pixel` sheet units across. Keep blocks small: one draw should stay well under a second.
   */
  tracePrint(rect: readonly [number, number, number, number], outW: number, outH: number,
    o: { samples: number; grain: number; count?: number }): Uint8Array {
    const gl = this.gl;
    if (outW > this.maxTexture || outH > this.maxTexture) throw new Error('A block is larger than this device can draw.');
    this.upload();
    if (!this.scratch || this.scratch.width < outW || this.scratch.height < outH) {
      this.freeTarget(this.scratch ?? undefined);
      this.scratch = this.makeTarget(Math.max(outW, 256), Math.max(outH, 256), 'rgba');
    }
    const t = this.scratch;
    this.printPass(t, [0, 0, outW, outH], rect, [rect[2] / outW, rect[3] / outH],
      { count: o.count ?? this.ops.length, samples: o.samples, grain: o.grain, quick: false });
    const raw = new Uint8Array(outW * outH * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.readPixels(0, 0, outW, outH, gl.RGBA, gl.UNSIGNED_BYTE, raw);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    // The framebuffer's first row is the bottom of the picture.
    const out = new Uint8Array(raw.length);
    const stride = outW * 4;
    for (let y = 0; y < outH; y++) out.set(raw.subarray((outH - 1 - y) * stride, (outH - y) * stride), y * stride);
    return out;
  }
  private scratch: Target | null = null;
  private labelScratch: Target | null = null;

  /**
   * Trace part of the pattern exactly as labels, one byte per pixel, top row first: an ink
   * index, or BARE. `rect` is in sheet units: of the bath, or with `print` of the print
   * (the mirror image of the bath, as the sheet was laid).
   */
  traceLabels(rect: readonly [number, number, number, number], outW: number, outH: number,
    print: boolean, count = this.ops.length): Uint8Array {
    const gl = this.gl;
    if (outW > this.maxTexture || outH > this.maxTexture) throw new Error('A block is larger than this device can draw.');
    this.upload();
    if (!this.labelScratch || this.labelScratch.width < outW || this.labelScratch.height < outH) {
      this.freeTarget(this.labelScratch ?? undefined);
      this.labelScratch = this.makeTarget(Math.max(outW, 256), Math.max(outH, 256), 'rg');
    }
    const t = this.labelScratch;
    const p = this.pLabels;
    this.bindCommon(p, this.labels.texture);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.viewport(0, 0, outW, outH);
    gl.uniform4f(this.u(p, 'uTarget'), rect[0], rect[1], rect[2], rect[3]);
    gl.uniform1i(this.u(p, 'uPrint'), print ? 1 : 0);
    this.bindLay(p);
    gl.uniform1i(this.u(p, 'uFirst'), 0);
    gl.uniform1i(this.u(p, 'uLast'), count);
    gl.uniform1i(this.u(p, 'uFromLabels'), 0);
    gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const raw = new Uint8Array(outW * outH * 4);
    gl.readPixels(0, 0, outW, outH, gl.RGBA, gl.UNSIGNED_BYTE, raw);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const out = new Uint8Array(outW * outH);
    for (let i = 0; i < out.length; i++) out[i] = raw[i * 4]!;
    return out;
  }

  /**
   * Run fn with another piece in place of the bench's (its operations, colours and sheet), then
   * put everything back. For tracing pictures of pieces that are not on the bench.
   */
  withPiece<T>(ops: readonly Op[], palette: Palette, sheet: Sheet, lay: Lay | null, fn: () => T): T {
    const gl = this.gl;
    const saved = {
      lay: this.lay,
      ops: this.ops, data: this.opsData, rows: this.opsRows, clean: this.clean, tex: this.opsTex,
      ink: this.inkLinear.slice(), paper: this.paperLinear, paperS: this.paperSrgb, sheet: this.sheet,
    };
    this.ops = ops;
    this.opsData = new Float32Array(0);
    this.opsRows = 0;
    this.clean = 0;
    this.opsTex = gl.createTexture()!;
    this.sheet = sheet;
    this.lay = lay;
    this.setPalette(palette);
    try {
      return fn();
    } finally {
      gl.deleteTexture(this.opsTex);
      this.ops = saved.ops;
      this.opsData = saved.data;
      this.opsRows = saved.rows;
      this.clean = saved.clean;
      this.opsTex = saved.tex;
      this.inkLinear = saved.ink;
      this.paperLinear = saved.paper;
      this.paperSrgb = saved.paperS;
      this.sheet = saved.sheet;
      this.lay = saved.lay;
    }
  }

  /** How many texel-operations one traced block of the given size costs, for pacing exports. */
  costOf(pixels: number, samples: number): number {
    return pixels * samples * samples * Math.max(1, this.ops.length);
  }

  get isLost(): boolean {
    return this.lost;
  }
}

/** An empty label image, every pixel bare. */
export function blankLabels(width: number, height: number): LabelImage {
  return { width, height, data: new Uint8Array(width * height).fill(BARE) };
}
