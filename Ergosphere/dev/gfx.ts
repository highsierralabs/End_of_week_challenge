// The kit's dev page: the capability report, a chunk-include example, a ping-pong target, and a
// check of every part of the kit against values computed here on the CPU. It is how plan T01's
// GPU behaviour is observed: open it in a browser, or drive it from a script through
// `window.gfxDev` (run the checks, lose and restore the context, read the report).
//
// The one thing to know before changing anything: the resources made in `build` are made once
// and deliberately NOT remade after a context loss. The checks that use them pass after a
// restore only if the kit rebuilt them, which is the thing being checked.
import { ChunkRegistry, expandShader } from '../src/gfx/chunks';
import {
  DEMO_BROKEN_CHUNK,
  DEMO_BROKEN_FRAG,
  DEMO_FEEDBACK_FRAG,
  DEMO_HASH_CHUNK,
  DEMO_INCLUDE_FRAG,
  DEMO_PALETTE_CHUNK,
  DEMO_PATTERN_FRAG,
  DEMO_POINTS_FRAG,
  DEMO_POINTS_VERT,
  DEMO_QUADS_FRAG,
  DEMO_QUADS_VERT,
  DEMO_SELFTEST_FRAG,
  DEMO_SHOW_FRAG,
  DEMO_TILE_FRAG,
  DEMO_UNIFORM_FRAG,
  demoHeavyFrag,
} from '../src/gfx/demo.glsl';
import {
  COPY_FRAG,
  FORMATS,
  FULLSCREEN_VERT,
  ShaderError,
  createGfx,
  explainTier,
  readDevice,
  tileCount,
  tileStart,
  type DataTexture,
  type DoubleTarget,
  type Geometry,
  type Gfx,
  type Program,
  type Target,
  type TargetFormat,
} from '../src/gfx/index';

interface Check {
  readonly name: string;
  readonly pass: boolean;
  readonly detail: string;
}

interface Report {
  /** How many times the checks have run. */
  readonly run: number;
  /** Context restores seen so far. */
  readonly restores: number;
  readonly renderer: string | null;
  readonly tier: string;
  readonly caps: Record<string, unknown>;
  readonly checks: readonly Check[];
  readonly allPass: boolean;
  readonly frames: number;
  readonly frameMeanMs: number;
  readonly compileMs: number;
}

interface GfxDev {
  /** Resolves with the first report. */
  readonly ready: Promise<Report>;
  readonly report: Report | null;
  runChecks(): Promise<Report>;
  /** Lose the context, wait, restore it, run the checks again. */
  loseAndRestore(): Promise<Report>;
  /** Compile a shader that is slow on purpose, twice: through `compile()` and through a blocking `use()`. */
  heavyCompile(functions?: number): Promise<HeavyCompile>;
}

interface HeavyCompile {
  readonly functions: number;
  readonly parallel: boolean;
  /** Time for `gfx.program()` to return. */
  readonly startMs: number;
  /** Time from the start until `compile()` resolved. */
  readonly totalMs: number;
  /** Longest stretch the page could not run a timer while `compile()` was waiting. */
  readonly longestBlockMs: number;
  /** Time a second, different shader of the same size takes when `use()` is called at once. */
  readonly blockingUseMs: number;
}

declare global {
  interface Window {
    gfxDev?: GfxDev;
  }
}

const el = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`no #${id}`);
  return node as T;
};

const canvas = el<HTMLCanvasElement>('view');
const statusLine = el<HTMLSpanElement>('status');
canvas.width = 640;
canvas.height = 320;

const gfx: Gfx = createGfx(canvas);

// ---- resources made once ----------------------------------------------------------------

interface Kit {
  include: Program;
  feedback: Program;
  show: Program;
  copy: Program;
  pattern1: Program;
  pattern2: Program;
  pattern4: Program;
  tile: Program;
  points: Program;
  quads: Program;
  uniform: Program;
  trail: DoubleTarget;
  table: DataTexture;
  tableData: Float32Array;
  tableCopy: Target;
  dots: Geometry;
  dotsTarget: Target;
  squares: Geometry;
  squaresTarget: Target;
}

const DOTS = 16;

