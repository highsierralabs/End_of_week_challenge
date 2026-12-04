// The sky's dev page (plan T05): the star cube seen through a plain camera, and the checks of
// what the GPU drew against the catalogue and the Float64 reference. It is how the plan's GPU
// behaviour is observed: open it in a browser, or drive it from a script through
// `window.skyDev` (set a view, run the checks, lose and restore the context, read the report).
//
// The one thing to know before changing anything: the checks read whole faces of the cube back
// (64 MB a face at 2048), one after another. That is fine here and nowhere else; nothing in
// this file belongs in the app's frame.
//
// Address parameters: size (texels per cube edge, default the desktop tier's), src (the star
// file, default ../data/stars.bin), view (orion, crux, plough, sirius, pole), grid=1, names=1,
// gain (display brightness), checks=0 (do not run the checks at start).
import { TIER_BUDGET } from '../src/contracts/render';
import { cross, dot, normalize, scale, sub, type Vec3 } from '../src/contracts/math';
import { FULLSCREEN_VERT, createGfx, type Gfx, type Program } from '../src/gfx/index';
import {
  SKY_VIEW_FRAG,
  STAR_NAMES,
  SkyProbe,
  buildStarAttributes,
  cubeToDir,
  dirToCube,
  fetchStars,
  findStar,
  createSky,
  raDecToDir,
  starCutoff,
  starRadiance,
  texelSolidAngle,
  type Sky,
  type SkyCamera,
  type StarCatalog,
} from '../src/render/sky/index';

interface Check {
  readonly name: string;
  readonly pass: boolean;
  readonly detail: string;
}

interface Report {
  readonly run: number;
  readonly restores: number;
  readonly renderer: string | null;
  readonly size: number;
  readonly hdr: boolean;
  readonly stars: number;
  readonly buildMs: number;
  readonly checksMs: number;
  readonly checks: readonly Check[];
  readonly allPass: boolean;
}

interface ViewState {
  /** Centre of the view: right ascension in hours, declination in degrees. */
  raHours: number;
  decDeg: number;
  /** Vertical field of view, degrees. */
  fovDeg: number;
}

interface SkyDev {
  readonly ready: Promise<Report | null>;
  readonly report: Report | null;
  setView(view: string | ViewState): void;
  setGrid(on: boolean): void;
  setNames(on: boolean): void;
  setGain(gain: number): void;
  runChecks(): Promise<Report>;
  loseAndRestore(): Promise<Report>;
  /** Where a star of the given Hipparcos number is on the canvas, in CSS pixels from the top left, or null when it is behind the camera. */
  project(hip: number): { x: number; y: number } | null;
}

declare global {
  interface Window {
    skyDev?: SkyDev;
  }
}

const DEG = Math.PI / 180;

// Centres chosen by eye to frame each figure; they point the camera and check nothing.
const VIEWS: Readonly<Record<string, ViewState>> = {
  orion: { raHours: 5.6, decDeg: 0, fovDeg: 34 },
  crux: { raHours: 13.1, decDeg: -60, fovDeg: 26 },
  plough: { raHours: 12.3, decDeg: 56, fovDeg: 36 },
  sirius: { raHours: 6.75, decDeg: -16.7, fovDeg: 20 },
  pole: { raHours: 2.5, decDeg: 89.2, fovDeg: 50 },
};

const el = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`no #${id}`);
  return node as T;
};

const params = new URLSearchParams(location.search);
const stage = el<HTMLDivElement>('stage');
const canvas = el<HTMLCanvasElement>('view');
const marks = el<HTMLCanvasElement>('marks');
const statusLine = el<HTMLSpanElement>('status');
const whereLine = el<HTMLParagraphElement>('where');
const creditLine = el<HTMLParagraphElement>('credit');
const checksTable = el<HTMLTableElement>('checks');

const gfx: Gfx = createGfx(canvas);
const viewProgram: Program = gfx.program(FULLSCREEN_VERT, SKY_VIEW_FRAG, { name: 'sky view' });
const probe = new SkyProbe(gfx);

