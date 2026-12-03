// Endpaper: the page. Builds the interface round the bench, turns pointer input into gestures,
// and runs the frame loop.

import './style.css';
import { SPANISH_LAY, TRAY_MARGIN, expandPiece, parsePiece, serializePiece, type Sheet } from '../core/gestures';
import { INK_CLEAR, PALETTES, paletteById, toHex, type NamedPalette } from '../core/inks';
import { traceBack } from '../core/ops';
import { makeRng } from '../core/rng';
import { pass, recipeById, type Recipe } from '../core/recipes';
import { BARE } from '../core/types';
import { type AudioEngine } from '../audio/api';
import { createSilentAudio } from '../audio/silent';
import { Bench, type Mode, type Sprite } from './bench';
import { ICON, h, press } from './dom';
import { Overlay } from './overlay';
import { Show } from './show';
import { loadAudio } from './sound';
import { preferPlayback } from '../audio/session';
import { openMake } from './make';
import { openAbout, openBook, openColours, openKept, openSave, type PanelHost } from './panels';
import { tracePicture, type PictureOptions } from './picture';

type ToolId = 'drop' | 'sprinkle' | 'stylus' | 'rake' | 'comb' | 'swirl';

const TOOLS: readonly { id: ToolId; name: string; hint: string }[] = [
  { id: 'drop', name: 'Drop', hint: 'Touch the bath to let a drop fall. Hold for a bigger one.' },
  { id: 'sprinkle', name: 'Sprinkle', hint: 'Drag to shake droplets from the brush.' },
  { id: 'stylus', name: 'Stylus', hint: 'Draw through the colour.' },
  { id: 'rake', name: 'Rake', hint: 'Draw a row of pins, as wide as the bath, through the colour.' },
  { id: 'comb', name: 'Comb', hint: 'Swipe across the bath: the comb is pulled straight through, the way you swiped.' },
  { id: 'swirl', name: 'Curl', hint: 'Touch to circle the stylus on the spot. Hold to keep circling.' },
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
      /** Stop the page moving by itself, so that only run() advances it. */
      hold?: (on: boolean) => void;
      state?: () => Record<string, unknown>;
      /**
       * Compare the shader with the reference: trace an n x n grid of points over the sheet both
       * on the GPU and in double precision on the CPU, and count the points that disagree.
       */
      agree?: (n: number) => { points: number; differ: number };
      /** The piece as it would be saved. */
      saved?: () => string;
      /** True when the piece, saved and read back, gives exactly the operations on the bath. */
      faithful?: () => boolean;
      audio?: () => AudioEngine;
      /** Trace a picture of the print and return the PNG, for tests. */
      picture?: (o: PictureOptions) => Promise<Blob | null>;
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
  // ?seed=n makes every random choice repeatable, for pictures and tests.
  const random: () => number = params.has('seed') ? makeRng(Number(params.get('seed')) || 1).next : Math.random;
  const show = new Show(bench, sheetFor, random);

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
  const setWatch = (running: boolean): void => {
    watchBtn.innerHTML = running ? `${ICON.stop}<span>Stop</span>` : `${ICON.play}<span>Watch</span>`;
    const label = running ? 'Stop the show' : 'Watch the bench work by itself';
    watchBtn.title = label;
    watchBtn.setAttribute('aria-label', label);
  };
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
  /** A dock button: it answers a click, and a touch the browser would not make a click of. */
  const dockBtn = (attrs: Record<string, string>, fn: () => void, ...children: string[]): HTMLButtonElement => {
    const b = h('button', attrs, ...children);
    press(b, fn);
    return b;
  };
  for (const t of TOOLS) {
    const b = dockBtn({ class: 'tool', title: `${t.name}: ${t.hint}`, 'aria-label': t.name, html: ICON[t.id] }, () => pickTool(t.id));
    toolBtns.set(t.id, b);
    toolGroup.append(b);
  }
  const sizeBtns = ['Fine', 'Medium', 'Broad'].map((name, i) =>
    dockBtn({ class: 'tool small', title: `${name} tool`, 'aria-label': `${name} tool` }, () => pickSize(i), 'SML'[i]!));
  const dirBtn = dockBtn({ class: 'tool small', title: 'Turn the other way', 'aria-label': 'Turn the other way' },
    () => { swirlDir = -swirlDir; dirBtn.textContent = swirlDir > 0 ? '↻' : '↺'; }, '↻');
  const sizeGroup = h('div', { class: 'group', role: 'group', 'aria-label': 'Tool size' }, ...sizeBtns, dirBtn);
  const throwBtn = dockBtn({ class: 'tool text', title: 'Throw the chosen colour over the whole bath', 'aria-label': 'Throw the chosen colour over the whole bath', html: `${ICON.throw}<span>Throw</span>` }, () => throwInk());
  const undoBtn = dockBtn({ class: 'tool small', title: 'Undo (Ctrl+Z)', 'aria-label': 'Undo', html: ICON.undo }, () => undo());
  const redoBtn = dockBtn({ class: 'tool small', title: 'Redo (Ctrl+Y)', 'aria-label': 'Redo', html: ICON.redo }, () => { takeOver(); bench.redoLast(); });
  const skimBtn = dockBtn({ class: 'tool small', title: 'Skim the bath clean', 'aria-label': 'Skim the bath clean', html: ICON.skim }, () => newSheet());
  // The switch and the piece always agree on how the sheet is laid, so a paper is kept as it will print.
  let rock = false;
  const setRock = (on: boolean): void => {
    rock = on;
    rockBtn.setAttribute('aria-pressed', String(on));
  };
  const rockBtn = dockBtn({
    class: 'tool small', title: 'Rock the sheet as it is laid: the Spanish wave', 'aria-label': 'Rock the sheet as it is laid', 'aria-pressed': 'false', html: ICON.rock,
  }, () => {
    takeOver();
    setRock(!rock);
    bench.setLay(rock ? SPANISH_LAY : null);
    hint(rock ? 'The sheet will be rocked as it goes down, and print in bands of light and shade.' : 'The sheet will be laid still.');
  });
  const layBtn = dockBtn({ class: 'primary' }, () => { takeOver(); bench.setLay(rock ? SPANISH_LAY : null); bench.layPaper(); }, 'Lay the paper');
  const inkGroup = h('div', { class: 'group', role: 'group', 'aria-label': 'Colours' });
  const paletteSel = h('select', {
    class: 'plain', title: 'Change the set of colours', 'aria-label': 'Set of colours',
    onchange: () => { if (paletteSel.value !== 'custom') { takeOver(); setPalette(paletteById(paletteSel.value), true); } },
  }, ...PALETTES.map((p) => h('option', { value: p.id }, p.title)));
  const customOption = h('option', { value: 'custom' }, 'Your colours');
  inkGroup.classList.add('inks');
  toolGroup.classList.add('tools');
  sizeGroup.classList.add('sizes');
  const dock = h('footer', { id: 'dock' },
    inkGroup,
    h('div', { class: 'group palette' }, paletteSel,
      dockBtn({ class: 'tool small', title: 'Change the colours', 'aria-label': 'Change the colours', html: ICON.palette }, () => openColours(host))),
    toolGroup, sizeGroup,
    h('div', { class: 'group acts' }, throwBtn, undoBtn, redoBtn, skimBtn),
    h('div', { class: 'group lay' }, rockBtn, layBtn));

  const printbar = h('footer', { id: 'printbar', class: 'off' },
    h('button', { class: 'primary', onclick: () => openSave(host) }, 'Save the picture'),
    h('button', { class: 'ghost', onclick: () => openMake(host) }, 'Make it real'),
    h('button', { class: 'ghost', onclick: () => openKept(host, true) }, 'Keep it'),
    h('button', { class: 'ghost', onclick: () => openColours(host) }, 'Colours'),
    h('button', { class: 'ghost', onclick: () => { closeDrawer(); bench.leavePrint(); hint('The bath as you left it.'); } }, 'Back to the bath'),
    h('button', { class: 'ghost', onclick: () => newSheet() }, 'New sheet'));

  const takeoverEl = h('div', { id: 'takeover', class: 'off' }, 'Touch the bath to take over');
  const drawer = h('aside', { id: 'drawer', 'aria-hidden': 'true', inert: true });
  app.append(top, captionEl, dock, printbar, takeoverEl, drawer);

  // ---- behaviour ----
  function refreshInks(): void {
    inkGroup.replaceChildren();
    palette.inks.forEach((k, i) => {
      inkGroup.append(dockBtn({ class: 'jar', style: `background:${toHex(k.rgb)}`, title: k.name, 'aria-label': k.name, 'aria-pressed': String(ink === i) }, () => pickInk(i)));
    });
    inkGroup.append(dockBtn({
      class: 'jar clear', title: 'Gall water: opens a clear space in the colour', 'aria-label': 'Gall water', 'aria-pressed': String(ink === INK_CLEAR),
    }, () => pickInk(INK_CLEAR)));
    // The select names the set on the bench, or says the colours are the visitor's own.
    if (palette.id === 'custom') { if (!customOption.isConnected) paletteSel.append(customOption); } else customOption.remove();
    paletteSel.value = palette.id;
  }
  function pickInk(i: number): void {
    // Only the marks change: the jar that was pressed stays where it is, with the focus on it.
    ink = i;
    [...inkGroup.children].forEach((b, k) => b.setAttribute('aria-pressed', String(k === i || (i === INK_CLEAR && k === palette.inks.length))));
    if (i === INK_CLEAR) hint('Gall water: it lands like colour and leaves a clear space.');
    else hint(palette.inks[i]?.name ?? '');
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
    if (recolour) {
      bench.setPalette(p);
      // A paper that uses more inks than the set has keeps its own for the rest: show what is there.
      if (bench.piece.palette.inks.length !== p.inks.length) palette = { id: 'custom', title: 'Your colours', note: '', ...bench.piece.palette };
    }
    if (ink !== INK_CLEAR && ink >= palette.inks.length) ink = 0;
    refreshInks();
  }
  let hintTimer = 0;
  function hint(text: string, title = ''): void {
    if (show.running) return;
    setCaption(title, text);
    clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => { if (!show.running) setCaption('', ''); }, 4500);
  }
  function refreshButtons(): void {
    undoBtn.disabled = !bench.canUndo;
    redoBtn.disabled = !bench.canRedo;
    const what = bench.undoRestores ? 'Bring back the bath that was cleared (Ctrl+Z)' : 'Undo (Ctrl+Z)';
    undoBtn.title = what;
  }
  function undo(): void {
    takeOver();
    if (bench.undo() === 'restored') {
      syncPaletteFromBench();
      setRock(bench.piece.lay !== undefined);
      layout();
      hint('The bath is back as it was.');
    }
    refreshButtons();
  }
  function throwInk(): void {
    takeOver();
    const { w, h: sh } = bench.piece.sheet;
    const area = (w + 2 * TRAY_MARGIN) * (sh + 2 * TRAY_MARGIN) / 1.9;
    const t = THROW[size]!;
    bench.mark();
    bench.play({ kind: 'scatter', ink, count: Math.round(t.per * area), size: t.size, seed: Math.floor(random() * 0x7fffffff) }, 'whisk');
    refreshButtons();
  }
  function newSheet(): void {
    takeOver();
    closeDrawer();
    const had = bench.gestureCount > 0;
    // A clean bath takes the colours it had, back at the size of their own set.
    const named = PALETTES.find((p) => p.id === palette.id) ?? palette;
    bench.reset(sheetFor(), named);
    setPalette(named, false);
    audio.clear();
    setRock(false);
    layout();
    refreshButtons();
    if (had) hint('The bath is skimmed clean. Undo brings the old one back.');
  }
  function startShow(first?: Recipe): void {
    closeDrawer();
    const had = bench.gestureCount > 0 && !show.running;
    show.start(first);
    setWatch(true);
    takeoverEl.classList.remove('off');
    layout();
    if (had) refreshButtons();
  }
  function takeOver(): void {
    if (!show.running) return;
    show.stop();
  }
  show.onCaption = (title, note) => { clearTimeout(hintTimer); setCaption(title, note); };
  show.onBegin = () => { syncPaletteFromBench(); setRock(bench.piece.lay !== undefined); };
  show.onEnd = (handed) => {
    setWatch(false);
    takeoverEl.classList.add('off');
    syncBars();
    syncPaletteFromBench();
    setRock(bench.piece.lay !== undefined);
    refreshButtons();
    layout();
    // Say whose bath it is now, and what is in the visitor's hand.
    if (handed) hint('Yours now: add to it, or lay the paper.', handed.title);
    else if (bench.mode === 'bath') hint(`The bath is yours as it stands. ${TOOLS.find((x) => x.id === tool)!.hint}`);
  };
  function syncPaletteFromBench(): void {
    // The show changes the colours on the bench; the jars follow.
    const current = bench.piece.palette;
    const named = PALETTES.find((p) => p.inks.length === current.inks.length && toHex(p.paper) === toHex(current.paper)
      && p.inks.every((k, i) => toHex(k.rgb) === toHex(current.inks[i]!.rgb)));
    if (named) setPalette(named, false);
    else {
      palette = { id: 'custom', title: 'Your colours', note: '', ...current };
      if (ink !== INK_CLEAR && ink >= palette.inks.length) ink = 0;
      refreshInks();
    }
  }

  async function setSound(wantFoley: boolean, wantMusic: boolean): Promise<void> {
    foley = wantFoley;
    music = wantMusic;
    foleyBtn.setAttribute('aria-pressed', String(foley));
    musicBtn.setAttribute('aria-pressed', String(music));
    // Inside the click and before the engine loads, so the context is made in that session.
    if (foley || music) preferPlayback((globalThis as { navigator?: unknown }).navigator);
    if ((foley || music) && !audioLoaded) {
      audioLoaded = true;
      try {
        const engine = await loadAudio({ seed: Math.floor(random() * 0x7fffffff) });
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
    if (foley || music) {
      await audio.resume().catch(() => {});
      if (!audio.running) {
        // The browser would not start it: do not show a switch as on that makes no sound.
        foley = false;
        music = false;
        foleyBtn.setAttribute('aria-pressed', 'false');
        musicBtn.setAttribute('aria-pressed', 'false');
        hint('This browser would not start the sound. Try again after touching the page.');
      }
    } else audio.suspend();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) audio.suspend();
    else if (foley || music) void audio.resume().catch(() => {});
  });

  bench.onChange = refreshButtons;
  /** The bar under the tray: tools on the bath, the print's buttons once it is pulled. */
  function syncBars(): void {
    const bathMode = bench.mode === 'bath';
    const printing = bench.mode === 'print' && !show.running;
    dock.classList.toggle('off', !bathMode);
    dock.inert = !bathMode;
    // While the show runs the print is only passing through.
    printbar.classList.toggle('off', !printing);
    printbar.inert = !printing;
    toolsCanvas.classList.toggle('print', !bathMode);
  }
  bench.onMode = (m: Mode) => {
    syncBars();
    if (m !== 'bath' && !show.running) setCaption('', '');
    layout();
  };

  // ---- the drawer ----
  let drawerOpen = false;
  let opener: Element | null = null;
  function openDrawer(title: string, body: HTMLElement): void {
    // Whatever the panel before this one was doing (tracing a picture, say) stops with it.
    host.onClose?.();
    host.onClose = null;
    if (!drawerOpen) opener = document.activeElement;
    const close = h('button', { onclick: closeDrawer, 'aria-label': 'Close this panel' }, 'Close');
    drawer.replaceChildren(h('header', {}, h('h2', {}, title), close), h('div', { class: 'body' }, body));
    drawer.inert = false;
    drawer.classList.add('open');
    drawer.setAttribute('aria-hidden', 'false');
    drawerOpen = true;
    app.classList.add('paneled');
    layout();
    // The panel is where the visitor now is: the keyboard goes with them.
    close.focus({ preventScroll: true });
  }
  function closeDrawer(): void {
    if (!drawerOpen) return;
    // The focus leaves the panel before the panel is hidden from it.
    const back = opener instanceof HTMLElement && opener.isConnected && !opener.closest('[inert]') ? opener : null;
    if (drawer.contains(document.activeElement)) { if (back) back.focus({ preventScroll: true }); else (document.activeElement as HTMLElement).blur(); }
    opener = null;
    drawer.classList.remove('open');
    drawer.setAttribute('aria-hidden', 'true');
    drawer.inert = true;
    drawerOpen = false;
    app.classList.remove('paneled');
    host.onClose?.();
    host.onClose = null;
    layout();
  }
  const host: PanelHost = {
    bench,
    open: openDrawer,
    close: closeDrawer,
    onClose: null,
    sheet: sheetFor,
    watch: (r) => { closeDrawer(); show.demonstrate(r); setWatch(true); takeoverEl.classList.remove('off'); layout(); refreshButtons(); },
    make: (r) => {
      takeOver();
      closeDrawer();
      const sheet = sheetFor();
      const p = paletteById(r.palette);
      bench.reset(sheet, p);
      setPalette(p, false);
      // One Undo takes the whole paper off again; the next brings back what was there before.
      bench.mark();
      for (const s of r.steps(sheet, Math.floor(random() * 0x7fffffff))) bench.apply(s.gesture);
      bench.setLay(r.lay ?? null);
      setRock(r.lay !== undefined);
      layout();
      refreshButtons();
      hint(`${r.title}: add to it, or lay the paper.`);
    },
    loaded: () => { takeOver(); syncPaletteFromBench(); setRock(bench.piece.lay !== undefined); layout(); refreshButtons(); },
    palette: () => palette,
    recolour: (p) => {
      takeOver();
      palette = { id: 'custom', title: 'Your colours', note: '', ...p };
      refreshInks();
      bench.setPalette(p);
    },
    choosePalette: (id) => { takeOver(); setPalette(paletteById(id), true); },
    hint,
    audio: () => audio,
  };

  // ---- layout ----
  let dpr = 1;
  let bare = params.get('bare') === '1';
  const setBare = (on: boolean): void => {
    bare = on;
    app.classList.toggle('bare', on);
    layout();
  };
  /**
   * Share of the screen's own resolution the bath is drawn at. It drops while the visitor is
   * working if the device cannot keep up, and comes back when the bath is left alone. The
   * labels, the print and every export keep their full resolution throughout.
   */
  let quality = 1;
  let slowFrames = 0;
  let restAt = 0;
  function layout(): void {
    dpr = Math.min(window.devicePixelRatio || 1, 2) * quality;
    const W = Math.round(innerWidth * dpr);
    const H = Math.round(innerHeight * dpr);
    bench.renderer.resize(W, H);
    overlay.resize(W, H);
    // With the interface put away (H), the tray has the whole window bar a line for the caption.
    // On a wide window an open panel takes the right-hand side; the tray and the bars keep clear of it.
    const panelCss = drawerOpen && innerWidth >= 1000 ? drawer.getBoundingClientRect().width : 0;
    app.style.setProperty('--panel-w', `${panelCss}px`);
    // The caption has a line or two of its own under the top bar, clear of the tray.
    const captionH = innerHeight < 520 ? 22 : 44;
    const topH = (bare ? 26 : top.getBoundingClientRect().height + captionH) * dpr;
    const bottomEl = bench.mode === 'bath' ? dock : printbar;
    const barH = bare ? 8 : Math.max(bottomEl.getBoundingClientRect().height, 70);
    app.style.setProperty('--dock-h', `${Math.round(barH)}px`);
    // While the show runs, the line that says how to take over sits between tray and dock.
    const dockH = (barH + (show.running && !bare ? 40 : 0)) * dpr;
    const { w, h: sh } = bench.piece.sheet;
    const pad = 0.05;
    const availW = W - panelCss * dpr;
    const availH = Math.max(60 * dpr, H - topH - dockH);
    const outerW = w + 2 * (TRAY_MARGIN + 0.028 + pad);
    const outerH = sh + 2 * (TRAY_MARGIN + 0.028 + pad);
    const scale = Math.max(40, Math.min(availW / outerW, availH / outerH));
    bench.view = { scale, x: 0.5 * (availW - w * scale), y: topH + 0.5 * (availH - sh * scale) };
    // The finished print is shown a little larger than it lay on the bath.
    const ps = Math.max(20, Math.min((availW * 0.9) / w, (availH * 0.94) / sh));
    bench.printRect = { cx: availW / 2, cy: topH + availH / 2, hw: 0.5 * w * ps, hh: 0.5 * sh * ps };
    bench.renderer.setResolution(Math.max(w, sh) * scale / quality);
    bench.setPrintResolution(Math.max(w, sh) * ps / quality);
    bench.invalidate();
  }
  window.addEventListener('resize', () => {
    // A bath nobody has touched yet takes the shape of the window it is now in.
    const want = sheetFor();
    if (!show.running && bench.mode === 'bath' && bench.gestureCount === 0 && want.w !== bench.piece.sheet.w) {
      bench.reset(want, bench.piece.palette, false);
      setRock(false);
    }
    layout();
  });

  // ---- input ----
  let pointer: number | null = null;
  let hover: { x: number; y: number } | null = null;
  /** The gesture under the pointer. It keeps the tool it began with, whatever is picked meanwhile. */
  let drag: { tool: ToolId; x0: number; y0: number; x: number; y: number; started: boolean; lastEmit: number } | null = null;
  const trayPoint = (e: PointerEvent): [number, number] => {
    const r = toolsCanvas.getBoundingClientRect();
    return bench.toTray((e.clientX - r.left) * dpr, (e.clientY - r.top) * dpr);
  };

  /** So many CSS pixels, in sheet units: a finger that slips this far has not yet made a stroke. */
  const slip = (px: number): number => px * dpr / bench.view.scale;

  function sprinkleAt(x: number, y: number): void {
    const s = SPRINKLE[size]!;
    bench.play({ kind: 'sprinkle', ink, x, y, radius: s.radius, count: s.count, size: s.size, seed: Math.floor(random() * 0x7fffffff) }, 'brush', 2.2);
  }

  toolsCanvas.addEventListener('pointerdown', (e) => {
    if (pointer !== null || e.button > 0) return;
    // Working on the bath takes the keyboard off whatever button was pressed last, so that a
    // stray Space or Enter cannot press it again.
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) document.activeElement.blur();
    if (drawerOpen) { closeDrawer(); return; }
    // With no keyboard there is no H to bring the interface back: a touch does it.
    if (bare && (e.pointerType !== 'mouse' || show.running || bench.mode !== 'bath')) setBare(false);
    if (show.running) { takeOver(); if (bench.mode !== 'bath') return; }
    if (bench.mode !== 'bath') return;
    const [x, y] = trayPoint(e);
    // Colour can only land on the bath; a tool may be drawn in from the bench beside it.
    const lands = tool === 'drop' || tool === 'sprinkle' || tool === 'swirl';
    if (lands && !bench.inTray(x, y)) return;
    e.preventDefault();
    pointer = e.pointerId;
    toolsCanvas.setPointerCapture(e.pointerId);
    drag = { tool, x0: x, y0: y, x, y, started: false, lastEmit: performance.now() };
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
    switch (drag.tool) {
      case 'stylus': {
        const evs = e.getCoalescedEvents?.() ?? [];
        for (const c of evs) { const [cx, cy] = trayPoint(c); bench.strokeMove(cx, cy); }
        bench.strokeMove(x, y);
        break;
      }
      case 'rake':
        if (!drag.started && moved > Math.max(0.025, slip(16))) {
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
    switch (d.tool) {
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
        if (moved < Math.max(0.04, slip(24))) { hint('Swipe across the bath to pull the comb through.'); break; }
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
    // Escape closes the panel from anywhere, a field included.
    if (e.key === 'Escape') {
      if (drawerOpen) closeDrawer(); else if (bare) setBare(false);
      return;
    }
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return;
    // With a panel open the keys belong to the panel.
    if (drawerOpen) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); takeOver(); bench.redoLast(); }
    else if (!mod && e.key.toLowerCase() === 'h') {
      setBare(!bare);
      if (bare) { setCaption('', 'Press H or Esc to bring the interface back.'); window.setTimeout(() => { if (bare && !show.running) setCaption('', ''); }, 3500); }
    } else if (!mod && e.key >= '1' && e.key <= '6' && bench.mode === 'bath') pickTool(TOOLS[Number(e.key) - 1]!.id);
  });

  // ---- the loop ----
  let last = performance.now();
  const hoverRadius = (): number => (tool === 'drop' ? DROP_R[size]! : tool === 'sprinkle' ? SPRINKLE[size]!.radius
    : tool === 'stylus' ? STYLUS[size]! : tool === 'swirl' ? SWIRL[size]! : tool === 'rake' ? 0.012 : 0.012);
  /** While held, the page only moves when a test or a recording steps it. */
  let held = false;
  function frame(now: number): void {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    const raw = now - last;
    last = now;
    if (held) return;
    show.update();
    if (!bench.needsFrame && !show.running && !drag) {
      overlay.draw(bench.view, [], hover && !drag ? { ...hover, r: hoverRadius() } : null);
      return;
    }
    bench.renderer.pace(raw);
    step(dt);
    // Keep up: a run of slow frames while something is moving costs a notch of sharpness.
    const moving = bench.busy || bench.stroking || bench.holding || drag !== null;
    if (moving) {
      restAt = now + 900;
      slowFrames = raw > 42 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
      if (slowFrames > 10 && quality > 0.5) {
        quality = Math.max(0.5, quality - 0.17);
        slowFrames = 0;
        layout();
      }
    } else if (quality < 1 && now > restAt) {
      quality = 1;
      slowFrames = 0;
      layout();
    }
  }
  /** One frame: the bench, then the tools drawn over it. */
  function step(dt: number): void {
    bench.frame(dt);
    const sprites: Sprite[] = [];
    if (bench.sprite) sprites.push(bench.sprite);
    if (drag && drag.tool === 'comb') {
      // Preview: the comb lies across the way the visitor is swiping.
      const moved = Math.hypot(drag.x - drag.x0, drag.y - drag.y0);
      if (moved > Math.max(0.04, slip(24))) {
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
  app.classList.toggle('bare', bare);
  syncBars();
  layout();
  refreshButtons();
  window.endpaper = {
    ready: true, bench, show,
    run: (seconds: number) => { for (let t = 0; t < seconds; t += 1 / 60) { show.update(); step(1 / 60); } },
    hold: (on: boolean) => { held = on; },
    picture: (o: PictureOptions) => tracePicture(bench, o, () => {}).done,
    audio: () => audio,
    saved: () => serializePiece(bench.piece),
    faithful: () => JSON.stringify(expandPiece(parsePiece(serializePiece(bench.piece)))) === JSON.stringify(bench.ops),
    agree: (n: number) => {
      const { w, h: sh } = bench.piece.sheet;
      const gpu = bench.renderer.traceLabels([0, 0, w, sh], n, n, false);
      let differ = 0;
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const k = traceBack(bench.ops, (i + 0.5) * w / n, (j + 0.5) * sh / n);
          const op = k >= 0 ? bench.ops[k] : undefined;
          const want = op && op.kind === 'drop' ? op.ink : BARE;
          if (gpu[j * n + i] !== want) differ++;
        }
      }
      return { points: n * n, differ };
    },
    state: () => ({ quality, mode: bench.mode, gestures: bench.gestureCount, ops: bench.ops.length, show: show.running, recipe: show.current?.id ?? null, settled: bench.renderer.settled, tool, size, ink }),
  };
  // ?pattern=id opens the show on that paper; ?make=id puts it on the bath at once; ?show=0
  // opens on a clean bath.
  const want = params.get('pattern');
  const make = params.get('make');
  if (make) host.make(recipeById(make));
  else if (params.get('show') === '0') hint('Choose a colour and touch the bath.');
  else startShow(want ? recipeById(want) : undefined);
  requestAnimationFrame(frame);
}

boot();