function build(): Kit {
  gfx.registerChunk('demo_hash', DEMO_HASH_CHUNK);
  gfx.registerChunk('demo_palette', DEMO_PALETTE_CHUNK);
  gfx.registerChunk('demo_broken', DEMO_BROKEN_CHUNK);

  const tableData = new Float32Array(8 * 8 * 4);
  for (let i = 0; i < tableData.length; i++) tableData[i] = Math.fround(Math.sin(i * 0.37) * 1000 + i);

  const position = new Float32Array(DOTS * 2);
  const value = new Float32Array(DOTS);
  for (let i = 0; i < DOTS; i++) {
    // Point i sits on the centre of texel (i, (5 i) mod 16) of a 16 by 16 target.
    position[i * 2] = ((i + 0.5) / DOTS) * 2 - 1;
    position[i * 2 + 1] = ((((5 * i) % DOTS) + 0.5) / DOTS) * 2 - 1;
    value[i] = i + 1;
  }

  // Four quads, one per quadrant, and a fifth over everything to show blending adds up.
  const center = new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5, 0, 0]);
  const half = new Float32Array([0.5, 0.5, 0.5, 0.5, 1]);
  const color = new Float32Array([1, 0, 0, 0, 2, 0, 0, 0, 3, 4, 4, 0, 0.5, 0.5, 0.5]);

  return {
    include: gfx.program(FULLSCREEN_VERT, DEMO_INCLUDE_FRAG, { name: 'include example' }),
    feedback: gfx.program(FULLSCREEN_VERT, DEMO_FEEDBACK_FRAG, { name: 'feedback' }),
    show: gfx.program(FULLSCREEN_VERT, DEMO_SHOW_FRAG, { name: 'show' }),
    copy: gfx.program(FULLSCREEN_VERT, COPY_FRAG, { name: 'copy' }),
    pattern1: gfx.program(FULLSCREEN_VERT, DEMO_PATTERN_FRAG, { name: 'pattern x1', defines: { OUTPUTS: 1 } }),
    pattern2: gfx.program(FULLSCREEN_VERT, DEMO_PATTERN_FRAG, { name: 'pattern x2', defines: { OUTPUTS: 2 } }),
    pattern4: gfx.program(FULLSCREEN_VERT, DEMO_PATTERN_FRAG, { name: 'pattern x4', defines: { OUTPUTS: 4 } }),
    tile: gfx.program(FULLSCREEN_VERT, DEMO_TILE_FRAG, { name: 'tile' }),
    points: gfx.program(DEMO_POINTS_VERT, DEMO_POINTS_FRAG, { name: 'points' }),
    quads: gfx.program(DEMO_QUADS_VERT, DEMO_QUADS_FRAG, { name: 'quads' }),
    uniform: gfx.program(FULLSCREEN_VERT, DEMO_UNIFORM_FRAG, { name: 'uniforms' }),
    trail: gfx.doubleTarget({ width: 256, height: 128, format: 'rgba16f', filter: 'linear' }),
    table: gfx.dataTexture({ width: 8, height: 8, format: 'rgba32f', data: tableData }),
    tableData,
    tableCopy: gfx.target({ width: 8, height: 8, format: 'rgba32f' }),
    dots: gfx.points({ a_position: { data: position, size: 2 }, a_value: { data: value, size: 1 } }),
    dotsTarget: gfx.target({ width: DOTS, height: DOTS, format: 'r32f' }),
    squares: gfx.quads({ a_center: { data: center, size: 2 }, a_half: { data: half, size: 1 }, a_color: { data: color, size: 3 } }),
    squaresTarget: gfx.target({ width: 32, height: 32, format: 'rgba16f', depth: true }),
  };
}

// ---- helpers ----------------------------------------------------------------------------

/** Largest difference between two lists, relative where the expected value is larger than 1. */
function worst(actual: ArrayLike<number>, expected: ArrayLike<number>): number {
  if (actual.length !== expected.length) return Infinity;
  let w = 0;
  for (let i = 0; i < expected.length; i++) {
    const e = expected[i]!;
    const a = actual[i]!;
    if (!Number.isFinite(a)) return Infinity;
    w = Math.max(w, Math.abs(a - e) / Math.max(1, Math.abs(e)));
  }
  return w;
}

const tolerance = (format: TargetFormat): number => (FORMATS[format].bits === 32 ? 1e-6 : FORMATS[format].bits === 16 ? 1e-3 : 0);
const sci = (x: number): string => (x === 0 ? '0' : x.toExponential(1));

async function check(name: string, body: () => Promise<{ pass: boolean; detail: string }>): Promise<Check> {
  try {
    const r = await body();
    return { name, pass: r.pass, detail: r.detail };
  } catch (error) {
    return { name, pass: false, detail: `threw: ${error instanceof Error ? error.message : String(error)}` };
  }
}