const view: ViewState = { ...(VIEWS[params.get('view') ?? 'orion'] ?? VIEWS.orion!) };
let grid = params.get('grid') === '1';
let names = params.get('names') === '1';
let gain = Number(params.get('gain') ?? 1) || 1;
let sky: Sky | null = null;
let report: Report | null = null;
let runs = 0;
let restores = 0;
let buildMs = 0;
let dirty = true;

// ---- the camera ---------------------------------------------------------------------------

/** The camera of the current view: north up, east to the left, as the sky looks from inside. */
function camera(v: ViewState, aspect: number): SkyCamera {
  const dec = Math.min(Math.max(v.decDeg, -89.9), 89.9) * DEG;
  const forward = raDecToDir(v.raHours * 15 * DEG, dec);
  const north: Vec3 = [0, 0, 1];
  const up = normalize(sub(north, scale(forward, dot(north, forward))));
  // Seen from inside the sphere right ascension grows to the left, so right is forward x up.
  const right = cross(forward, up);
  const tanY = Math.tan((v.fovDeg * DEG) / 2);
  return { right, up, forward, tanX: tanY * aspect, tanY };
}

function resize(): void {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(stage.clientWidth * ratio));
  const h = Math.max(1, Math.round(stage.clientHeight * ratio));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    marks.width = w;
    marks.height = h;
    dirty = true;
  }
}

function projectDir(cam: SkyCamera, d: Vec3): { x: number; y: number } | null {
  const z = dot(d, cam.forward);
  if (z <= 1e-6) return null;
  const x = dot(d, cam.right) / z / cam.tanX;
  const y = dot(d, cam.up) / z / cam.tanY;
  return { x: (x + 1) / 2, y: (1 - y) / 2 };
}

function drawMarks(cam: SkyCamera): void {
  const ctx = marks.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, marks.width, marks.height);
  if (!names || !sky) return;
  const ratio = marks.width / Math.max(1, stage.clientWidth);
  ctx.font = `${12 * ratio}px ui-sans-serif, "Segoe UI", system-ui, sans-serif`;
  ctx.lineWidth = ratio;
  ctx.strokeStyle = 'rgba(143, 199, 255, 0.8)';
  ctx.fillStyle = 'rgba(200, 225, 255, 0.95)';
  for (const { hip, name } of STAR_NAMES) {
    const i = findStar(sky.stars, hip);
    if (i < 0) continue;
    const p = projectDir(cam, raDecToDir(sky.stars.ra[i]!, sky.stars.dec[i]!));
    if (!p || p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) continue;
    ctx.beginPath();
    ctx.arc(p.x * marks.width, p.y * marks.height, 9 * ratio, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.fillText(name, p.x * marks.width + 13 * ratio, p.y * marks.height + 4 * ratio);
  }
}

function draw(): void {
  if (!sky || gfx.lost) return;
  resize();
  const cam = camera(view, canvas.width / canvas.height);
  gfx.state();
  gfx.pass(viewProgram, null, {
    u_sky: sky.cube,
    u_right: cam.right,
    u_up: cam.up,
    u_forward: cam.forward,
    u_tan: [cam.tanX, cam.tanY],
    u_gain: gain,
    u_lod: -1,
    u_display: 1,
    u_grid: grid ? 1 : 0,
  });
  drawMarks(cam);
  whereLine.textContent = `Centre: right ascension ${view.raHours.toFixed(2)} h, declination ${view.decDeg.toFixed(1)} degrees. Field ${view.fovDeg.toFixed(1)} degrees high. Brightness ${gain.toFixed(2)}.`;
}

function frame(): void {
  if (dirty) {
    dirty = false;
    draw();
  }
  requestAnimationFrame(frame);
}

function setView(v: string | ViewState): void {
  const next = typeof v === 'string' ? VIEWS[v] : v;
  if (!next) return;
  view.raHours = ((next.raHours % 24) + 24) % 24;
  view.decDeg = Math.min(Math.max(next.decDeg, -89.9), 89.9);
  view.fovDeg = Math.min(Math.max(next.fovDeg, 0.5), 120);
  dirty = true;
}

// ---- the checks ---------------------------------------------------------------------------

const mean3 = (data: Float32Array, k: number): number => (data[4 * k]! + data[4 * k + 1]! + data[4 * k + 2]!) / 3;

