// The drawer's contents: the pattern book, the kept papers, saving, and the page about the page.

import { expandGesture, parsePiece, serializePiece, type Lay, type Sheet } from '../core/gestures';
import { PALETTES, hex, paletteById, toHex, type NamedPalette } from '../core/inks';
import { type Op } from '../core/ops';
import { RECIPES, type Recipe } from '../core/recipes';
import { type Palette } from '../core/types';
import { type AudioEngine } from '../audio/api';
import { type Bench } from './bench';
import { download, h } from './dom';
import { pictureSize, tracePicture, type PictureJob, type PictureOptions } from './picture';
import { forget, keep, listKept } from './store';

export interface PanelHost {
  readonly bench: Bench;
  open(title: string, body: HTMLElement): void;
  close(): void;
  /** Called once when the drawer closes, however it closes. */
  onClose: (() => void) | null;
  sheet(): Sheet;
  /** Have the bench make a pattern while the visitor watches. */
  watch(r: Recipe): void;
  /** Put a finished pattern on the bath at once. */
  make(r: Recipe): void;
  /** A kept piece was put back on the bench. */
  loaded(): void;
  palette(): NamedPalette;
  /** Change the colours of the inks on the bench, keeping which ink lies where. */
  recolour(p: Palette): void;
  /** Say something to the visitor in the line under the top bar. */
  hint(text: string): void;
  /** Switch to one of the named sets of colours. */
  choosePalette(id: string): void;
  audio(): AudioEngine;
}

/** A small picture of the print a list of operations gives, drawn into a 2D canvas. */
export function thumbnail(host: PanelHost, canvas: HTMLCanvasElement, ops: readonly Op[], sheet: Sheet, palette: Palette, width: number, lay: Lay | null = null): void {
  const r = host.bench.renderer;
  const w = Math.round(width);
  const hgt = Math.round(width * sheet.h / sheet.w);
  canvas.width = w;
  canvas.height = hgt;
  const g = canvas.getContext('2d');
  if (!g || r.isLost) return;
  const pixels = r.withPiece(ops, palette, sheet, lay, () => r.tracePrint([0, 0, sheet.w, sheet.h], w, hgt, { samples: 2, grain: 1 }));
  g.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer as ArrayBuffer), w, hgt), 0, 0);
}

export function openBook(host: PanelHost): void {
  const body = h('div', {},
    h('p', {}, 'Eleven papers, written down as the movements that make them: ten traditional and one of this page’s own. Watch the bench make one and take over where it stops, or have it put on the bath at once.'));
  const queue: (() => void)[] = [];
  for (const r of RECIPES) {
    const canvas = h('canvas', { role: 'img', 'aria-label': `${r.title}, as printed` });
    body.append(h('div', { class: 'recipe' },
      canvas,
      h('h4', {}, r.title, r.aka ? h('small', {}, r.aka) : null),
      h('p', {}, r.blurb),
      h('div', { class: 'acts' },
        h('button', { class: 'pill dark', onclick: () => host.watch(r) }, 'Watch it made'),
        h('button', { class: 'pill', onclick: () => host.make(r) }, 'On the bath now'))));
    queue.push(() => {
      // A fixed seed, so the book shows the same sample every time it is opened.
      const sheet: Sheet = { w: 1.414, h: 1 };
      const ops: Op[] = [];
      for (const s of r.steps(sheet, 20261128)) ops.push(...expandGesture(s.gesture, sheet));
      thumbnail(host, canvas, ops, sheet, paletteById(r.palette), 264, r.lay ?? null);
    });
  }
  host.open('The pattern book', body);
  // One picture per frame keeps the drawer sliding smoothly while they are traced.
  let alive = true;
  host.onClose = () => { alive = false; };
  const next = (): void => {
    const job = queue.shift();
    if (!job || !alive) return;
    job();
    requestAnimationFrame(next);
  };
  setTimeout(() => requestAnimationFrame(next), 340);
}