/** What DEMO_PATTERN_FRAG writes into attachment k of a target, as readback returns it. */
function patternExpected(format: TargetFormat, width: number, height: number, k: number): Float32Array | Uint8Array {
  const info = FORMATS[format];
  const out = info.float ? new Float32Array(width * height * 4) : new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      const v = info.float ? [x + 0.5, -y * 1000.25, x * y * 0.125 + k, 10000 + x] : [x, y, (x + y * 3 + k) % 256, 255];
      if (info.channels === 1) {
        // A one-channel attachment keeps red only; readback fills green and blue with 0, alpha with 1.
        out[at] = v[0]!;
        out[at + 3] = info.float ? 1 : 255;
      } else {
        out.set(v, at);
      }
    }
  }
  return out;
}

async function roundTrip(kit: Kit, format: TargetFormat | readonly TargetFormat[], count: number, depth: boolean | 'texture' = false): Promise<{ pass: boolean; detail: string }> {
  const target = gfx.target({ width: 16, height: 12, format, count, depth });
  try {
    const program = count === 1 ? kit.pattern1 : count === 2 ? kit.pattern2 : kit.pattern4;
    gfx.state();
    gfx.pass(program, target, { u_bytes: !FORMATS[target.format].float });
    gfx.bind(null);
    let w = 0;
    let pass = true;
    for (let k = 0; k < count; k++) {
      const actual = target.formats[k]!;
      const got = await gfx.readPixelsAsync(target, undefined, k);
      const error = worst(got, patternExpected(actual, 16, 12, k));
      w = Math.max(w, error);
      if (!(error <= tolerance(actual))) pass = false;
    }
    const fell = target.formats.some((f, i) => f !== target.requested[i]);
    return { pass, detail: `got ${target.formats.join(' + ')}${fell ? ' (fallback)' : ''}; worst error ${sci(w)}` };
  } finally {
    target.dispose();
  }
}

// ---- the checks -------------------------------------------------------------------------

async function chunkError(): Promise<{ pass: boolean; detail: string; message: string }> {
  const names = (error: unknown): boolean =>
    error instanceof ShaderError && /demo_broken:3: /.test(error.message) && /> 3 \| {3}return y \+ notDeclaredAnywhere;/.test(error.message);

  // The way a loading screen meets it: compile() rejects.
  const waited = gfx.program(FULLSCREEN_VERT, DEMO_BROKEN_FRAG, { name: 'broken on purpose' });
  let rejected = false;
  try {
    await gfx.compile();
  } catch (error) {
    rejected = names(error);
  }
  waited.dispose();

  // The way a layer meets it: use() throws.
  const broken = gfx.program(FULLSCREEN_VERT, DEMO_BROKEN_FRAG, { name: 'broken on purpose' });
  let message = 'the broken program linked, which it must not';
  let threw = false;
  try {
    broken.use();
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
    threw = names(error);
  }
  broken.dispose();
  const pass = rejected && threw;
  return { pass, detail: pass ? 'compile() rejects and use() throws; the error names demo_broken, line 3, and shows the line' : `compile() rejected with the chunk named: ${String(rejected)}; use() threw with the chunk named: ${String(threw)}`, message };
}

async function selfTest(): Promise<{ pass: boolean; detail: string }> {
  // 300 cases of two texels each: more than one row of the harness's layout.
  const cases = 300;
  const inputs = new Float32Array(cases * 8);
  for (let i = 0; i < inputs.length; i++) inputs[i] = Math.fround(((i * 7919) % 1000) / 37 - 5);
  const got = await gfx.runSelfTest('demo', DEMO_SELFTEST_FRAG, inputs, { texelsIn: 2, outputs: 2 });
  const want = new Float32Array(cases * 8);
  for (let c = 0; c < cases; c++) {
    const a = inputs.subarray(c * 8, c * 8 + 4);
    const b = inputs.subarray(c * 8 + 4, c * 8 + 8);
    want.set([Math.sqrt(Math.max(a[0]!, 0)), a[1]! * a[2]!, a[3]! - b[0]!, c, b[0]! * 2, b[1]! * 2, b[2]! * 2, b[3]! * 2], c * 8);
  }
  const w = worst(got, want);
  return { pass: w <= 1e-6, detail: `${cases} cases, 2 texels in, 2 outputs; worst error against TypeScript ${sci(w)}` };
}