interface Chosen {
  readonly index: number;
  readonly label: string;
  readonly face: number;
  /** Predicted position on the face in texels, where texel i covers i to i + 1. */
  readonly x: number;
  readonly y: number;
}

/** The three stars the plan names and the brightest star well inside each face. */
function chooseStars(catalog: StarCatalog, size: number): Chosen[] {
  const out: Chosen[] = [];
  const place = (index: number, label: string): Chosen => {
    const p = dirToCube(raDecToDir(catalog.ra[index]!, catalog.dec[index]!));
    return { index, label, face: p.face, x: p.s * size, y: p.t * size };
  };
  for (const [hip, label] of [[32349, 'Sirius'], [30438, 'Canopus'], [91262, 'Vega']] as const) {
    const i = findStar(catalog, hip);
    if (i >= 0) out.push(place(i, label));
  }
  const margin = 12;
  for (let face = 0; face < 6; face++) {
    for (let i = 0; i < catalog.count; i++) {
      const c = place(i, `brightest on face ${face} (HIP ${catalog.id[i]})`);
      if (c.face !== face || c.x < margin || c.y < margin || c.x > size - margin || c.y > size - margin) continue;
      if (!out.some((o) => o.index === i)) out.push(c);
      break;
    }
  }
  return out;
}

async function runChecks(): Promise<Report> {
  if (!sky) throw new Error('The sky has not loaded.');
  const s = sky;
  const started = performance.now();
  const checks: Check[] = [];
  const add = (name: string, pass: boolean, detail: string): void => {
    checks.push({ name, pass, detail });
  };
  const size = s.size;
  const catalog = s.stars;
  const attributes = buildStarAttributes(catalog, s.fluxV0);
  const chosen = chooseStars(catalog, size);
  statusLine.textContent = 'Reading the cube back.';

  // 1. Whole faces at full size: the flux, bad values, and each chosen star's patch.
  const omega = new Float64Array(size * size);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) omega[j * size + i] = texelSolidAngle(size, i, j);
  const flux = [0, 0, 0];
  let bad = 0;
  let largestTexel = 0;
  let worstCentroid = 0;
  let worstCentroidLabel = '';
  let worstRadiance = 0;
  let worstRadianceLabel = '';
  let compared = 0;
  const cutoff = starCutoff(s.sigma);
  for (let face = 0; face < 6; face++) {
    const data = await probe.readFace(s.cube, size, face, 0);
    for (let k = 0; k < size * size; k++) {
      const r = data[4 * k]!;
      const g = data[4 * k + 1]!;
      const b = data[4 * k + 2]!;
      if (!(r >= 0 && g >= 0 && b >= 0) || !Number.isFinite(r + g + b)) bad++;
      const w = omega[k]!;
      flux[0]! += r * w;
      flux[1]! += g * w;
      flux[2]! += b * w;
      const y = ((r + g + b) / 3) * w;
      if (y > largestTexel) largestTexel = y;
    }
    for (const c of chosen) {
      if (c.face !== face) continue;
      const ci = Math.floor(c.x);
      const cj = Math.floor(c.y);
      // Where the light is: the centroid of the patch, against where the star should be.
      let sum = 0;
      let sx = 0;
      let sy = 0;
      for (let j = cj - 5; j <= cj + 5; j++) {
        for (let i = ci - 5; i <= ci + 5; i++) {
          if (i < 0 || j < 0 || i >= size || j >= size) continue;
          const v = mean3(data, j * size + i);
          sum += v;
          sx += v * (i + 0.5);
          sy += v * (j + 0.5);
        }
      }
      const off = sum > 0 ? Math.hypot(sx / sum - c.x, sy / sum - c.y) : Infinity;
      if (off > worstCentroid) {
        worstCentroid = off;
        worstCentroidLabel = c.label;
      }
      // What the light is: each texel of the patch against the Float64 twin of the shader,
      // summed over every star near enough to reach it.
      let peak = 0;
      const expected = new Float64Array(49 * 3);
      for (let dj = -3; dj <= 3; dj++) {
        for (let di = -3; di <= 3; di++) {
          const u = ((ci + di + 0.5) / size) * 2 - 1;
          const v = ((cj + dj + 0.5) / size) * 2 - 1;
          const f = cubeToDir(face, (u + 1) / 2, (v + 1) / 2);
          let er = 0;
          let eg = 0;
          let eb = 0;
          for (let n = 0; n < catalog.count; n++) {
            const dx = f[0] - attributes.dir[3 * n]!;
            const dy = f[1] - attributes.dir[3 * n + 1]!;
            const dz = f[2] - attributes.dir[3 * n + 2]!;
            const c2 = dx * dx + dy * dy + dz * dz;
            if (c2 >= cutoff) continue;
            const w = starRadiance(c2, s.sigma);
            er += attributes.flux[3 * n]! * w;
            eg += attributes.flux[3 * n + 1]! * w;
            eb += attributes.flux[3 * n + 2]! * w;
          }
          const k = ((dj + 3) * 7 + (di + 3)) * 3;
          expected[k] = er;
          expected[k + 1] = eg;
          expected[k + 2] = eb;
          peak = Math.max(peak, er, eg, eb);
        }
      }
      for (let dj = -3; dj <= 3; dj++) {
        for (let di = -3; di <= 3; di++) {
          const k = ((dj + 3) * 7 + (di + 3)) * 3;
          const t = (cj + dj) * size + (ci + di);
          for (let ch = 0; ch < 3; ch++) {
            const e = expected[k + ch]!;
            // Texels in the far tail are a thousandth of the peak; a half float still holds them,
            // but their relative error says nothing about the picture.
            if (e < peak * 0.01) continue;
            const rel = Math.abs(data[4 * t + ch]! - e) / e;
            compared++;
            if (rel > worstRadiance) {
              worstRadiance = rel;
              worstRadianceLabel = c.label;
            }
          }
        }
      }
    }
  }
  const total = s.totalFlux;
  const ratios = [flux[0]! / total[0], flux[1]! / total[1], flux[2]! / total[2]];
  add(
    'Flux in the cube equals the flux of the catalogue to 1 percent',
    s.hdr && ratios.every((r) => Math.abs(r - 1) < 0.01),
    `cube / catalogue: red ${ratios[0]!.toFixed(5)}, green ${ratios[1]!.toFixed(5)}, blue ${ratios[2]!.toFixed(5)}; ${catalog.count} stars; the brightest texel holds ${((largestTexel / ((flux[0]! + flux[1]! + flux[2]!) / 3)) * 100).toFixed(3)} percent of all the light${s.hdr ? '' : '; this GPU has no float targets, so the cube is 8-bit and clips'}`,
  );
  add('No texel is negative or not a number', bad === 0, `${bad} bad texels in ${6 * size * size}`);
  add(
    'Each star is where the catalogue puts it',
    worstCentroid < 0.25,
    `${chosen.length} stars (Sirius, Canopus, Vega and the brightest well inside each face): the centre of light is at most ${worstCentroid.toFixed(3)} texels from the predicted place (${worstCentroidLabel}); a texel is ${((2 / size / DEG) * 3600).toFixed(0)} arcseconds at a face centre`,
  );
  add(
    'The shader draws the same patch as its Float64 twin',
    compared > 0 && worstRadiance < 0.02,
    `${compared} texel values within the patches of those stars: worst relative difference ${(worstRadiance * 100).toFixed(3)} percent (${worstRadianceLabel})`,
  );

  // 2. Smaller levels hold the same flux.
  statusLine.textContent = 'Reading the smaller levels.';
  const levelText: string[] = [];
  let levelsOk = true;
  for (const level of [1, 2, 3, 5]) {
    if (size >> level < 4) continue;
    const m = await probe.totalFlux(s.cube, size, level);
    const r = (m.flux[0] + m.flux[1] + m.flux[2]) / (flux[0]! + flux[1]! + flux[2]!);
    levelsOk &&= Math.abs(r - 1) < 0.01;
    levelText.push(`level ${level} (${size >> level} texels): ${r.toFixed(5)}`);
  }
  add('Each smaller level of the cube holds the same flux to 1 percent', levelsOk, `relative to full size: ${levelText.join(', ')}`);

  // 3. Looking a star up by its direction finds it: the cube's face rule on this GPU.
  statusLine.textContent = 'Looking stars up by direction.';
  let worstLookup = 0;
  let worstLookupLabel = '';
  const n = 33;
  for (const c of chosen) {
    const cam = camera({ raHours: catalog.ra[c.index]! / DEG / 15, decDeg: catalog.dec[c.index]! / DEG, fovDeg: 1 }, 1);
    // One pixel is one texel of a face centre: 2 / size radians.
    const tan = n / size;
    const image = await probe.renderView(s.cube, { ...cam, tanX: tan, tanY: tan }, n, n, 0);
    let sum = 0;
    let sx = 0;
    let sy = 0;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const v = mean3(image, j * n + i);
        if (Math.hypot(i - 16, j - 16) > 6) continue;
        sum += v;
        sx += v * i;
        sy += v * j;
      }
    }
    const off = sum > 0 ? Math.hypot(sx / sum - 16, sy / sum - 16) : Infinity;
    if (off > worstLookup) {
      worstLookup = off;
      worstLookupLabel = c.label;
    }
  }
  add(
    'A lookup by direction finds each star at its own direction',
    worstLookup < 0.3,
    `${chosen.length} stars, at least one on every face: the centre of light is at most ${worstLookup.toFixed(3)} pixels from the middle of a view aimed at the star (${worstLookupLabel}); one pixel is one texel`,
  );

  // 4. Minified: a pixel four texels wide. The flux of Sirius must not depend on where the
  // star falls between pixels, which is what "no single texel dominates" protects.
  statusLine.textContent = 'Checking the minified view.';
  const sirius = findStar(catalog, 32349);
  if (sirius >= 0) {
    const w = 32;
    const pixel = (4 * 2) / size;
    const tan = (w * pixel) / 2;
    const lo0 = 10;
    const hi0 = 22;
    const base = camera({ raHours: catalog.ra[sirius]! / DEG / 15, decDeg: catalog.dec[sirius]! / DEG, fovDeg: 1 }, 1);
    const measure = async (lod: number): Promise<{ lo: number; hi: number; peakLo: number; peakHi: number }> => {
      let lo = Infinity;
      let hi = -Infinity;
      let peakLo = Infinity;
      let peakHi = -Infinity;
      for (let a = 0; a < 4; a++) {
        for (let b = 0; b < 4; b++) {
          // Turn the camera by a quarter of a pixel at a time, in both directions.
          const fx = (a / 4) * pixel;
          const fy = (b / 4) * pixel;
          const forward = normalize([
            base.forward[0] + fx * base.right[0] + fy * base.up[0],
            base.forward[1] + fx * base.right[1] + fy * base.up[1],
            base.forward[2] + fx * base.right[2] + fy * base.up[2],
          ]);
          const up = normalize(sub(base.up, scale(forward, dot(base.up, forward))));
          const cam: SkyCamera = { forward, up, right: cross(forward, up), tanX: tan, tanY: tan };
          const image = await probe.renderView(s.cube, cam, w, w, lod);
          // What should be there: every catalogue star that falls inside the window (at the
          // smaller cube sizes a pixel is most of a degree and Sirius has company).
          let expected = 0;
          for (let k = 0; k < catalog.count; k++) {
            const d: Vec3 = [attributes.dir[3 * k]!, attributes.dir[3 * k + 1]!, attributes.dir[3 * k + 2]!];
            const p = projectDir(cam, d);
            if (!p) continue;
            const px = p.x * w;
            const py = (1 - p.y) * w;
            if (px < lo0 || px >= hi0 || py < lo0 || py >= hi0) continue;
            expected += (attributes.flux[3 * k]! + attributes.flux[3 * k + 1]! + attributes.flux[3 * k + 2]!) / 3;
          }
          let sum = 0;
          let peak = 0;
          for (let j = lo0; j < hi0; j++) {
            for (let i = lo0; i < hi0; i++) {
              const v = mean3(image, j * w + i);
              sum += v;
              peak = Math.max(peak, v);
            }
          }
          // Near the centre of the view a pixel covers pixel^2 steradians.
          const got = (sum * pixel * pixel) / expected;
          lo = Math.min(lo, got);
          hi = Math.max(hi, got);
          peakLo = Math.min(peakLo, (peak * pixel * pixel) / expected);
          peakHi = Math.max(peakHi, (peak * pixel * pixel) / expected);
        }
      }
      return { lo, hi, peakLo, peakHi };
    };
    const auto = await measure(-1);
    const level0 = await measure(0);
    add(
      'Minified, a star keeps its flux wherever it falls between pixels',
      auto.lo > 0.9 && auto.hi < 1.1,
      `the 12 by 12 pixels round Sirius with pixels 4 texels wide, 16 camera offsets of a quarter pixel: flux seen / flux of the catalogue stars there ${auto.lo.toFixed(3)} to ${auto.hi.toFixed(3)} with the mip levels (the brightest pixel carries ${(auto.peakLo * 100).toFixed(0)} to ${(auto.peakHi * 100).toFixed(0)} percent of it); ${level0.lo.toFixed(3)} to ${level0.hi.toFixed(3)} if only the full-size level were sampled`,
    );
  }

  const allPass = checks.every((c) => c.pass);
  report = {
    run: ++runs,
    restores,
    renderer: gfx.caps.renderer,
    size,
    hdr: s.hdr,
    stars: catalog.count,
    buildMs,
    checksMs: performance.now() - started,
    checks,
    allPass,
  };
  showReport(report);
  dirty = true;
  return report;
}

