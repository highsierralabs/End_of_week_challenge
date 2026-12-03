const DURATION_MS = 460;
const GRAIN_PASSES = 6;
const TILE_SIZE = 36;

// Thin the old ink in small patches. Each pass removes a different, sparse set
// of flecks. The colour visible through them belongs to the next actual plate.
function grainMasks(doc) {
  const masks = [];
  for (let pass = 0; pass < GRAIN_PASSES; pass++) {
    const tile = doc.createElement('canvas');
    tile.width = tile.height = TILE_SIZE;
    const ctx = tile.getContext('2d');
    if (!ctx) return [];
    const ink = ctx.createImageData(TILE_SIZE, TILE_SIZE);
    let seed = 17027;
    for (let i = 0; i < TILE_SIZE * TILE_SIZE; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      // Vary ink pickup; leave the majority intact for the soft tonal dissolve.
      if ((seed >>> 16) % 13 === pass) ink.data[4*i+3] = 45+(seed >>> 26);
    }
    ctx.putImageData(ink, 0, 0);
    masks.push(tile);
  }
  return masks;
}

/**
 * Call begin immediately before painting a different place. The snapshot
 * occupies the same CSS box as the live canvas and never enters the tab order.
 * Optional cancel/destroy also release a pending snapshot synchronously.
 * @param {HTMLCanvasElement} source
 */
export function createPlateTurn(source) {
  const doc = source.ownerDocument;
  const win = doc.defaultView;
  const motion = win.matchMedia('(prefers-reduced-motion: reduce)');
  let masks;
  let active;
  let frame = 0;
  let disposed = false;

  function cancel() {
    if (frame) win.cancelAnimationFrame(frame);
    frame = 0;
    if (!active) return;
    active.layer.remove();
    active = undefined;
  }

  function unavailable() {
    return disposed || motion.matches || doc.hidden || !source.isConnected ||
      !source.clientWidth || !source.clientHeight || !!doc.querySelector('dialog[open]');
  }

  function tick(now) {
    frame = 0;
    const turn = active;
    if (!turn) return;
    if (unavailable() || source.clientWidth !== turn.width || source.clientHeight !== turn.height ||
        source.width !== turn.pixelsWide || source.height !== turn.pixelsHigh) {
      cancel();
      return;
    }
    const t = Math.max(0, (now - turn.start) / DURATION_MS);
    if (t >= 1) {
      cancel();
      return;
    }
    const goal = Math.min(masks.length, Math.floor(t*GRAIN_PASSES));
    while (turn.pass < goal) {
      const pattern = turn.ink.createPattern(masks[turn.pass++], 'repeat');
      if (pattern) {
        turn.ink.fillStyle = pattern;
        turn.ink.fillRect(0, 0, turn.pixelsWide, turn.pixelsHigh);
      }
    }
    turn.opacity = 1 - t*t*(3-2*t);
    turn.layer.style.opacity = String(turn.opacity);
    frame = win.requestAnimationFrame(tick);
  }

  function begin() {
    if (unavailable() || !source.width || !source.height) {
      cancel();
      return;
    }
    const width = source.clientWidth, height = source.clientHeight;
    const layer = doc.createElement('canvas');
    layer.width = source.width;
    layer.height = source.height;
    const ink = layer.getContext('2d');
    if (!ink) { cancel(); return; }
    ink.drawImage(source, 0, 0);
    // A rapid second turn begins with the image actually visible at the time.
    if (active && active.width === width && active.height === height) {
      ink.globalAlpha = active.opacity;
      ink.drawImage(active.layer, 0, 0, layer.width, layer.height);
      ink.globalAlpha = 1;
    }
    cancel();
    masks ??= grainMasks(doc);
    layer.className = 'plate-turn';
    layer.setAttribute('aria-hidden','true');
    layer.inert = true;
    layer.style.left = source.offsetLeft+'px';
    layer.style.top = source.offsetTop+'px';
    layer.style.width = width+'px';
    layer.style.height = height+'px';
    source.after(layer);
    ink.globalCompositeOperation = 'destination-out';
    active = {layer,ink,width,height,pixelsWide:layer.width,pixelsHigh:layer.height,
      start:win.performance.now(),opacity:1,pass:0};
    frame = win.requestAnimationFrame(tick);
  }

  function visibility() { if (doc.hidden) cancel(); }
  function dialogOpening(event) {
    if (event.target?.localName === 'dialog' && event.newState === 'open') cancel();
  }
  doc.addEventListener('visibilitychange',visibility);
  doc.addEventListener('beforetoggle',dialogOpening,true);
  motion.addEventListener('change',cancel);
  function destroy() {
    disposed = true;
    cancel();
    masks = undefined;
    doc.removeEventListener('visibilitychange',visibility);
    doc.removeEventListener('beforetoggle',dialogOpening,true);
    motion.removeEventListener('change',cancel);
  }
  return {begin,cancel,destroy};
}