async function tiled(kit: Kit): Promise<{ pass: boolean; detail: string }> {
  const width = 24;
  const height = 50;
  const rows = 7;
  const target = gfx.target({ width, height, format: 'rgba32f' });
  try {
    gfx.state();
    gfx.bind(target);
    gfx.clear(-1, -1, -1, -1);
    let calls = 0;
    gfx.drawTiled(rows, (index) => {
      gfx.uniforms(kit.tile, { u_band: index });
      gfx.drawFullscreen();
      calls++;
    });
    gfx.bind(null);
    const whole = await gfx.readFloatsAsync(target);
    const n = tileCount(height, rows);
    const want = new Float32Array(width * height * 4);
    for (let y = 0; y < height; y++) {
      let band = 0;
      while (tileStart(height, n, band + 1) <= y) band++;
      for (let x = 0; x < width; x++) want.set([x, y, band, 1], (y * width + x) * 4);
    }
    const wholeError = worst(whole, want);

    // Bands 2 and 3 only, as a pass spread over frames would draw: the rest must stay untouched.
    gfx.bind(target);
    gfx.clear(-1, -1, -1, -1);
    gfx.drawTiled(rows, (index) => {
      gfx.uniforms(kit.tile, { u_band: index });
      gfx.drawFullscreen();
    }, 2, 2);
    gfx.bind(null);
    const part = await gfx.readFloatsAsync(target);
    const y0 = tileStart(height, n, 2);
    const y1 = tileStart(height, n, 4);
    for (let y = 0; y < height; y++) {
      if (y >= y0 && y < y1) continue;
      for (let x = 0; x < width; x++) want.set([-1, -1, -1, -1], (y * width + x) * 4);
    }
    const partError = worst(part, want);
    const pass = calls === rows && wholeError === 0 && partError === 0;
    return { pass, detail: `${calls} bands over ${height} rows; every texel drawn once by the right band (error ${sci(wholeError)}); bands 2 to 3 alone leave the rest untouched (error ${sci(partError)})` };
  } finally {
    target.dispose();
  }
}

async function points(kit: Kit): Promise<{ pass: boolean; detail: string }> {
  gfx.state();
  gfx.bind(kit.dotsTarget);
  gfx.clear(0, 0, 0, 0);
  kit.dots.draw(kit.points);
  gfx.bind(null);
  const got = await gfx.readFloatsAsync(kit.dotsTarget);
  const want = new Float32Array(DOTS * DOTS * 4);
  // A cleared one-channel float target reads back as (0, 0, 0, 1).
  for (let i = 0; i < DOTS * DOTS; i++) want[i * 4 + 3] = 1;
  for (let i = 0; i < DOTS; i++) want[(((5 * i) % DOTS) * DOTS + i) * 4] = i + 1;
  const w = worst(got, want);
  return { pass: w === 0 && kit.dots.count === DOTS, detail: `${DOTS} points into ${kit.dotsTarget.format}; each on its own texel with its value (error ${sci(w)})` };
}

async function quads(kit: Kit): Promise<{ pass: boolean; detail: string }> {
  const target = kit.squaresTarget;
  const texel = async (x: number, y: number): Promise<number[]> => Array.from(await gfx.readFloatsAsync(target, { x, y, width: 1, height: 1 }));

  gfx.bind(target);
  gfx.clear(0, 0, 0, 0, true);
  gfx.state({ blend: 'add' });
  gfx.uniforms(kit.quads, { u_depth: 0 });
  kit.squares.draw(kit.quads);
  gfx.state();
  gfx.bind(null);
  // The centre of each quadrant: its own colour plus the grey quad over everything.
  const corners = [await texel(8, 8), await texel(24, 8), await texel(8, 24), await texel(24, 24)];
  const want = [[1.5, 0.5, 0.5, 2], [0.5, 2.5, 0.5, 2], [0.5, 0.5, 3.5, 2], [4.5, 4.5, 0.5, 2]];
  const blendError = worst(corners.flat(), want.flat());

  // Depth: the first quad drawn at depth 0 must hide the same quad drawn again behind it.
  gfx.bind(target);
  gfx.clear(0, 0, 0, 0, true);
  gfx.state({ depthTest: true, depthWrite: true });
  kit.squares.set('a_color', new Float32Array([1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0]));
  gfx.uniforms(kit.quads, { u_depth: 0 });
  kit.squares.draw(kit.quads, 4);
  kit.squares.set('a_color', new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]));
  gfx.uniforms(kit.quads, { u_depth: 0.5 });
  kit.squares.draw(kit.quads, 4);
  gfx.state();
  gfx.bind(null);
  const behind = await texel(8, 8);
  // Put the colours back for the next run.
  kit.squares.set('a_color', new Float32Array([1, 0, 0, 0, 2, 0, 0, 0, 3, 4, 4, 0, 0.5, 0.5, 0.5]));
  const depthError = worst(behind, [1, 0, 0, 1]);
  const pass = blendError <= 1e-3 && depthError === 0;
  return { pass, detail: `5 instanced quads, additive into ${target.format} (error ${sci(blendError)}); a quad behind another is hidden by the depth buffer (error ${sci(depthError)})` };
}