function showReport(r: Report): void {
  checksTable.replaceChildren();
  for (const c of r.checks) {
    const row = checksTable.insertRow();
    const result = row.insertCell();
    result.textContent = c.pass ? 'pass' : 'FAIL';
    result.className = c.pass ? 'pass' : 'fail';
    const name = document.createElement('th');
    name.scope = 'row';
    name.textContent = c.name;
    row.appendChild(name);
    row.insertCell().textContent = c.detail;
  }
  statusLine.textContent = `${r.allPass ? 'All checks pass' : 'A check FAILED'}. Cube ${r.size}, ${r.stars} stars, drawn in ${r.buildMs.toFixed(0)} ms; checks took ${(r.checksMs / 1000).toFixed(1)} s. Restores: ${r.restores}.`;
}

function loseAndRestore(): Promise<Report> {
  const ext = gfx.gl.getExtension('WEBGL_lose_context');
  if (!ext) return Promise.reject(new Error('This browser has no WEBGL_lose_context to simulate a loss with.'));
  return new Promise((resolve, reject) => {
    const offLost = gfx.onLost(() => {
      offLost();
      statusLine.textContent = 'Context lost. Restoring in half a second.';
      setTimeout(() => ext.restoreContext(), 500);
    });
    const offRestore = gfx.onRestore(() => {
      offRestore();
      restores++;
      // The sky has redrawn its cube in its own listener, which was added before this one.
      void (async () => {
        try {
          await gfx.compile();
          dirty = true;
          resolve(await runChecks());
        } catch (error) {
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      })();
    });
    ext.loseContext();
  });
}

// ---- controls -----------------------------------------------------------------------------

function wire(): void {
  for (const button of document.querySelectorAll<HTMLButtonElement>('button[data-view]')) {
    button.addEventListener('click', () => setView(button.dataset.view ?? 'orion'));
  }
  const gridButton = el<HTMLButtonElement>('grid');
  const namesButton = el<HTMLButtonElement>('names');
  const sync = (): void => {
    gridButton.setAttribute('aria-pressed', String(grid));
    namesButton.setAttribute('aria-pressed', String(names));
  };
  sync();
  gridButton.addEventListener('click', () => {
    grid = !grid;
    sync();
    dirty = true;
  });
  namesButton.addEventListener('click', () => {
    names = !names;
    sync();
    dirty = true;
  });
  el<HTMLButtonElement>('brighter').addEventListener('click', () => {
    gain = Math.min(gain * 2, 1024);
    dirty = true;
  });
  el<HTMLButtonElement>('dimmer').addEventListener('click', () => {
    gain = Math.max(gain / 2, 1 / 64);
    dirty = true;
  });
  const rerun = el<HTMLButtonElement>('rerun');
  const lose = el<HTMLButtonElement>('lose');
  const busy = async (work: () => Promise<unknown>): Promise<void> => {
    rerun.disabled = true;
    lose.disabled = true;
    try {
      await work();
    } catch (error) {
      statusLine.textContent = error instanceof Error ? error.message : String(error);
    }
    rerun.disabled = false;
    lose.disabled = false;
  };
  rerun.addEventListener('click', () => void busy(runChecks));
  lose.addEventListener('click', () => void busy(loseAndRestore));

  // Drag to look. The sky follows the pointer: dragging right brings larger right ascensions in.
  let dragging = -1;
  let lastX = 0;
  let lastY = 0;
  stage.addEventListener('pointerdown', (ev) => {
    dragging = ev.pointerId;
    lastX = ev.clientX;
    lastY = ev.clientY;
    stage.setPointerCapture(ev.pointerId);
  });
  stage.addEventListener('pointermove', (ev) => {
    if (ev.pointerId !== dragging) return;
    const perPixel = view.fovDeg / Math.max(1, stage.clientHeight);
    const cosDec = Math.max(Math.cos(view.decDeg * DEG), 0.05);
    setView({ raHours: view.raHours + ((ev.clientX - lastX) * perPixel) / cosDec / 15, decDeg: view.decDeg + (ev.clientY - lastY) * perPixel, fovDeg: view.fovDeg });
    lastX = ev.clientX;
    lastY = ev.clientY;
  });
  const end = (ev: PointerEvent): void => {
    if (ev.pointerId === dragging) dragging = -1;
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
  stage.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    setView({ ...view, fovDeg: view.fovDeg * Math.exp(ev.deltaY * 0.001) });
  }, { passive: false });
  stage.addEventListener('keydown', (ev) => {
    const step = view.fovDeg / 12;
    const cosDec = Math.max(Math.cos(view.decDeg * DEG), 0.05);
    if (ev.key === 'ArrowLeft') setView({ ...view, raHours: view.raHours + step / cosDec / 15 });
    else if (ev.key === 'ArrowRight') setView({ ...view, raHours: view.raHours - step / cosDec / 15 });
    else if (ev.key === 'ArrowUp') setView({ ...view, decDeg: view.decDeg + step });
    else if (ev.key === 'ArrowDown') setView({ ...view, decDeg: view.decDeg - step });
    else if (ev.key === '+' || ev.key === '=') setView({ ...view, fovDeg: view.fovDeg / 1.25 });
    else if (ev.key === '-') setView({ ...view, fovDeg: view.fovDeg * 1.25 });
    else return;
    ev.preventDefault();
  });
  new ResizeObserver(() => {
    dirty = true;
  }).observe(stage);
}

