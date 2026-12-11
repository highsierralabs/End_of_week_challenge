// The loop (architecture 4) and the wiring: input, fixed simulation steps, one instance buffer, sky, birds.
import {
  centroid,
  createFalcon,
  createFlock,
  resetFlock,
  setCount,
  stepFalcon,
  stepFlock,
  type Params,
  type Vec3,
} from '../sim';
import { createBirds } from '../render/birds';
import { createCamera } from '../render/camera';
import { createContext, resizeToDisplay } from '../render/gl';
import { createSky } from '../render/sky';
import { createHud } from '../ui/hud';
import { createInput } from './input';
import { QUALITY, createQuality } from './quality';

interface Probe {
  topLuma: number;
  horizonLuma: number;
  darkCells: number;
  cells: number;
}

interface Hook {
  frames: number;
  steps: number;
  birds: number;
  autopilot: boolean;
  paused: boolean;
  probe(): Probe;
}

declare global {
  interface Window {
    __murmuration?: Hook;
  }
}

const STEP = 1 / 60;
const MAX_STEPS_PER_FRAME = 3;
const MAX_FRAME_MS = 100;
const IDLE_MS = 4000;
const CAPACITY = 8000;

function start(): void {
  const canvas = document.getElementById('scene') as HTMLCanvasElement | null;
  const fallback = document.getElementById('fallback');
  if (!canvas) return;
  const gl = createContext(canvas);
  if (!gl) {
    canvas.hidden = true;
    if (fallback) fallback.hidden = false;
    return;
  }

  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const quality = createQuality(window.devicePixelRatio || 1);
  const camera = createCamera();
  const sky = createSky(gl);
  const birds = createBirds(gl);

  let seed = 1;
  const flock = createFlock(CAPACITY, coarse ? QUALITY.startBirdsCoarse : QUALITY.startBirds, seed);
  const falcon = createFalcon();
  const params: Params = { separation: 1, alignment: 1, cohesion: 1, fearRadius: 40, boundsX: camera.boundsX };

  let paused = reducedMotion;
  let skyTime = 0;
  let falconPhase = 0;
  const pointer = { x: 0.5, y: 0.5 };
  const middle: Vec3 = { x: 0, y: 45, z: 0 };
  const target: Vec3 = { x: 0, y: 45, z: 0 };

  const hook: Hook = {
    frames: 0,
    steps: 0,
    birds: flock.count,
    autopilot: true,
    paused,
    probe,
  };
  window.__murmuration = hook;

  const hud = createHud(
    { separation: 1, alignment: 1, cohesion: 1, fearRadius: 40, birds: flock.count, paused },
    {
      onRule(key, value) {
        params[key] = value;
      },
      onBirds(count) {
        setCount(flock, Math.max(1, Math.min(CAPACITY, count)));
        hook.birds = flock.count;
        quality.reset();
      },
      onPause(next) {
        paused = next;
        hook.paused = next;
        quality.reset();
      },
      onReset() {
        seed += 1;
        resetFlock(flock, seed);
        hook.birds = flock.count;
      },
      onActivity() {
        hud.dismissHint();
      },
    },
  );
  const input = createInput(canvas, IDLE_MS, () => hud.dismissHint());

  function resize(): void {
    resizeToDisplay(gl!, canvas!, quality.pixelRatio);
    camera.setAspect(canvas!.width / canvas!.height);
    params.boundsX = camera.boundsX;
  }

  function step(now: number): void {
    let aim: Vec3 | null = null;
    if (input.read(now, pointer)) {
      centroid(flock, middle);
      camera.pointerToWorld(pointer.x, pointer.y, middle.z, target);
      if (target.y < 6) target.y = 6;
      aim = target;
    }
    hook.autopilot = aim === null;
    stepFalcon(falcon, aim, flock, STEP);
    stepFlock(flock, params, falcon, STEP);
    // The falcon beats its wings faster the slower it flies; in a stoop it nearly glides.
    const speed = Math.hypot(falcon.vx, falcon.vy, falcon.vz);
    falconPhase = (falconPhase + STEP * Math.max(3, 16 - speed * 0.3)) % (Math.PI * 2);
    hook.steps += 1;
  }

  function draw(): void {
    sky.draw(canvas!.width, canvas!.height, skyTime, camera.horizon);
    birds.draw(flock, falcon, falconPhase, camera, canvas!.width, canvas!.height);
    hook.frames += 1;
  }

  // Draws one frame and reads it back in the same task, on a coarse grid. Only the smoke test calls this.
  // darkCells counts the cells of open sky (above the hills) that hold dark pixels: birds.
  function probe(): Probe {
    resize();
    draw();
    const w = canvas!.width;
    const h = canvas!.height;
    const pixels = new Uint8Array(w * h * 4);
    gl!.readPixels(0, 0, w, h, gl!.RGBA, gl!.UNSIGNED_BYTE, pixels);
    const cols = 16;
    const rows = 12;
    const stride = Math.max(1, Math.floor(Math.min(w, h) / 360));
    const luma = (i: number): number => (0.2126 * pixels[i]! + 0.7152 * pixels[i + 1]! + 0.0722 * pixels[i + 2]!) / 255;
    // The darkest sky (the top corners) keeps its blue above 0.25; a bird's every channel is below that.
    const maxChannel = (i: number): number => Math.max(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!) / 255;
    const rowLuma = (fy: number): number => {
      const y = Math.min(h - 1, Math.max(0, Math.floor(fy * h)));
      let sum = 0;
      let n = 0;
      for (let x = 0; x < w; x += stride) {
        sum += luma((y * w + x) * 4);
        n += 1;
      }
      return sum / n;
    };
    // Rows are counted from the bottom, as readPixels returns them.
    const skyFloor = camera.horizon + 0.1;
    let cells = 0;
    let darkCells = 0;
    for (let r = 0; r < rows; r++) {
      const y0 = Math.floor((r / rows) * h);
      const y1 = Math.floor(((r + 1) / rows) * h);
      if (y0 / h < skyFloor) continue;
      for (let c = 0; c < cols; c++) {
        const x0 = Math.floor((c / cols) * w);
        const x1 = Math.floor(((c + 1) / cols) * w);
        let dark = 0;
        for (let y = y0; y < y1; y += stride) {
          for (let x = x0; x < x1; x += stride) {
            if (maxChannel((y * w + x) * 4) < 0.24) dark += 1;
          }
        }
        cells += 1;
        if (dark >= 3) darkCells += 1;
      }
    }
    return {
      topLuma: rowLuma(0.97),
      horizonLuma: rowLuma(camera.horizon + 0.085),
      darkCells,
      cells,
    };
  }

  let last = performance.now();
  let pending = 0;
  function frame(now: number): void {
    const elapsed = now - last;
    last = now;
    const frameMs = Math.min(Math.max(elapsed, 0), MAX_FRAME_MS);

    if (!paused) {
      pending += frameMs / 1000;
      let taken = 0;
      while (pending >= STEP && taken < MAX_STEPS_PER_FRAME) {
        step(now);
        pending -= STEP;
        taken += 1;
      }
      if (pending > STEP) pending = 0;

      const change = quality.sample(elapsed, flock.count);
      if (change.kind === 'birds') {
        setCount(flock, change.birds);
        hook.birds = flock.count;
        hud.setBirds(flock.count);
      }
    }
    // The sky keeps moving while paused, except for a visitor who asked for less motion.
    if (!(paused && reducedMotion)) skyTime += frameMs / 1000;

    resize();
    draw();
    requestAnimationFrame(frame);
  }

  resize();
  if (reducedMotion) {
    // The still frame a reduced-motion visitor starts on should already look like a flock.
    for (let i = 0; i < 90; i++) {
      stepFalcon(falcon, null, flock, STEP);
      stepFlock(flock, params, falcon, STEP);
    }
  }
  requestAnimationFrame(frame);
}

start();