async function uniformCheck(kit: Kit): Promise<{ pass: boolean; detail: string }> {
  const target = gfx.target({ width: 1, height: 1, format: 'rgba32f' });
  try {
    gfx.state();
    gfx.uniforms(kit.uniform, {
      u_list: new Float32Array([1, 2, 3, 4, 5, 6, 0, 0, 0, 10, 11, 12]),
      u_weights: [1, 2, 3],
      // Row-major, as the contracts' Mat3: rows (0,1,0), (0,0,1), (1,0,0) turn (x,y,z) into (y,z,x).
      u_matrix: [0, 1, 0, 0, 0, 1, 1, 0, 0],
      u_pick: 2,
      u_flip: true,
      u_notThere: 1,
    });
    // One element of the array by its own name.
    gfx.uniforms(kit.uniform, { 'u_list[2]': [7, 8, 9] });
    gfx.pass(kit.uniform, target);
    gfx.bind(null);
    const got = await gfx.readFloatsAsync(target);
    const w = worst(got, [8, 9, 7, -321]);
    let refused = false;
    try {
      gfx.uniforms(kit.uniform, { u_matrix: [1, 2, 3] });
    } catch {
      refused = true;
    }
    const noted = kit.uniform.ignored.has('u_notThere');
    return { pass: w === 0 && refused && noted, detail: `vec3 array, one element by name, float array, row-major mat3, int, bool: got ${Array.from(got).join(', ')}; a mat3 given 3 numbers is refused: ${String(refused)}; an unknown name is noted: ${String(noted)}` };
  } finally {
    target.dispose();
  }
}

async function persistent(kit: Kit): Promise<{ pass: boolean; detail: string }> {
  gfx.state();
  gfx.pass(kit.copy, kit.tableCopy, { u_source: kit.table.texture });
  gfx.bind(null);
  const got = await gfx.readFloatsAsync(kit.tableCopy);
  const w = worst(got, kit.tableData);
  return { pass: w === 0, detail: `an 8 by 8 float table uploaded once, copied on the GPU and read back (error ${sci(w)})` };
}

async function filtering(kit: Kit): Promise<{ pass: boolean; detail: string }> {
  const out = gfx.target({ width: 4, height: 1, format: 'rgba32f' });
  const parts: string[] = [];
  let pass = true;
  try {
    for (const format of ['rgba16f', 'rgba32f'] as const) {
      const source = gfx.dataTexture({ width: 2, height: 1, format, data: new Float32Array([0, 0, 0, 0, 2, 2, 2, 2]), filter: 'linear' });
      try {
        gfx.state();
        gfx.pass(kit.copy, out, { u_source: source.texture });
        gfx.bind(null);
        const got = await gfx.readFloatsAsync(out);
        const want = source.filter === 'linear' ? [0, 0.5, 1.5, 2] : [0, 0, 2, 2];
        const w = worst([got[0]!, got[4]!, got[8]!, got[12]!], want);
        if (w > 1e-3) pass = false;
        parts.push(`${format} is sampled ${source.filter} (error ${sci(w)})`);
      } finally {
        source.dispose();
      }
    }
    return { pass, detail: parts.join('; ') };
  } finally {
    out.dispose();
  }
}

async function resizing(kit: Kit): Promise<{ pass: boolean; detail: string }> {
  const target = gfx.target({ width: 4, height: 4, format: 'rgba32f' });
  try {
    const before = target.textures[0];
    target.resize(16, 12);
    const same = target.textures[0] === before && target.width === 16 && target.height === 12;
    gfx.state();
    gfx.pass(kit.pattern1, target, { u_bytes: false });
    gfx.bind(null);
    const w = worst(await gfx.readFloatsAsync(target), patternExpected(target.format, 16, 12, 0));
    const seed = new Float32Array(16 * 12 * 4).map((_, i) => i * 0.5);
    target.write(0, seed);
    const written = worst(await gfx.readFloatsAsync(target), seed);
    return { pass: same && w <= 1e-6 && written === 0, detail: `resized 4x4 to 16x12 keeping its texture: ${String(same)}; drawn and read back (error ${sci(w)}); filled from the CPU and read back (error ${sci(written)})` };
  } finally {
    target.dispose();
  }
}

