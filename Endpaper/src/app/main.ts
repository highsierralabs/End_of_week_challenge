// Endpaper: the page. Builds the interface round the bench, turns pointer input into gestures,
// and runs the frame loop.

import './style.css';
import { TRAY_MARGIN, type Sheet } from '../core/gestures';
import { INK_CLEAR, PALETTES, paletteById, toHex, type NamedPalette } from '../core/inks';
import { RECIPES, pass, recipeById, type Recipe } from '../core/recipes';
import { type AudioEngine } from '../audio/api';
import { createSilentAudio } from '../audio/silent';
import { Bench, type Mode, type Sprite } from './bench';
import { ICON, h } from './dom';
import { Overlay } from './overlay';
import { Show } from './show';
import { loadAudio } from './sound';
import { openAbout, openBook, openKept, openMake, openSave, type PanelHost } from './panels';

type ToolId = 'drop' | 'sprinkle' | 'stylus' | 'rake' | 'comb' | 'swirl';

const TOOLS: readonly { id: ToolId; name: string; hint: string }[] = [
  { id: 'drop', name: 'Drop', hint: 'Touch the bath to let a drop fall. Hold for a bigger one.' },
  { id: 'sprinkle', name: 'Sprinkle', hint: 'Drag to shake droplets from the brush.' },
  { id: 'stylus', name: 'Stylus', hint: 'Draw through the colour.' },
  { id: 'rake', name: 'Rake', hint: 'Draw a row of pins, as wide as the bath, through the colour.' },
  { id: 'comb', name: 'Comb', hint: 'Swipe across the bath: the comb is pulled straight through, the way you swiped.' },
  { id: 'swirl', name: 'Curl', hint: 'Touch to turn the stylus on the spot. Hold to keep turning.' },
];

const DROP_R = [0.03, 0.055, 0.09] as const;
const SPRINKLE = [{ radius: 0.07, count: 5, size: 0.011 }, { radius: 0.11, count: 7, size: 0.016 }, { radius: 0.17, count: 9, size: 0.022 }] as const;
const THROW = [{ per: 150, size: 0.028 }, { per: 110, size: 0.042 }, { per: 80, size: 0.056 }] as const;
const STYLUS = [0.011, 0.018, 0.03] as const;
const RAKE = [0.06, 0.09, 0.13] as const;
const COMB = [0.016, 0.022, 0.034] as const;
const SWIRL = [0.02, 0.032, 0.05] as const;

declare global {
  interface Window {
    endpaper?: {
      ready: boolean;
      error?: string;
      bench?: Bench;
      show?: Show;
      /** Advance the bench by hand, for tests: seconds of bench time in steps of 1/60. */
      run?: (seconds: number) => void;
      state?: () => Record<string, unknown>;
    };
  }
}