export function openColours(host: PanelHost): void {
  const body = h('div', {});
  const build = (): void => {
    const p = host.bench.piece.palette;
    const swatches = h('div', { class: 'swatches' });
    const change = (paper = false): void => {
      const inputs = [...swatches.querySelectorAll<HTMLInputElement>('input[data-ink]')];
      host.recolour({
        paper: hex(paperIn.value),
        inks: p.inks.map((k, i) => ({ name: k.name, rgb: hex(inputs[i]?.value ?? toHex(k.rgb)) })),
      });
      // The colours are now the visitor's own, not any of the sets below.
      for (const b of sets.children) b.setAttribute('aria-pressed', 'false');
      if (paper && host.bench.mode === 'bath') host.hint('The paper shows its colour once the sheet is laid.');
    };
    p.inks.forEach((k, i) => {
      swatches.append(h('label', {}, h('input', { type: 'color', value: toHex(k.rgb), 'data-ink': i, oninput: () => change(), 'aria-label': k.name }), k.name));
    });
    const paperIn = h('input', { type: 'color', value: toHex(p.paper), oninput: () => change(true), 'aria-label': 'Paper' });
    swatches.append(h('label', {}, paperIn, 'Paper'));
    const sets = h('div', { class: 'choice', role: 'group', 'aria-label': 'Sets of colours' });
    for (const set of PALETTES) {
      const strip = h('span', { style: 'display:flex;gap:4px;margin-top:6px' },
        ...set.inks.map((k) => h('i', { style: `display:block;width:22px;height:14px;border-radius:2px;background:${toHex(k.rgb)}` })));
      sets.append(h('button', { 'aria-pressed': String(host.palette().id === set.id), onclick: () => { host.choosePalette(set.id); build(); } },
        h('b', {}, set.title), h('span', {}, set.note), strip));
    }
    body.replaceChildren(
      h('p', {}, 'The paper remembers which ink lies where, not what colour it was, so the colours can be changed at any time, even after the print is pulled.'),
      h('h3', {}, 'These inks'), swatches,
      h('h3', {}, 'Sets'), sets);
  };
  build();
  host.open('Colours', body);
}

export function openAbout(host: PanelHost): void {
  const body = h('div', { html: `
<p>Marbled paper is made on water. Colours are floated on a bath of thickened water, moved about with a stylus, rakes and combs, and taken up by a sheet of paper laid on top for a moment. In Europe it has covered and lined books since the seventeenth century; the lining paper inside a book's cover is its <i>endpaper</i>.</p>
<h3>What to do</h3>
<p>Pick a colour and touch the bath to let a drop fall; hold for a bigger one. <b>Sprinkle</b> shakes droplets from a brush, <b>Throw</b> covers the whole bath. Then draw through the colour with the <b>stylus</b> or a <b>rake</b>, pull a <b>comb</b> straight across with a swipe, or turn a <b>curl</b>. The clear jar is gall water: it lands like colour and leaves a hole.</p>
<p>When the bath pleases you, <b>lay the paper</b>. The sheet comes off as the mirror image of the bath, as a real print does. From there you can save it as a picture, as large as 7680 pixels across, or as files for a pen plotter, a cutter or a 3D printer.</p>
<p>Or do nothing: <b>Watch</b> lets the bench work through the pattern book by itself. Touch the bath at any moment and it is yours as it stands. <b>H</b> puts the interface away and brings it back.</p>
<h3>How it works</h3>
<p>Nothing here is painted. Every drop, comb pass and stroke is a rule for how the surface moves, one that keeps areas, since colour on water is pushed aside but never squeezed away. To find the colour at any point of the paper, the page runs all of those rules backwards from that point until it lands inside a drop. That is why the picture can be drawn again at any size and never goes soft.</p>
<p>The rules for a drop and for a comb follow Lu, Jaffer, Jin, Zhao and Mao, <i>Mathematical Marbling</i> (2012), and Aubrey Jaffer's later notes. The stylus and the rake are this page's own.</p>
<h3>Sound</h3>
<p>Both are off until you turn them on. <b>Sounds</b> are the bath itself: drops, the comb through the water, the paper. <b>Music</b> is made as you go, from what you do. All of it is synthesized in the page.</p>
<p class="fine">Nothing you make leaves your device. Kept papers are stored in this browser only.</p>
<p>The tools work by pointer or touch. From the keyboard the pattern book, Throw, laying the paper and saving all work, and 1 to 6 pick a tool, but the bath itself cannot be drawn on.</p>
<p class="fine">Part of the <a href="../" target="_blank" rel="noopener">End of week challenge</a>. Source and notes: <a href="https://github.com/highsierralabs/End_of_week_challenge/tree/main/Endpaper" target="_blank" rel="noopener">Endpaper on GitHub</a>. Both open in a new tab.</p>` });
  host.open('About', body);
}