async function pingPong(kit: Kit): Promise<{ pass: boolean; detail: string }> {
  const a = kit.trail.read;
  kit.trail.swap();
  const swapped = kit.trail.write === a;
  kit.trail.swap();
  // The animation has been feeding the trail; its brightest texel must be an HDR value.
  const texels = await gfx.readFloatsAsync(kit.trail.read);
  let max = 0;
  let lit = 0;
  for (let i = 0; i < texels.length; i += 4) {
    max = Math.max(max, texels[i]!);
    if (texels[i]! > 0.01) lit++;
  }
  const hdr = FORMATS[kit.trail.read.format].float;
  const pass = swapped && lit > 50 && Number.isFinite(max) && (!hdr || max > 1.5);
  return { pass, detail: `${kit.trail.read.format} pair; swap exchanges read and write: ${String(swapped)}; ${lit} texels lit, brightest ${max.toFixed(2)}${hdr ? ' (above 1: the range survives the round trips)' : ''}` };
}

async function canvasCheck(): Promise<{ pass: boolean; detail: string }> {
  // The canvas keeps its picture only until it is shown, so draw and read in one task.
  drawFrame(performance.now());
  const bytes = await gfx.readPixelsAsync(null);
  let lit = 0;
  for (let i = 0; i < bytes.length; i += 4) if (bytes[i]! + bytes[i + 1]! + bytes[i + 2]! > 24) lit++;
  const share = lit / (bytes.length / 4);
  return { pass: share > 0.9, detail: `${Math.round(share * 100)} percent of the canvas is lit after a frame` };
}

async function timerCheck(): Promise<{ pass: boolean; detail: string }> {
  // Give the queries a few frames to come back.
  for (let i = 0; i < 90 && gfx.timers.gpu && gfx.timers.mean('feedback') === null; i++) await nextFrame();
  for (let i = 0; i < 5 && gfx.timers.frameMeanMs === 0; i++) await nextFrame();
  const frame = gfx.timers.frameMeanMs;
  const gpuMs = gfx.timers.mean('feedback');
  const pass = frame > 0 && (!gfx.timers.gpu || gpuMs !== null);
  return { pass, detail: gfx.timers.gpu ? `frame ${frame.toFixed(2)} ms; GPU time of the feedback pass ${gpuMs === null ? 'never arrived' : `${gpuMs.toFixed(3)} ms`}` : `frame ${frame.toFixed(2)} ms; no timer-query extension, so no GPU time per pass` };
}

async function secondKit(): Promise<{ pass: boolean; detail: string }> {
  // A kit of its own on a canvas that is not in the page: made, used and thrown away.
  const other = createGfx(new OffscreenCanvas(8, 8));
  try {
    const program = other.program(FULLSCREEN_VERT, DEMO_TILE_FRAG, { name: 'second kit' });
    const target = other.target({ width: 8, height: 8, format: 'rgba16f' });
    other.state();
    other.pass(program, target, { u_band: 5 });
    other.bind(null);
    const got = await other.readFloatsAsync(target, { x: 3, y: 2, width: 1, height: 1 });
    const w = worst(got, [3, 2, 5, 1]);
    return { pass: w === 0, detail: `made on an OffscreenCanvas, drew and read back (error ${sci(w)}), then disposed` };
  } finally {
    other.dispose();
  }
}

async function heavyCompile(functions = 120): Promise<HeavyCompile> {
  const stretch = async (work: () => Promise<void>): Promise<number> => {
    // A timer that fires as often as the page lets it: the longest gap is the longest block.
    let longest = 0;
    let last = performance.now();
    let running = true;
    const tick = (): void => {
      const now = performance.now();
      longest = Math.max(longest, now - last);
      last = now;
      if (running) setTimeout(tick, 0);
    };
    setTimeout(tick, 0);
    await work();
    running = false;
    return Math.max(longest, performance.now() - last);
  };

  const t0 = performance.now();
  const first = gfx.program(FULLSCREEN_VERT, demoHeavyFrag(functions, Math.random()), { name: 'heavy, compiled in the background' });
  const startMs = performance.now() - t0;
  const longestBlockMs = await stretch(() => gfx.compile());
  const totalMs = performance.now() - t0;
  first.dispose();

  const second = gfx.program(FULLSCREEN_VERT, demoHeavyFrag(functions, Math.random()), { name: 'heavy, used at once' });
  const t1 = performance.now();
  second.use();
  const blockingUseMs = performance.now() - t1;
  second.dispose();
  const result: HeavyCompile = { functions, parallel: gfx.caps.parallelCompile, startMs, totalMs, longestBlockMs, blockingUseMs };
  statusLine.textContent = `Heavy shader (${functions} functions): compile() took ${totalMs.toFixed(0)} ms and blocked the page for ${longestBlockMs.toFixed(0)} ms at most; a blocking use() took ${blockingUseMs.toFixed(0)} ms.`;
  return result;
}

