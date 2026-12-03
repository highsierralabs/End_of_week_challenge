import { MASK_COLUMNS, MASK_ROWS, snapshotWax } from './wax-save.js';

// Four ink matrices for the walker’s wax book. Coordinates remain in plate space
// from the first pointer sample through the finished impression.
const WIDTH = 320;
const HEIGHT = 216;
const RESOLUTION = 2;
const RADIUS = 21;
const SQUARE = 5;
const COLS = WIDTH / SQUARE;
const ROWS = Math.ceil(HEIGHT / SQUARE);
const PLATES = new Map();
const HUES = {
  quay: [39, 69, 73],
  orchard: [65, 79, 52],
  slipway: [42, 67, 80],
  school: [93, 60, 53],
};

function surface(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function fill(ctx, path) {
  ctx.fill(new Path2D(path));
}

function line(ctx, path, width = 1.4) {
  ctx.lineWidth = width;
  ctx.stroke(new Path2D(path));
}

function cut(ctx, draw) {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  draw();
  ctx.restore();
}

function mason(ctx) {
  // A mason's paired C cuts. The short feet almost meet at the broken joint.
  fill(ctx, 'M 153 52 C 112 54 96 78 99 110 C 101 141 121 160 151 164 L 153 150 C 128 148 115 132 113 109 C 111 85 123 70 153 66 Z');
  fill(ctx, 'M 168 52 C 197 55 218 77 219 105 C 221 136 202 157 168 164 L 165 149 C 190 145 204 130 205 107 C 205 85 190 70 166 66 Z');
  fill(ctx, 'M 147 44 L 154 45 L 153 79 L 146 78 Z M 163 139 L 170 138 L 173 172 L 166 173 Z');
  line(ctx, 'M 133 112 L 151 112 L 148 102 L 170 102 L 167 112 L 187 112', 5.4);
  cut(ctx, () => {
    line(ctx, 'M 103 100 Q 106 74 133 63 M 118 137 L 130 148 M 177 154 Q 204 143 213 118 M 188 64 L 198 73', 1.1);
    line(ctx, 'M 150 54 L 149 62 M 167 151 L 168 157', .9);
  });
}

function quay(ctx) {
  // Interrupted survey ring and the rough edges of the squared footing.
  line(ctx, 'M 75 97 C 77 61 110 36 143 31 M 178 32 C 213 39 238 62 245 95 M 244 126 C 237 157 212 180 177 185 M 141 185 C 111 180 86 162 78 139', 1.8);
  line(ctx, 'M 69 102 L 87 100 M 235 111 L 252 110 M 158 24 L 158 39 M 161 178 L 162 193', 2.7);
  line(ctx, 'M 54 86 L 61 60 L 73 53 L 77 43 L 100 42 M 217 176 L 236 170 L 251 173 L 260 154', 2.3);
  const rand = random(31);
  for (let i = 0; i < 52; i++) {
    const a = rand() * Math.PI * 2;
    const r = 72 + rand() * 6;
    const x = 159 + Math.cos(a) * r * 1.06;
    const y = 108 + Math.sin(a) * r;
    line(ctx, `M ${x} ${y} l 2.4 -1.5`, .85 + rand() * .9);
  }
  mason(ctx);
}

function orchard(ctx) {
  // Two narrow shoulders open into a broad, leaning pear.
  fill(ctx, 'M 159 62 C 147 59 139 68 136 81 C 132 103 123 107 110 122 C 94 140 97 162 112 176 C 124 188 144 192 160 189 C 178 193 194 186 203 171 C 210 161 211 150 207 143 C 197 146 189 142 191 135 C 180 133 182 124 194 118 C 179 102 177 84 173 72 C 171 65 167 61 159 62 Z');
  fill(ctx, 'M 157 67 C 160 52 170 36 184 27 L 188 32 C 176 41 167 54 166 69 Z');
  fill(ctx, 'M 166 54 C 153 33 128 23 101 30 C 115 51 137 65 165 58 Z');
  cut(ctx, () => {
    line(ctx, 'M 106 32 Q 132 43 164 56 M 126 41 L 124 34 M 138 47 L 140 38 M 139 48 L 127 50 M 148 50 L 150 44', 1.8);
    line(ctx, 'M 150 69 Q 159 74 168 69 M 143 84 C 139 106 128 114 120 122 M 115 131 Q 106 146 112 156', 2.6);
    line(ctx, 'M 146 84 Q 143 98 139 103 M 117 145 Q 112 156 121 164', 1.1);
    for (let i = 0; i < 8; i++) {
      const delta = i * 3.8;
      line(ctx, `M ${182 + i * 2.6} ${114 + delta} Q ${207 - i * .7} ${162 + i} ${157 - delta * .5} ${184 - i * .5}`, i % 3 === 0 ? 1.9 : 1.0);
    }
    line(ctx, 'M 148 180 Q 155 177 162 181 M 150 183 L 155 181', 1.8);
    const rand = random(841);
    for (let i = 0; i < 75; i++) {
      const x = 128 + rand() * 55;
      const y = 107 + rand() * 60;
      line(ctx, `M ${x} ${y} l 1 -1.7`, rand() + .45);
    }
  });
  // Small remnants of the original carved cartouche.
  line(ctx, 'M 79 141 Q 71 89 105 60 M 225 63 Q 246 95 235 137 M 206 180 Q 196 189 181 194', 1.2);
}

function slipway(ctx) {
  // A banking swallow. The outer primaries are knife cuts in a single wing.
  fill(ctx, 'M 71 149 L 36 148 L 86 129 C 101 123 113 116 126 108 C 104 90 89 59 76 26 C 111 47 143 64 160 89 C 182 85 196 87 214 92 C 223 79 234 72 244 77 C 251 80 254 85 256 91 L 275 96 L 255 101 C 242 112 225 121 202 126 C 189 145 181 160 167 186 C 165 166 165 151 171 135 C 155 143 142 146 131 145 L 64 180 L 90 147 Z');
  cut(ctx, () => {
    fill(ctx, 'M 171 117 C 190 108 201 111 210 107 C 222 102 226 92 234 91 C 229 107 214 116 200 121 C 185 126 171 131 155 134 Z');
    line(ctx, 'M 85 36 Q 105 65 141 93 M 90 48 Q 108 76 137 98 M 102 70 Q 122 94 133 100', 2.1);
    line(ctx, 'M 96 43 Q 124 65 150 90 M 109 50 Q 136 68 156 88', 1.15);
    line(ctx, 'M 173 163 Q 179 145 191 133 M 175 150 Q 178 141 186 135', 1.2);
    line(ctx, 'M 69 141 Q 101 133 123 119 M 81 165 Q 109 146 129 137 M 110 131 Q 131 119 150 115', 1.45);
    ctx.beginPath();
    ctx.arc(244, 86, 2.4, 0, Math.PI * 2);
    ctx.fill();
    line(ctx, 'M 246 82 L 251 84 M 252 96 L 262 96', 1);
  });
  line(ctx, 'M 67 111 Q 89 113 103 106 M 48 121 Q 70 122 78 119 M 204 150 Q 218 148 230 140 M 213 153 L 222 150', 1.4);
}

function school(ctx) {
  // The quay's hand returns, enclosed by two generations of height marks.
  ctx.save();
  ctx.translate(48, 35);
  ctx.scale(.70, .70);
  mason(ctx);
  ctx.restore();
  const posts = [
    { x: 85, sign: 1, notches: [45, 61, 75, 83, 95, 107, 125, 148, 165] },
    { x: 233, sign: -1, notches: [60, 78, 87, 93, 117, 139, 157] },
  ];
  for (const {x,sign,notches} of posts) {
    line(ctx, `M ${x} 33 Q ${x + sign * 3} 102 ${x - sign * 2} 182`, 3);
    line(ctx, `M ${x - sign * 5} 52 L ${x - sign * 4} 92 M ${x - sign * 5} 124 l 0 36`, 1.1);
    notches.forEach((y, i) => {
      const length = 9 + (i * 7) % 20;
      fill(ctx, `M ${x - sign * 5} ${y} l ${sign * (length + 5)} -2 l ${sign * -2} 3 l ${-sign * length} 2 Z`);
      if (i % 3 === 1) line(ctx, `M ${x + sign * (length + 4)} ${y - 1} l ${sign * 3} -4`, 1);
    });
  }
  line(ctx, 'M 59 175 L 67 189 L 91 191 M 231 30 L 244 28 L 257 36 M 140 179 L 160 176 L 175 179', 1.4);
}

const ART = { quay, orchard, slipway, school };

function plateFor(stop) {
  if (PLATES.has(stop)) return PLATES.get(stop);
  if (!Object.hasOwn(ART, stop)) throw new RangeError('Unknown impression');
  const width = WIDTH * RESOLUTION;
  const height = HEIGHT * RESOLUTION;
  const ink = surface(width, height);
  const ctx = ink.getContext('2d', { willReadFrequently: true });
  ctx.scale(RESOLUTION, RESOLUTION);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ART[stop](ctx);

  const stamp = surface(width, height);
  const stampCtx = stamp.getContext('2d');
  stampCtx.drawImage(ink, 0, 0);
  const print = ctx.getImageData(0, 0, width, height);
  const target = new Uint8Array(COLS * ROWS);
  const hue = HUES[stop];
  const grain = random(12089);
  // Each relief cell is either part of a carving or untouched paper.
  // Sample the matrix before grain is applied, preserving fine chisel cuts.
  for (let n = 0; n < print.data.length; n += 4) {
    const xy = n / 4;
    const x = xy % width;
    const y = Math.floor(xy / width);
    const relief = print.data[n + 3] / 255;
    if (relief > .65) {
      target[Math.floor(y / (SQUARE * RESOLUTION)) * COLS + Math.floor(x / (SQUARE * RESOLUTION))] = 1;
    }
    const nx = x / width - .5;
    const ny = y / height - .5;
    const patina = Math.max(0, 1 - 5 * (nx * nx + ny * ny));
    const fibre = grain();
    const streak = Math.sin(x * .32 + y * .57 + Math.sin(y * .023) * 2.4);
    const wax = fibre < .075 ? .12 : .82 + .11 * streak + .07 * grain();
    const tone = fibre * 12;
    print.data[n] = hue[0] + tone;
    print.data[n + 1] = hue[1] + tone;
    print.data[n + 2] = hue[2] + tone;
    print.data[n + 3] = 255 * wax * (.044 * patina + .956 * relief);
  }
  ctx.putImageData(print, 0, 0);

  stampCtx.globalCompositeOperation = 'source-in';
  stampCtx.drawImage(ink, 0, 0);
  const plate = { ink, stamp, target };
  PLATES.set(stop, plate);
  return plate;
}

let paperPattern;
function paper(ctx, width, height) {
  ctx.fillStyle = '#ecdfc2';
  ctx.fillRect(0, 0, width, height);
  if (!paperPattern) {
    const tile = surface(116, 89);
    const tc = tile.getContext('2d');
    const rand = random(248);
    for (let i = 0; i < 1250; i++) {
      tc.fillStyle = i % 3 ? 'rgba(115,88,58,.075)' : 'rgba(255,252,226,.52)';
      tc.fillRect(rand() * 116, rand() * 89, .4 + rand() * 2.5, .45 + rand() * .7);
    }
    paperPattern = ctx.createPattern(tile, 'repeat');
  }
  ctx.fillStyle = paperPattern;
  ctx.fillRect(0, 0, width, height);
}

function frame(width, height) {
  const scale = Math.min(width / WIDTH, height / HEIGHT);
  return { scale, x: (width - WIDTH * scale) / 2, y: (height - HEIGHT * scale) / 2 };
}

function drawSheet(ctx, width, height, ink, opacity = 1) {
  const { x, y, scale } = frame(width, height);
  ctx.save();
  paper(ctx, width, height);
  ctx.globalAlpha = opacity;
  ctx.drawImage(ink, x, y, WIDTH * scale, HEIGHT * scale);
  ctx.restore();
}

export function paintInk(ctx, width, height, stop) {
  if (!(width > 0 && height > 0)) return;
  const { x, y, scale } = frame(width, height);
  ctx.drawImage(plateFor(stop).stamp, x, y, WIDTH * scale, HEIGHT * scale);
}

export function paintImpression(ctx, width, height, stop) {
  if (width > 0 && height > 0) drawSheet(ctx, width, height, plateFor(stop).ink);
}

// A cell only counts once. Using the distance to the whole segment keeps a fast
// stylus sweep connected even when a browser delivers few pointer samples.
export class RubbingCoverage {
  constructor(target) {
    this.target = target;
    this.seen = new Uint8Array(target.length);
    this.total = target.reduce((sum, value) => sum + value, 0);
    this.count = 0;
  }

  stroke(from, to) {
    const reach = RADIUS * .81;
    const left = Math.max(0, Math.floor((Math.min(from.x, to.x) - reach) / SQUARE));
    const right = Math.min(COLS - 1, Math.floor((Math.max(from.x, to.x) + reach) / SQUARE));
    const top = Math.max(0, Math.floor((Math.min(from.y, to.y) - reach) / SQUARE));
    const bottom = Math.min(ROWS - 1, Math.floor((Math.max(from.y, to.y) + reach) / SQUARE));
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const lengthSq = dx * dx + dy * dy;
    for (let row = top; row <= bottom; row++) {
      for (let col = left; col <= right; col++) {
        const key = row * COLS + col;
        if (!this.target[key] || this.seen[key]) continue;
        const x = (col + .5) * SQUARE - from.x;
        const y = (row + .5) * SQUARE - from.y;
        const t = lengthSq ? Math.max(0, Math.min(1, (x * dx + y * dy) / lengthSq)) : 0;
        if ((x - t * dx) ** 2 + (y - t * dy) ** 2 <= reach * reach) {
          this.seen[key] = 1;
          this.count++;
        }
      }
    }
    return this.total ? Math.min(1, this.count / (this.total * .78)) : 0;
  }
}

function applyWax(ctx, from, to) {
  // Feather the edge of the stick across the paper grain. Several translucent
  // widths retain the character of a broad side-stroke, even for a single tap.
  const tap = from.x === to.x && from.y === to.y;
  for (const [radius, alpha] of [[RADIUS, .12], [RADIUS - 2, .25], [RADIUS - 4, .5], [RADIUS - 6, 1]]) {
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    if (tap) {
      ctx.arc(to.x, to.y, radius, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.lineWidth = radius * 2;
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

export function mountRubbing(canvas, stop, { onProgress, onComplete, persistence }) {
  const { ink, target } = plateFor(stop);
  const coverage = new RubbingCoverage(target);
  const saved = persistence?.load(stop);
  const mask = surface(ink.width, ink.height);
  const maskCtx = mask.getContext('2d');
  maskCtx.scale(RESOLUTION, RESOLUTION);
  maskCtx.lineCap = 'round';
  const partial = surface(ink.width, ink.height);
  const partialCtx = partial.getContext('2d');
  const ctx = canvas.getContext('2d');
  const originalTouchAction = canvas.style.touchAction;
  canvas.style.touchAction = 'none';
  const listeners = new AbortController();
  let pointer = null;
  let previous = null;
  let progress = 0;
  let complete = false;
  let destroyed = false;
  let pending = 0;
  let width = 0;
  let height = 0;
  let projection;
  let dirty = false;

  function savePartial() {
    if (!persistence || !dirty || complete || destroyed) return;
    const small = surface(MASK_COLUMNS, MASK_ROWS);
    const sc = small.getContext('2d', { willReadFrequently: true });
    sc.drawImage(mask, 0, 0, MASK_COLUMNS, MASK_ROWS);
    const pixels = sc.getImageData(0, 0, MASK_COLUMNS, MASK_ROWS).data;
    const alpha = new Uint8Array(MASK_COLUMNS * MASK_ROWS);
    for (let i = 0; i < alpha.length; i++) alpha[i] = pixels[4 * i + 3];
    persistence.save(stop, snapshotWax(alpha, coverage.seen));
    dirty = false;
  }

  function restorePartial() {
    if (!saved?.pigment) return;
    const small = surface(MASK_COLUMNS, MASK_ROWS);
    const sc = small.getContext('2d');
    const pixels = sc.createImageData(MASK_COLUMNS, MASK_ROWS);
    saved.pigment.forEach((alpha, i) => { pixels.data[4 * i + 3] = alpha; });
    sc.putImageData(pixels, 0, 0);
    maskCtx.drawImage(small, 0, 0, WIDTH, HEIGHT);
    saved.seen.forEach((seen, i) => {
      if (seen && target[i]) { coverage.seen[i] = 1; coverage.count++; }
    });
    progress = Math.min(1, coverage.count / (coverage.total * .78));
    onProgress(progress);
  }


  function paint() {
    pending = 0;
    if (destroyed || !width || !height) return;
    if (complete) {
      drawSheet(ctx, width, height, ink);
      return;
    }
    drawSheet(ctx, width, height, ink, .12);
    partialCtx.globalCompositeOperation = 'copy';
    partialCtx.drawImage(ink, 0, 0);
    partialCtx.globalCompositeOperation = 'destination-in';
    partialCtx.drawImage(mask, 0, 0);
    const { x, y, scale } = projection;
    ctx.drawImage(partial, x, y, WIDTH * scale, HEIGHT * scale);
  }

  function resize() {
    if (destroyed) return;
    const rect = canvas.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    if (!width || !height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const deviceWidth = Math.max(1, Math.round(width * dpr));
    const deviceHeight = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== deviceWidth) canvas.width = deviceWidth;
    if (canvas.height !== deviceHeight) canvas.height = deviceHeight;
    ctx.setTransform(deviceWidth / width, 0, 0, deviceHeight / height, 0, 0);
    projection = frame(width, height);
    previous = null;
    cancelAnimationFrame(pending);
    paint();
  }

  function release() {
    if (pointer !== null && canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
    pointer = null;
    previous = null;
  }

  function finish() {
    if (destroyed || complete) return;
    complete = true;
    if (!saved?.complete) persistence?.save(stop, { complete: true });
    release();
    cancelAnimationFrame(pending);
    paint();
    onProgress(1);
    if (!destroyed) onComplete();
  }

  function stroke(event) {
    if (!projection || destroyed || complete) return;
    const rect = canvas.getBoundingClientRect();
    const next = {
      x: (event.clientX - rect.left - projection.x) / projection.scale,
      y: (event.clientY - rect.top - projection.y) / projection.scale,
    };
    const from = previous ?? next;
    previous = next;
    applyWax(maskCtx, from, next);
    dirty = true;
    const fraction = coverage.stroke(from, next);
    if (fraction === 1) {
      finish();
      return;
    }
    if (!pending) pending = requestAnimationFrame(paint);
    if (fraction > progress) {
      progress = fraction;
      onProgress(fraction);
    }
  }

  function listen(name, callback) {
    canvas.addEventListener(name, callback, { signal: listeners.signal });
  }
  // Keep a completed rub from suppressing the browser's next button click.
  canvas.addEventListener('touchstart', event => event.preventDefault(), {
    passive: false, signal: listeners.signal,
  });
  window.addEventListener('pagehide', savePartial, { signal: listeners.signal });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) savePartial();
  }, { signal: listeners.signal });
  listen('pointerdown', event => {
    if (complete || pointer !== null || event.button !== 0) return;
    pointer = event.pointerId;
    canvas.setPointerCapture(pointer);
    stroke(event);
  });
  listen('pointermove', event => {
    if (event.pointerId !== pointer) return;
    const samples = event.getCoalescedEvents?.();
    if (samples?.length) {
      for (const sample of samples) stroke(sample);
    } else stroke(event);
  });
  listen('pointerup', event => {
    if (event.pointerId === pointer) {
      stroke(event);
      savePartial();
      release();
    }
  });
  for (const name of ['pointercancel', 'lostpointercapture']) {
    listen(name, event => {
      if (event.pointerId === pointer) { savePartial(); release(); }
    });
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  restorePartial();
  resize();
  if (saved?.complete) finish();
  return {
    finish,
    destroy() {
      if (destroyed) return;
      savePartial();
      destroyed = true;
      release();
      listeners.abort();
      observer.disconnect();
      cancelAnimationFrame(pending);
      canvas.style.touchAction = originalTouchAction;
    },
  };
}