const SIZES = [
  { id: 'screen', title: 'Wallpaper for this screen', note: 'Cut to the shape of your screen, at its own resolution.' },
  { id: 'large', title: 'Large', note: '3840 pixels on the long side: a desktop background, or a print up to about 30 cm. A file of 10 to 20 MB.' },
  { id: 'a4', title: 'A4 at 300 dots per inch', note: 'Ready to print on an A4 sheet.' },
  { id: 'a3', title: 'A3 at 300 dots per inch', note: 'Ready to print on an A3 sheet. Takes a while on a phone.' },
  { id: 'huge', title: 'Very large', note: '7680 pixels on the long side, a file of 40 MB or more. Best on a computer with a graphics card.' },
] as const;

function optionsFor(id: string, grain: number, sheet: Sheet): PictureOptions {
  // The sheet is very nearly, not exactly, the shape of an A-size page: cut it to the page.
  const page = sheet.w >= sheet.h ? 297 / 210 : 210 / 297;
  const dpr = window.devicePixelRatio || 1;
  const sw = Math.round(screen.width * dpr);
  const sh = Math.round(screen.height * dpr);
  switch (id) {
    case 'screen': return { longSide: Math.max(sw, sh), grain, aspect: sw / sh };
    case 'a4': return { longSide: 3508, grain, dpi: 300, aspect: page };
    case 'a3': return { longSide: 4961, grain, dpi: 300, aspect: page };
    case 'huge': return { longSide: 7680, grain };
    default: return { longSide: 3840, grain };
  }
}

export function openSave(host: PanelHost): void {
  const bench = host.bench;
  const sheet = bench.piece.sheet;
  let chosen = 'large';
  let grain = 1;
  let job: PictureJob | null = null;
  const dims = h('span', { class: 'report' });
  const bar = h('i');
  const progress = h('div', { class: 'progress', hidden: true }, bar);
  const status = h('p', { class: 'report', 'aria-live': 'polite' });
  const go = h('button', { class: 'pill dark', onclick: () => void save() }, 'Save the PNG');
  const stop = h('button', { class: 'pill', hidden: true, onclick: () => job?.cancel() }, 'Cancel');
  const choice = h('div', { class: 'choice', role: 'group', 'aria-label': 'Size' });
  const refresh = (): void => {
    for (const b of choice.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.id === chosen));
    const size = pictureSize(sheet, optionsFor(chosen, grain, sheet));
    dims.textContent = `${size.width} × ${size.height} pixels`;
  };
  for (const s of SIZES) {
    choice.append(h('button', { 'data-id': s.id, onclick: () => { if (!job) { chosen = s.id; refresh(); } } }, h('b', {}, s.title), h('span', {}, s.note)));
  }
  const grainBox = h('input', { type: 'checkbox', id: 'grain', checked: true, onchange: () => { grain = grainBox.checked ? 1 : 0; } });
  /** While a picture is being traced its size and grain are settled. */
  const lock = (on: boolean): void => {
    for (const b of choice.children) (b as HTMLButtonElement).disabled = on;
    grainBox.disabled = on;
  };
  async function save(): Promise<void> {
    if (job) return;
    if (!bench.gestureCount) { status.textContent = 'The sheet is bare: there is no picture to save yet.'; return; }
    const o = optionsFor(chosen, grain, sheet);
    const t0 = performance.now();
    lock(true);
    go.hidden = true;
    stop.hidden = false;
    progress.hidden = false;
    status.textContent = 'Tracing every pixel back through everything you did…';
    status.classList.remove('error');
    job = tracePicture(bench, o, (f) => { bar.style.width = `${(f * 100).toFixed(1)}%`; });
    try {
      const blob = await job.done;
      if (blob) {
        download(blob, `endpaper-${job.width}x${job.height}${o.grain ? '' : '-flat'}.png`);
        host.audio().ui('save');
        status.textContent = `Saved ${job.width} × ${job.height} pixels, ${(blob.size / 1048576).toFixed(1)} MB, in ${((performance.now() - t0) / 1000).toFixed(1)} s.`;
      } else {
        status.textContent = 'Cancelled.';
      }
    } catch (e) {
      status.textContent = e instanceof Error ? e.message : String(e);
      status.classList.add('error');
    }
    job = null;
    lock(false);
    go.hidden = false;
    stop.hidden = true;
    progress.hidden = true;
    bar.style.width = '0';
    bench.invalidate();
  }
  const body = h('div', {},
    h('p', {}, 'The picture is not an enlargement of what is on screen. It is drawn again at the size you choose, every point traced back through everything you did, so it stays sharp at any size.'),
    // What to press comes first, so that on a phone it is not below the fold.
    h('div', { class: 'field' }, go, stop, dims),
    progress, status,
    choice,
    h('div', { class: 'field' }, grainBox, h('label', { for: 'grain', style: 'min-width:0' }, 'With the grain of the paper')));
  host.open('Save the picture', body);
  host.onClose = () => job?.cancel();
  refresh();
}