// ---- the picture ------------------------------------------------------------------------

let built: Kit | null = null;
let frames = 0;
let restores = 0;
let runs = 0;
let compileMs = 0;
let lastError = '';
let latest: Report | null = null;

const nextFrame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()));

function drawFrame(now: number): void {
  const kit = built;
  if (!kit || gfx.lost) return;
  const t = now / 1000;
  gfx.timers.frame(now);
  gfx.state();
  gfx.timers.begin('feedback');
  gfx.pass(kit.feedback, kit.trail.write, {
    u_previous: kit.trail.read.textures[0] ?? null,
    u_spot: [0.5 + 0.35 * Math.cos(t * 1.3), 0.5 + 0.3 * Math.sin(t * 1.7)],
    u_gain: 6,
  });
  gfx.timers.end();
  kit.trail.swap();
  gfx.timers.begin('show');
  gfx.pass(kit.include, null, { u_time: t });
  gfx.state({ blend: 'add' });
  gfx.pass(kit.show, null, { u_source: kit.trail.read.textures[0] ?? null });
  gfx.state();
  gfx.timers.end();
  frames++;
}

function loop(now: number): void {
  drawFrame(now);
  requestAnimationFrame(loop);
}

// ---- the report -------------------------------------------------------------------------

function row(table: HTMLTableElement, cells: readonly string[], cls?: string): void {
  const tr = document.createElement('tr');
  cells.forEach((text, i) => {
    const cell = document.createElement(i === 0 ? 'th' : 'td');
    if (i === 0) cell.scope = 'row';
    cell.textContent = text;
    if (cls && i === 1) cell.className = cls;
    tr.append(cell);
  });
  table.append(tr);
}

function show(report: Report): void {
  const capsTable = el<HTMLTableElement>('caps');
  capsTable.replaceChildren();
  row(capsTable, ['Quality tier', report.tier]);
  for (const [key, value] of Object.entries(report.caps)) row(capsTable, [key, Array.isArray(value) ? (value.length ? value.join(' ') : 'none') : String(value)]);

  const checks = el<HTMLTableElement>('checks');
  checks.replaceChildren();
  for (const c of report.checks) row(checks, [c.name, c.pass ? 'pass' : 'FAIL', c.detail], c.pass ? 'pass' : 'fail');

  el<HTMLPreElement>('error').textContent = lastError;
  const failed = report.checks.filter((c) => !c.pass).length;
  statusLine.textContent = `Run ${report.run}: ${failed === 0 ? 'all' : `${report.checks.length - failed} of`} ${report.checks.length} checks pass. Context restored ${report.restores} time(s). Shaders compiled in ${report.compileMs.toFixed(0)} ms.`;
}

async function runChecks(): Promise<Report> {
  if (!built) throw new Error('not built');
  const k = built;
  const checks: Check[] = [];
  checks.push(await check('Canvas picture', canvasCheck));
  checks.push(await check('Chunk error names its chunk', async () => {
    const r = await chunkError();
    lastError = r.message;
    return r;
  }));
  for (const format of ['rgba8', 'rgba16f', 'rgba32f', 'r32f'] as const) {
    for (const count of [1, 4]) checks.push(await check(`Round trip ${format} x${count}`, () => roundTrip(k, format, count)));
  }
  checks.push(await check('Round trip rgba16f + r32f with depth', () => roundTrip(k, ['rgba16f', 'r32f'], 2, true)));
  checks.push(await check('Round trip rgba16f with a depth texture', () => roundTrip(k, 'rgba16f', 1, 'texture')));
  checks.push(await check('Resize and write in place', () => resizing(k)));
  checks.push(await check('Filtering', () => filtering(k)));
  checks.push(await check('Uniforms', () => uniformCheck(k)));
  checks.push(await check('Data texture made once', () => persistent(k)));
  checks.push(await check('Points', () => points(k)));
  checks.push(await check('Instanced quads, blending, depth', () => quads(k)));
  checks.push(await check('Tiled draw', () => tiled(k)));
  checks.push(await check('Shader self-test harness', selfTest));
  checks.push(await check('Ping-pong target', () => pingPong(k)));
  checks.push(await check('Timers', timerCheck));
  checks.push(await check('A second kit, then dispose', secondKit));

  const device = readDevice();
  const pick = explainTier(gfx.caps, device.screen, device.pointer);
  const report: Report = {
    run: ++runs,
    restores,
    renderer: gfx.caps.renderer,
    tier: `${pick.tier}. ${pick.reason}`,
    caps: { ...gfx.caps },
    checks,
    allPass: checks.every((c) => c.pass),
    frames,
    frameMeanMs: gfx.timers.frameMeanMs,
    compileMs,
  };
  show(report);
  latest = report;
  return report;
}