function boot(): void {
  window.endpaper = { ready: false };
  const app = document.getElementById('app')!;
  const params = new URLSearchParams(location.search);
  const coarse = matchMedia('(pointer: coarse)').matches;

  const bath = h('canvas', { id: 'bath' });
  const toolsCanvas = h('canvas', { id: 'tools', 'aria-label': 'The marbling bath. Use the tools below to float and move colour on it.', role: 'img' });
  app.append(bath, toolsCanvas);

  let audio: AudioEngine = createSilentAudio();
  let bench: Bench;
  const sheetFor = (): Sheet => (innerWidth >= innerHeight * 0.95 ? { w: 1.414, h: 1 } : { w: 1, h: 1.414 });
  try {
    // The audio engine is looked up through this object so that the real one can replace the
    // silent one once it has loaded.
    const proxy = new Proxy({} as AudioEngine, { get: (_t, k: keyof AudioEngine) => audio[k] });
    bench = new Bench(bath, proxy, sheetFor(), PALETTES[0]!, coarse ? 2048 : 3072);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    app.append(h('div', { id: 'fallback' }, h('p', {}, msg)));
    window.endpaper = { ready: false, error: msg };
    return;
  }
  const overlay = new Overlay(toolsCanvas);
  const show = new Show(bench, sheetFor, Math.random);

  // ---- state ----
  let tool: ToolId = 'drop';
  let size = 1;
  let ink = 0;
  let swirlDir = 1;
  let palette: NamedPalette = PALETTES[0]!;
  let foley = false;
  let music = false;
  let audioLoaded = false;

  // ---- top bar ----
  const captionEl = h('div', { id: 'caption', class: 'off', 'aria-live': 'polite' }, h('b'), h('span'));
  const setCaption = (title: string, note: string): void => {
    captionEl.firstElementChild!.textContent = title;
    captionEl.lastElementChild!.textContent = note;
    captionEl.classList.toggle('off', !title && !note);
  };
  const navBtn = (icon: string, label: string, onclick: () => void, title = label): HTMLButtonElement =>
    h('button', { class: 'nav', title, 'aria-label': title, onclick, html: `${icon}<span>${label}</span>` });
  const watchBtn = navBtn(ICON.play, 'Watch', () => (show.running ? takeOver() : startShow()), 'Watch the bench work by itself');
  const foleyBtn = navBtn(ICON.water, 'Sounds', () => setSound(!foley, music), 'Sounds of the bath');
  const musicBtn = navBtn(ICON.note, 'Music', () => setSound(foley, !music), 'Music that follows the work');
  const top = h('header', { id: 'top' },
    h('div', { class: 'brand' }, 'Endpaper', h('small', {}, 'marbled paper')),
    h('nav', {},
      navBtn(ICON.book, 'Patterns', () => openBook(host), 'The pattern book'),
      watchBtn,
      navBtn(ICON.kept, 'Kept', () => openKept(host), 'Papers you have kept'),
      foleyBtn, musicBtn,
      navBtn(ICON.info, 'About', () => openAbout(host), 'About Endpaper'),
    ));
  foleyBtn.setAttribute('aria-pressed', 'false');
  musicBtn.setAttribute('aria-pressed', 'false');

  // ---- dock ----
  const toolBtns = new Map<ToolId, HTMLButtonElement>();
  const toolGroup = h('div', { class: 'group', role: 'group', 'aria-label': 'Tools' });
  for (const t of TOOLS) {
    const b = h('button', { class: 'tool', title: `${t.name}: ${t.hint}`, 'aria-label': t.name, html: ICON[t.id], onclick: () => pickTool(t.id) });
    toolBtns.set(t.id, b);
    toolGroup.append(b);
  }
  const sizeBtns = ['Fine', 'Medium', 'Broad'].map((name, i) =>
    h('button', { class: 'tool small', title: `${name} tool`, 'aria-label': `${name} tool`, onclick: () => pickSize(i) }, 'SML'[i]!));
  const dirBtn = h('button', { class: 'tool small', title: 'Turn the other way', 'aria-label': 'Turn the other way', onclick: () => { swirlDir = -swirlDir; dirBtn.textContent = swirlDir > 0 ? '↻' : '↺'; } }, '↻');
  const sizeGroup = h('div', { class: 'group', role: 'group', 'aria-label': 'Tool size' }, ...sizeBtns, dirBtn);
  const throwBtn = h('button', { class: 'tool text', title: 'Throw the chosen colour over the whole bath', html: `${ICON.throw}<span>Throw</span>`, onclick: () => throwInk() });
  const undoBtn = h('button', { class: 'tool small', title: 'Undo (Ctrl+Z)', 'aria-label': 'Undo', html: ICON.undo, onclick: () => { takeOver(); bench.undo(); } });
  const redoBtn = h('button', { class: 'tool small', title: 'Redo (Ctrl+Y)', 'aria-label': 'Redo', html: ICON.redo, onclick: () => { takeOver(); bench.redoLast(); } });
  const skimBtn = h('button', { class: 'tool small', title: 'Skim the bath clean', 'aria-label': 'Skim the bath clean', html: ICON.skim, onclick: () => newSheet() });
  const layBtn = h('button', { class: 'primary', onclick: () => { takeOver(); bench.layPaper(); } }, 'Lay the paper');
  const inkGroup = h('div', { class: 'group', role: 'group', 'aria-label': 'Colours' });
  const paletteSel = h('select', { class: 'plain', title: 'Change the set of colours', 'aria-label': 'Set of colours', onchange: () => setPalette(paletteById(paletteSel.value), true) },
    ...PALETTES.map((p) => h('option', { value: p.id }, p.title)));
  const dock = h('footer', { id: 'dock' },
    h('div', { class: 'group' }, inkGroup, paletteSel),
    toolGroup, sizeGroup,
    h('div', { class: 'group' }, throwBtn, undoBtn, redoBtn, skimBtn),
    layBtn);

  const printbar = h('footer', { id: 'printbar', class: 'off' },
    h('button', { class: 'primary', onclick: () => openSave(host) }, 'Save the picture'),
    h('button', { class: 'ghost', onclick: () => openMake(host) }, 'Make it real'),
    h('button', { class: 'ghost', onclick: () => openKept(host, true) }, 'Keep it'),
    h('button', { class: 'ghost', onclick: () => { bench.leavePrint(); } }, 'Back to the bath'),
    h('button', { class: 'ghost', onclick: () => newSheet() }, 'New sheet'));

  const takeoverEl = h('div', { id: 'takeover', class: 'off' }, 'Touch the bath to take over');
  const drawer = h('aside', { id: 'drawer', 'aria-hidden': 'true' });
  app.append(top, captionEl, dock, printbar, takeoverEl, drawer);

  // ---- behaviour ----
  function refreshInks(): void {
    inkGroup.replaceChildren();
    palette.inks.forEach((k, i) => {
      inkGroup.append(h('button', {
        class: 'jar', style: `background:${toHex(k.rgb)}`, title: k.name, 'aria-label': k.name,
        'aria-pressed': String(ink === i), onclick: () => pickInk(i),
      }));
    });
    inkGroup.append(h('button', {
      class: 'jar clear', title: 'Gall water: opens a clear space in the colour', 'aria-label': 'Gall water',
      'aria-pressed': String(ink === INK_CLEAR), onclick: () => pickInk(INK_CLEAR),
    }));
  }
  function pickInk(i: number): void {
    ink = i;
    refreshInks();
    audio.ui('pick');
  }
  function pickTool(t: ToolId): void {
    tool = t;
    for (const [id, b] of toolBtns) b.setAttribute('aria-pressed', String(id === t));
    dirBtn.hidden = t !== 'swirl';
    hint(TOOLS.find((x) => x.id === t)!.hint);
    audio.ui('pick');
  }
  function pickSize(i: number): void {
    size = i;
    sizeBtns.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
    audio.ui('tap');
  }
  function setPalette(p: NamedPalette, recolour: boolean): void {
    palette = p;
    paletteSel.value = p.id;
    if (ink !== INK_CLEAR && ink >= p.inks.length) ink = 0;
    refreshInks();
    if (recolour) bench.setPalette(p);
  }
  let hintTimer = 0;
  function hint(text: string): void {
    if (show.running) return;
    setCaption('', text);
    clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => { if (!show.running) setCaption('', ''); }, 4200);
  }
  function refreshButtons(): void {
    undoBtn.disabled = !bench.canUndo;
    redoBtn.disabled = !bench.canRedo;
  }
  function throwInk(): void {
    takeOver();
    const { w, h: sh } = bench.piece.sheet;
    const area = (w + 2 * TRAY_MARGIN) * (sh + 2 * TRAY_MARGIN) / 1.9;
    const t = THROW[size]!;
    bench.mark();
    bench.play({ kind: 'scatter', ink, count: Math.round(t.per * area), size: t.size, seed: Math.floor(Math.random() * 0x7fffffff) }, 'whisk');
    refreshButtons();
  }
  function newSheet(): void {
    takeOver();
    bench.reset(sheetFor(), palette);
    audio.clear();
    layout();
    refreshButtons();
  }
  function startShow(first?: Recipe): void {
    closeDrawer();
    show.start(first);
    watchBtn.innerHTML = `${ICON.stop}<span>Stop</span>`;
    takeoverEl.classList.remove('off');
    syncPaletteFromBench();
    layout();
  }
  function takeOver(): void {
    if (!show.running) return;
    show.stop();
  }
  show.onCaption = setCaption;
  show.onEnd = () => {
    watchBtn.innerHTML = `${ICON.play}<span>Watch</span>`;
    takeoverEl.classList.add('off');
    syncPaletteFromBench();
    refreshButtons();
  };
  function syncPaletteFromBench(): void {
    // The show changes the colours on the bench; the jars follow.
    const current = bench.piece.palette;
    const named = PALETTES.find((p) => p.inks.length === current.inks.length && p.inks.every((k, i) => toHex(k.rgb) === toHex(current.inks[i]!.rgb)));
    if (named) setPalette(named, false);
    else { palette = { id: 'custom', title: 'Your colours', note: '', ...current }; refreshInks(); }
  }

  async function setSound(wantFoley: boolean, wantMusic: boolean): Promise<void> {
    foley = wantFoley;
    music = wantMusic;
    foleyBtn.setAttribute('aria-pressed', String(foley));
    musicBtn.setAttribute('aria-pressed', String(music));
    if ((foley || music) && !audioLoaded) {
      audioLoaded = true;
      try {
        const engine = await loadAudio({ seed: Math.floor(Math.random() * 0x7fffffff) });
        if (engine) {
          audio = engine;
          bench.setPalette(bench.piece.palette);
        }
      } catch (e) {
        console.warn('Sound is not available:', e);
      }
    }
    audio.setFoley(foley);
    audio.setScore(music);
    if (foley || music) await audio.resume().catch(() => {});
    else audio.suspend();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) audio.suspend();
    else if (foley || music) void audio.resume().catch(() => {});
  });

  bench.onChange = refreshButtons;
  bench.onMode = (m: Mode) => {
    const print = m === 'print';
    const bathMode = m === 'bath';
    dock.classList.toggle('off', !bathMode);
    printbar.classList.toggle('off', !print || show.running);
    toolsCanvas.classList.toggle('print', !bathMode);
    if (bathMode && !show.running) closeDrawer();
    layout();
  };

  // ---- the drawer ----
  let drawerOpen = false;
  function openDrawer(title: string, body: HTMLElement): void {
    drawer.replaceChildren(
      h('header', {}, h('h2', {}, title), h('button', { onclick: closeDrawer, 'aria-label': 'Close' }, 'Close')),
      h('div', { class: 'body' }, body));
    drawer.classList.add('open');
    drawer.setAttribute('aria-hidden', 'false');
    drawerOpen = true;
    host.onClose = null;
  }
  function closeDrawer(): void {
    if (!drawerOpen) return;
    drawer.classList.remove('open');
    drawer.setAttribute('aria-hidden', 'true');
    drawerOpen = false;
    host.onClose?.();
    host.onClose = null;
  }
  const host: PanelHost = {
    bench,
    open: openDrawer,
    close: closeDrawer,
    onClose: null,
    sheet: sheetFor,
    watch: (r) => { closeDrawer(); show.demonstrate(r); watchBtn.innerHTML = `${ICON.stop}<span>Stop</span>`; takeoverEl.classList.remove('off'); syncPaletteFromBench(); layout(); },
    make: (r) => {
      takeOver();
      closeDrawer();
      const sheet = sheetFor();
      const p = paletteById(r.palette);
      bench.reset(sheet, p);
      setPalette(p, false);
      for (const s of r.steps(sheet, Math.floor(Math.random() * 0x7fffffff))) bench.apply(s.gesture);
      bench.mark();
      layout();
      refreshButtons();
      hint(`${r.title}: add to it, or lay the paper.`);
    },
    loaded: () => { takeOver(); syncPaletteFromBench(); layout(); refreshButtons(); },
    palette: () => palette,
    recolour: (p) => { palette = { id: 'custom', title: 'Your colours', note: '', ...p }; refreshInks(); bench.setPalette(p); },
    audio: () => audio,
  };

  // ---- layout ----
  let dpr = 1;
  function layout(): void {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.round(innerWidth * dpr);
    const H = Math.round(innerHeight * dpr);
    bench.renderer.resize(W, H);
    overlay.resize(W, H);
    const topH = top.getBoundingClientRect().height * dpr;
    const bottomEl = bench.mode === 'bath' ? dock : printbar;
    const dockH = Math.max(bottomEl.getBoundingClientRect().height, 70) * dpr;
    const { w, h: sh } = bench.piece.sheet;
    const pad = 0.05;
    const availW = W;
    const availH = H - topH - dockH;
    const outerW = w + 2 * (TRAY_MARGIN + 0.028 + pad);
    const outerH = sh + 2 * (TRAY_MARGIN + 0.028 + pad);
    const scale = Math.max(40, Math.min(availW / outerW, availH / outerH));
    bench.view = { scale, x: 0.5 * (W - w * scale), y: topH + 0.5 * (availH - sh * scale) };
    // The finished print is shown a little larger than it lay on the bath.
    const ps = Math.min((availW * 0.9) / w, (availH * 0.94) / sh);
    bench.printRect = { cx: W / 2, cy: topH + availH / 2, hw: 0.5 * w * ps, hh: 0.5 * sh * ps };
    bench.renderer.setResolution(Math.max(w, sh) * scale);
    bench.setPrintResolution(Math.max(w, sh) * ps);
    bench.invalidate();
  }
  window.addEventListener('resize', layout);

  // ---- input ----
  let pointer: number | null = null;
  let hover: { x: number; y: number } | null = null;
  let drag: { x0: number; y0: number; x: number; y: number; started: boolean; lastEmit: number } | null = null;
  const trayPoint = (e: PointerEvent): [number, number] => {
    const r = toolsCanvas.getBoundingClientRect();
    return bench.toTray((e.clientX - r.left) * dpr, (e.clientY - r.top) * dpr);
  };

  function sprinkleAt(x: number, y: number): void {
    const s = SPRINKLE[size]!;
    bench.play({ kind: 'sprinkle', ink, x, y, radius: s.radius, count: s.count, size: s.size, seed: Math.floor(Math.random() * 0x7fffffff) }, 'brush', 2.2);
  }

  toolsCanvas.addEventListener('pointerdown', (e) => {
    if (pointer !== null || e.button > 0) return;
    if (drawerOpen) { closeDrawer(); return; }
    if (show.running) { takeOver(); if (bench.mode !== 'bath') return; }
    if (bench.mode !== 'bath') return;
    const [x, y] = trayPoint(e);
    if (!bench.inTray(x, y)) return;
    e.preventDefault();
    pointer = e.pointerId;
    toolsCanvas.setPointerCapture(e.pointerId);
    drag = { x0: x, y0: y, x, y, started: false, lastEmit: performance.now() };
    switch (tool) {
      case 'drop':
        bench.holdDrop(ink, x, y, DROP_R[size]!);
        break;
      case 'swirl':
        bench.holdSwirl(x, y, swirlDir, SWIRL[size]!, SWIRL[size]! * 0.7);
        break;
      case 'sprinkle':
        bench.mark();
        sprinkleAt(x, y);
        break;
      case 'stylus':
        bench.strokeStart({ kind: 'stroke', tines: 1, spacing: 1, lambda: STYLUS[size]!, strength: 1, barAngle: 0 }, x, y);
        drag.started = true;
        break;
      case 'rake':
      case 'comb':
        break;
    }
    refreshButtons();
  });

  toolsCanvas.addEventListener('pointermove', (e) => {
    const [x, y] = trayPoint(e);
    hover = e.pointerType === 'mouse' && bench.mode === 'bath' && bench.inTray(x, y) ? { x, y } : null;
    if (hover) bench.invalidate();
    if (pointer !== e.pointerId || !drag) return;
    drag.x = x; drag.y = y;
    const moved = Math.hypot(x - drag.x0, y - drag.y0);
    switch (tool) {
      case 'stylus': {
        const evs = e.getCoalescedEvents?.() ?? [];
        for (const c of evs) { const [cx, cy] = trayPoint(c); bench.strokeMove(cx, cy); }
        bench.strokeMove(x, y);
        break;
      }
      case 'rake':
        if (!drag.started && moved > 0.025) {
          const a = Math.atan2(y - drag.y0, x - drag.x0);
          bench.strokeStart({ kind: 'stroke', tines: 24, spacing: RAKE[size]!, lambda: 0.016, strength: 1, barAngle: a + Math.PI / 2, endless: true }, drag.x0, drag.y0);
          drag.started = true;
        }
        if (drag.started) bench.strokeMove(x, y);
        break;
      case 'sprinkle': {
        const now = performance.now();
        if (now - drag.lastEmit > 70) { drag.lastEmit = now; sprinkleAt(x, y); }
        break;
      }
      case 'comb':
        bench.invalidate();
        break;
      default:
        break;
    }
  });

  const finish = (e: PointerEvent): void => {
    if (pointer !== e.pointerId || !drag) return;
    pointer = null;
    const [x, y] = trayPoint(e);
    const d = drag;
    drag = null;
    switch (tool) {
      case 'drop':
      case 'swirl':
        bench.release();
        break;
      case 'stylus':
      case 'rake':
        if (d.started) bench.strokeEnd(x, y);
        break;
      case 'comb': {
        const moved = Math.hypot(x - d.x0, y - d.y0);
        if (moved < 0.04) { hint('Swipe across the bath to pull the comb through.'); break; }
        // Snap to the nearest fifteen degrees: a comb is pulled straight.
        const a = Math.round(Math.atan2(y - d.y0, x - d.x0) / (Math.PI / 12)) * (Math.PI / 12);
        const spacing = COMB[size]!;
        bench.playComb(pass(bench.piece.sheet, a, spacing, { drag: spacing * 2.9, lambda: spacing * 0.34 }), 'comb');
        break;
      }
      default:
        break;
    }
    refreshButtons();
  };
  toolsCanvas.addEventListener('pointerup', finish);
  toolsCanvas.addEventListener('pointercancel', finish);
  toolsCanvas.addEventListener('pointerleave', () => { hover = null; bench.invalidate(); });
  toolsCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); takeOver(); bench.undo(); }
    else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); takeOver(); bench.redoLast(); }
    else if (e.key === 'Escape') closeDrawer();
    else if (!mod && e.key >= '1' && e.key <= '6') pickTool(TOOLS[Number(e.key) - 1]!.id);
  });

  // ---- the loop ----
  let last = performance.now();
  const hoverRadius = (): number => (tool === 'drop' ? DROP_R[size]! : tool === 'sprinkle' ? SPRINKLE[size]!.radius
    : tool === 'stylus' ? STYLUS[size]! : tool === 'swirl' ? SWIRL[size]! : tool === 'rake' ? 0.012 : 0.012);
  function frame(now: number): void {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    const raw = now - last;
    last = now;
    show.update();
    if (!bench.needsFrame && !show.running && !drag) {
      overlay.draw(bench.view, [], hover && !drag ? { ...hover, r: hoverRadius() } : null);
      return;
    }
    bench.renderer.pace(raw);
    bench.frame(dt);
    const sprites: Sprite[] = [];
    if (bench.sprite) sprites.push(bench.sprite);
    if (drag && tool === 'comb') {
      // Preview: the comb lies across the way the visitor is swiping.
      const moved = Math.hypot(drag.x - drag.x0, drag.y - drag.y0);
      if (moved > 0.04) {
        const a = Math.round(Math.atan2(drag.y - drag.y0, drag.x - drag.x0) / (Math.PI / 12)) * (Math.PI / 12);
        const { w, h: sh } = bench.piece.sheet;
        const span = Math.abs(Math.sin(a)) * w + Math.abs(Math.cos(a)) * sh + 2 * TRAY_MARGIN;
        sprites.push({ kind: 'comb', x: w / 2 - Math.cos(a) * 0.02 + (drag.x0 - w / 2) * Math.abs(Math.cos(a)), y: sh / 2 + (drag.y0 - sh / 2) * Math.abs(Math.sin(a)), angle: a + Math.PI / 2, span, spacing: COMB[size]!, phase: 0, alpha: 0.75 });
      }
    }
    overlay.draw(bench.view, sprites, hover && !drag && bench.mode === 'bath' ? { ...hover, r: hoverRadius() } : null);
  }

  // ---- go ----
  refreshInks();
  pickTool('drop');
  pickSize(1);
  setCaption('', '');
  layout();
  refreshButtons();
  window.endpaper = {
    ready: true, bench, show,
    run: (seconds: number) => { for (let t = 0; t < seconds; t += 1 / 60) { show.update(); bench.frame(1 / 60); } },
    state: () => ({ mode: bench.mode, gestures: bench.gestureCount, ops: bench.ops.length, show: show.running, recipe: show.current?.id ?? null, settled: bench.renderer.settled, tool, size, ink }),
  };
  // ?pattern=id opens the show on that paper; ?make=id puts it on the bath at once; ?show=0
  // opens on a clean bath.
  const want = params.get('pattern');
  const make = params.get('make');
  if (make) host.make(recipeById(make));
  else if (params.get('show') === '0') hint('Choose a colour and touch the bath.');
  else startShow(want ? recipeById(want) : undefined);
  requestAnimationFrame(frame);
  void RECIPES;
}

boot();