export function openKept(host: PanelHost, keepCurrent = false): void {
  const bench = host.bench;
  const grid = h('div', { class: 'kept' });
  const note = h('p', { class: 'fine', 'aria-live': 'polite' });
  const fileIn = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: () => void openFile() });
  const show = async (): Promise<void> => {
    const all = await listKept();
    grid.replaceChildren();
    if (!all.length) grid.append(h('p', { class: 'fine' }, 'Nothing kept yet. Lay the paper on a bath you like, then choose Keep it.'));
    for (const k of all) {
      const img = h('img', { src: k.thumb, alt: `${k.name}: put it back on the bath`, title: 'Put it back on the bath', tabindex: 0, role: 'button' });
      const load = (): void => {
        try {
          bench.load(parsePiece(k.piece));
          host.loaded();
          host.close();
        } catch (e) {
          note.textContent = e instanceof Error ? e.message : String(e);
        }
      };
      img.addEventListener('click', load);
      img.addEventListener('keydown', (e) => { if (e.key === 'Enter') load(); });
      // Removing cannot be undone, so it takes two presses.
      const remove = h('button', { onclick: () => {
        if (remove.dataset.sure) { if (k.id !== undefined) void forget(k.id).then(show); return; }
        remove.dataset.sure = '1';
        remove.textContent = 'Remove for good?';
        window.setTimeout(() => { delete remove.dataset.sure; remove.textContent = 'Remove'; }, 4000);
      } }, 'Remove');
      grid.append(h('figure', {}, img, h('figcaption', {}, k.name, remove)));
    }
  };
  const keepNow = async (): Promise<void> => {
    if (!bench.gestureCount) { note.textContent = 'The bath is bare: there is nothing to keep yet.'; await show(); return; }
    const text = serializePiece(bench.piece);
    if ((await listKept()).some((k) => k.piece === text)) { note.textContent = 'This paper is already kept.'; await show(); return; }
    const canvas = h('canvas');
    thumbnail(host, canvas, bench.ops, bench.piece.sheet, bench.piece.palette, 320, bench.piece.lay ?? null);
    const when = Date.now();
    const d = new Date(when);
    const name = `${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
    const lasting = await keep({ name, when, piece: text, thumb: canvas.toDataURL('image/jpeg', 0.86) });
    host.audio().ui('save');
    note.textContent = lasting ? 'Kept in this browser.' : 'Kept until this page is closed: this browser would not store it.';
    await show();
  };
  const saveFile = (): void => {
    if (!bench.gestureCount) { note.textContent = 'The bath is bare: there is nothing to save yet.'; return; }
    download(new Blob([serializePiece(bench.piece)], { type: 'application/json' }), 'paper.endpaper.json');
  };
  async function openFile(): Promise<void> {
    const f = fileIn.files?.[0];
    fileIn.value = '';
    if (!f) return;
    try {
      if (f.size > 8e6) throw new Error('That file is too large to be an Endpaper piece.');
      bench.load(parsePiece(await f.text()));
      host.loaded();
      host.close();
    } catch (e) {
      note.textContent = e instanceof Error ? `Could not open it. ${e.message}` : 'Could not open it.';
    }
  }
  const body = h('div', {},
    h('p', {}, 'A kept paper is the list of everything that was done to make it, so it can go back on the bath to be changed, printed again or saved at any size.'),
    h('div', { class: 'field' },
      h('button', { class: 'pill dark', onclick: () => void keepNow() }, 'Keep this one'),
      h('button', { class: 'pill', onclick: saveFile }, 'Save as a file'),
      h('button', { class: 'pill', onclick: () => fileIn.click() }, 'Open a file'), fileIn),
    note, grid);
  host.open('Kept papers', body);
  void (keepCurrent ? keepNow() : show());
}