// ---- start --------------------------------------------------------------------------------

async function start(): Promise<Report | null> {
  const size = Number(params.get('size') ?? TIER_BUDGET.desktop.skyCube) || TIER_BUDGET.desktop.skyCube;
  statusLine.textContent = 'Loading the star catalogue.';
  const catalog = await fetchStars(params.get('src') ?? '../data/stars.bin');
  await gfx.compile();
  const t0 = performance.now();
  sky = createSky(gfx, catalog, size);
  // Wait for the GPU to have really drawn it before stopping the clock.
  await probe.readFace(sky.cube, 16, 0, 0);
  buildMs = performance.now() - t0;
  creditLine.textContent = sky.credit;
  wire();
  requestAnimationFrame(frame);
  if (params.get('checks') === '0') {
    statusLine.textContent = `Cube ${sky.size}, ${catalog.count} stars, drawn in ${buildMs.toFixed(0)} ms. Checks not run.`;
    return null;
  }
  return runChecks();
}

const ready = start();
ready.catch((error: unknown) => {
  statusLine.textContent = error instanceof Error ? error.message : String(error);
});

window.skyDev = {
  ready,
  get report() {
    return report;
  },
  setView,
  setGrid(on) {
    grid = on;
    dirty = true;
  },
  setNames(on) {
    names = on;
    dirty = true;
  },
  setGain(value) {
    gain = value;
    dirty = true;
  },
  runChecks,
  loseAndRestore,
  project(hip) {
    if (!sky) return null;
    const i = findStar(sky.stars, hip);
    if (i < 0) return null;
    const p = projectDir(camera(view, canvas.width / canvas.height), raDecToDir(sky.stars.ra[i]!, sky.stars.dec[i]!));
    return p ? { x: p.x * stage.clientWidth, y: p.y * stage.clientHeight } : null;
  },
};
