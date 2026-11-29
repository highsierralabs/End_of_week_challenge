// The drawer's contents: the pattern book, the kept papers, saving, and the page about the page.

import { expandGesture, type Sheet } from '../core/gestures';
import { paletteById, type NamedPalette } from '../core/inks';
import { type Op } from '../core/ops';
import { RECIPES, type Recipe } from '../core/recipes';
import { type Palette } from '../core/types';
import { type AudioEngine } from '../audio/api';
import { type Bench } from './bench';
import { h } from './dom';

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
  recolour(p: Palette): void;
  audio(): AudioEngine;
}

/** A small picture of the print a list of operations gives, drawn into a 2D canvas. */
export function thumbnail(host: PanelHost, canvas: HTMLCanvasElement, ops: readonly Op[], sheet: Sheet, palette: Palette, width: number): void {
  const r = host.bench.renderer;
  const w = Math.round(width);
  const hgt = Math.round(width * sheet.h / sheet.w);
  canvas.width = w;
  canvas.height = hgt;
  const g = canvas.getContext('2d');
  if (!g || r.isLost) return;
  const pixels = r.withPiece(ops, palette, sheet, () => r.tracePrint([0, 0, sheet.w, sheet.h], w, hgt, { samples: 2, grain: 1, mirror: true }));
  g.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer as ArrayBuffer), w, hgt), 0, 0);
}

export function openBook(host: PanelHost): void {
  const body = h('div', {},
    h('p', {}, 'Ten papers, written down as the movements that make them. Watch the bench make one and take over where it stops, or have it laid on the bath at once.'));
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
      thumbnail(host, canvas, ops, sheet, paletteById(r.palette), 264);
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

export function openAbout(host: PanelHost): void {
  const body = h('div', { html: `
<p>Marbled paper is made on water. Colours are floated on a bath of thickened water, moved about with a stylus, rakes and combs, and taken up by a sheet of paper laid on top for a moment. Bookbinders have lined covers with it for four hundred years; the lining paper at the front of a book is its <i>endpaper</i>.</p>
<h3>What to do</h3>
<p>Pick a colour and touch the bath to let a drop fall; hold for a bigger one. <b>Sprinkle</b> shakes droplets from a brush, <b>Throw</b> covers the whole bath. Then draw through the colour with the <b>stylus</b> or a <b>rake</b>, pull a <b>comb</b> straight across with a swipe, or turn a <b>curl</b>. The clear jar is gall water: it lands like colour and leaves a hole.</p>
<p>When the bath pleases you, <b>lay the paper</b>. The sheet comes off as the mirror image of the bath, as a real print does. From there you can save it as a picture at any size, or as files for a pen plotter, a cutter or a 3D printer.</p>
<p>Or do nothing: <b>Watch</b> lets the bench work through the pattern book by itself. Touch the bath at any moment and it is yours as it stands.</p>
<h3>How it works</h3>
<p>Nothing here is painted. Every drop, comb pass and stroke is a rule for how the surface moves, one that keeps areas, since colour on water is pushed aside but never squeezed away. To find the colour at any point of the paper, the page runs all of those rules backwards from that point until it lands inside a drop. That is why the picture can be drawn again at any size and never goes soft.</p>
<p>The rules for a drop and for a comb are those of Lu, Jaffer, Jin, Zhao and Mao, <i>Mathematical Marbling</i> (2012).</p>
<h3>Sound</h3>
<p>Both are off until you turn them on. <b>Sounds</b> are the bath itself: drops, the comb through the water, the paper. <b>Music</b> is made as you go, from what you do. All of it is synthesized in the page.</p>
<p class="fine">Nothing you make leaves your device. Kept papers are stored in this browser only.</p>
<p class="fine">Part of the <a href="../">End of week challenge</a>. Source and notes: <a href="https://github.com/highsierralabs/End_of_week_challenge/tree/main/Endpaper">Endpaper on GitHub</a>.</p>` });
  host.open('About', body);
}

export function openSave(host: PanelHost): void {
  host.open('Save the picture', h('p', {}, 'Coming shortly.'));
}

export function openMake(host: PanelHost): void {
  host.open('Make it real', h('p', {}, 'Coming shortly.'));
}

export function openKept(host: PanelHost, _keepCurrent = false): void {
  host.open('Kept papers', h('p', {}, 'Coming shortly.'));
}