function loseAndRestore(): Promise<Report> {
  const ext = gfx.gl.getExtension('WEBGL_lose_context');
  if (!ext) return Promise.reject(new Error('This browser has no WEBGL_lose_context to simulate a loss with.'));
  return new Promise((resolve, reject) => {
    const framesBefore = frames;
    let sawLost = false;
    let readbackRejected = false;
    const offLost = gfx.onLost(() => {
      offLost();
      sawLost = gfx.lost;
      gfx.readPixelsAsync(null).then(
        () => undefined,
        () => {
          readbackRejected = true;
        },
      );
      statusLine.textContent = 'Context lost. Restoring in half a second.';
      setTimeout(() => ext.restoreContext(), 500);
    });
    const offRestore = gfx.onRestore(() => {
      offRestore();
      restores++;
      // The kit has rebuilt everything; nothing here is remade. Let some frames draw, then check.
      void (async () => {
        try {
          await gfx.compile();
          for (let i = 0; i < 30; i++) await nextFrame();
          const report = await runChecks();
          const redrew: Check = { name: 'Frames drawn after the restore', pass: frames > framesBefore + 20, detail: `${frames - framesBefore} frames since the context was lost` };
          const lostSeen: Check = { name: 'Loss was seen', pass: sawLost && readbackRejected, detail: `kit reported lost: ${String(sawLost)}; a readback during the loss was refused: ${String(readbackRejected)}` };
          const full: Report = { ...report, checks: [...report.checks, redrew, lostSeen], allPass: report.allPass && redrew.pass && lostSeen.pass };
          show(full);
          latest = full;
          resolve(full);
        } catch (error) {
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      })();
    });
    ext.loseContext();
  });
}

async function start(): Promise<Report> {
  const started = performance.now();
  built = build();
  await gfx.compile((done, total) => {
    statusLine.textContent = `Compiling shaders: ${done} of ${total}.`;
  });
  compileMs = performance.now() - started;

  const chunks = new ChunkRegistry();
  chunks.register('demo_hash', DEMO_HASH_CHUNK);
  chunks.register('demo_palette', DEMO_PALETTE_CHUNK);
  el<HTMLPreElement>('expanded').textContent = expandShader(DEMO_INCLUDE_FRAG, chunks, { name: 'include example' }).text;

  requestAnimationFrame(loop);
  for (let i = 0; i < 30; i++) await nextFrame();
  return runChecks();
}

const dev: GfxDev = {
  ready: start(),
  get report() {
    return latest;
  },
  runChecks,
  loseAndRestore,
  heavyCompile,
};
window.gfxDev = dev;

dev.ready.catch((error: unknown) => {
  statusLine.textContent = `Failed: ${error instanceof Error ? error.message : String(error)}`;
});

const rerun = el<HTMLButtonElement>('rerun');
const lose = el<HTMLButtonElement>('lose');
const heavy = el<HTMLButtonElement>('heavy');
const busy = async (work: () => Promise<unknown>): Promise<void> => {
  rerun.disabled = true;
  lose.disabled = true;
  heavy.disabled = true;
  try {
    await work();
  } catch (error) {
    statusLine.textContent = `Failed: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    rerun.disabled = false;
    lose.disabled = false;
    heavy.disabled = false;
  }
};
rerun.addEventListener('click', () => void busy(() => dev.runChecks()));
lose.addEventListener('click', () => void busy(() => dev.loseAndRestore()));
heavy.addEventListener('click', () => void busy(() => dev.heavyCompile()));
