// The pointer tools' drawing surface (plan T20): one SVG and one read-out box laid exactly over
// the canvas, redrawn every animation frame from an `OverlayModel` (overlay-model.ts).
//
// The one thing to know before changing anything: the tool contract hands a tool no element and
// no draw call, so this file finds the canvas itself. The shell may say where it is with
// `setToolOverlayHost`; otherwise the largest canvas in the page is taken. The overlay never
// takes a pointer event (`pointer-events: none`) and adds no listener to the canvas: the camera
// stays the only reader of input (plan T11). It is hidden from assistive technology, because
// everything it says is also in the palette and in the app's caption line.
import './interact.css';
import { type Box, type OverlayModel, readoutPlace } from './overlay-model';

/**
 * What the read-out keeps clear of: the kit's panels and the shell's boxes and title (plan T14's
 * class names). One the selector does not know is simply not avoided.
 */
const CHROME_SELECTOR = '.ek-panel, .eg-box, .eg-title, .eg-caption';

/** The app's panels and bars that are showing, in the overlay's own coordinates. */
function chromeRects(root: HTMLElement): Box[] {
  const origin = root.getBoundingClientRect();
  const out: Box[] = [];
  for (const e of Array.from(document.querySelectorAll(CHROME_SELECTOR))) {
    const b = e.getBoundingClientRect();
    if (b.width > 0 && b.height > 0) out.push({ x: b.left - origin.left, y: b.top - origin.top, w: b.width, h: b.height });
  }
  return out;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

let host: HTMLElement | null = null;

/**
 * Tell the tools which element the canvas is (or one that covers it exactly). Pointer
 * coordinates and the camera's `project` are measured from this element's top left corner.
 * Null goes back to finding the largest canvas in the page.
 */
export function setToolOverlayHost(element: HTMLElement | null): void {
  host = element;
}

/** The element tool coordinates are measured from: the one `setToolOverlayHost` named, else the largest canvas. Null without a page. */
export function toolCanvas(): HTMLElement | null {
  return typeof document === 'undefined' ? null : findCanvas();
}

function findCanvas(): HTMLElement | null {
  if (host && host.isConnected) return host;
  let best: HTMLCanvasElement | null = null;
  let bestArea = 0;
  for (const c of Array.from(document.querySelectorAll('canvas'))) {
    const box = c.getBoundingClientRect();
    const area = box.width * box.height;
    if (area > bestArea) {
      best = c;
      bestArea = area;
    }
  }
  return best;
}

const fixed = (x: number): string => (Math.round(x * 10) / 10).toString();

/** Polylines as one SVG path. */
function pathData(lines: readonly number[][]): string {
  let d = '';
  for (const line of lines) {
    for (let i = 0; i + 1 < line.length; i += 2) d += `${i === 0 ? 'M' : 'L'}${fixed(line[i]!)} ${fixed(line[i + 1]!)}`;
  }
  return d;
}

function el<K extends keyof SVGElementTagNameMap>(name: K, cls: string, parent: Element): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, name);
  node.setAttribute('class', cls);
  parent.appendChild(node);
  return node;
}

/** The shape of a marker about the origin, by kind: told apart without colour. */
const MARKER_SHAPES: Readonly<Record<string, string>> = {
  periapsis: 'M-5 0a5 5 0 1 0 10 0a5 5 0 1 0 -10 0',
  horizon: 'M-5 -5L5 5M-5 5L5 -5',
  tidal: 'M0 -6L6 0L0 6L-6 0Z',
  collision: 'M-5 -5H5V5H-5Z',
};

export interface Overlay {
  dispose(): void;
}

/**
 * Put an overlay up. `frame` is called once per animation frame before `model` (the tool
 * brings its preview up to date there); a null model draws nothing.
 */
export function createOverlay(model: () => OverlayModel | null, frame?: (nowMs: number) => void): Overlay {
  const root = document.createElement('div');
  root.className = 'ix-overlay';
  root.setAttribute('aria-hidden', 'true');
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'ix-svg');
  root.appendChild(svg);
  const grid = el('path', 'ix-grid', svg);
  const gridLabel = el('text', 'ix-grid-label', svg);
  const ring = el('path', 'ix-ring', svg);
  const path = el('path', 'ix-path', svg);
  const highlights = el('g', 'ix-highlights', svg);
  const arrow = el('path', 'ix-arrow', svg);
  const arrowHead = el('path', 'ix-arrow-head', svg);
  const handle = el('circle', 'ix-handle', svg);
  const hover = el('circle', 'ix-hover', svg);
  const body = el('circle', 'ix-body', svg);
  const markers = el('g', 'ix-markers', svg);
  const readout = document.createElement('div');
  readout.className = 'ix-readout';
  root.appendChild(readout);
  document.body.appendChild(root);

  let lastLines = '';
  let raf = 0;
  let gone = false;

  const circleAt = (node: SVGCircleElement, at: { readonly x: number; readonly y: number; readonly r: number } | null): void => {
    if (!at) {
      node.setAttribute('display', 'none');
      return;
    }
    node.removeAttribute('display');
    node.setAttribute('cx', fixed(at.x));
    node.setAttribute('cy', fixed(at.y));
    node.setAttribute('r', fixed(at.r));
  };

  const draw = (m: OverlayModel, width: number, height: number): void => {
    grid.setAttribute('d', pathData(m.grid));
    if (m.gridLabel) {
      gridLabel.removeAttribute('display');
      gridLabel.setAttribute('x', fixed(m.gridLabel.x + 6));
      gridLabel.setAttribute('y', fixed(m.gridLabel.y - 6));
      if (gridLabel.textContent !== m.gridLabel.text) gridLabel.textContent = m.gridLabel.text;
    } else gridLabel.setAttribute('display', 'none');
    ring.setAttribute('d', pathData(m.ring));
    path.setAttribute('d', pathData(m.path));

    if (m.arrow) {
      const { x1, y1, x2, y2 } = m.arrow;
      arrow.setAttribute('d', `M${fixed(x1)} ${fixed(y1)}L${fixed(x2)} ${fixed(y2)}`);
      const n = Math.hypot(x2 - x1, y2 - y1);
      if (n > 12) {
        const ux = (x2 - x1) / n;
        const uy = (y2 - y1) / n;
        arrowHead.setAttribute('d', `M${fixed(x2)} ${fixed(y2)}L${fixed(x2 - 10 * ux + 5 * uy)} ${fixed(y2 - 10 * uy - 5 * ux)}L${fixed(x2 - 10 * ux - 5 * uy)} ${fixed(y2 - 10 * uy + 5 * ux)}Z`);
      } else arrowHead.setAttribute('d', '');
    } else {
      arrow.setAttribute('d', '');
      arrowHead.setAttribute('d', '');
    }
    circleAt(handle, m.handle);
    handle.setAttribute('class', m.handle?.hot ? 'ix-handle ix-handle--hot' : 'ix-handle');
    circleAt(hover, m.hover);
    circleAt(body, m.body);

    // Few and short-lived: rebuilt each frame.
    highlights.replaceChildren();
    for (const h of m.highlights) circleAt(el('circle', h.selected ? 'ix-highlight ix-highlight--selected' : 'ix-highlight', highlights), h);
    markers.replaceChildren();
    for (const k of m.markers) {
      const g = el('g', `ix-marker ix-marker--${k.kind}`, markers);
      g.setAttribute('transform', `translate(${fixed(k.x)} ${fixed(k.y)})`);
      el('path', 'ix-marker-shape', g).setAttribute('d', MARKER_SHAPES[k.kind] ?? '');
      const text = el('text', 'ix-marker-label', g);
      text.setAttribute('x', '9');
      text.setAttribute('y', '4');
      text.textContent = k.label;
    }

    if (m.readout) {
      const lines = m.note ? [...m.readout.lines, m.note] : m.readout.lines;
      const key = lines.join('\n');
      if (key !== lastLines) {
        lastLines = key;
        readout.replaceChildren();
        lines.forEach((line, i) => {
          const row = document.createElement('div');
          row.className = m.note && i === lines.length - 1 ? 'ix-readout-note' : i === 0 ? 'ix-readout-lead' : 'ix-readout-line';
          row.textContent = line;
          readout.appendChild(row);
        });
      }
      readout.style.display = 'block';
      const box = readout.getBoundingClientRect();
      const at = readoutPlace(m.readout, box.width, box.height, width, height, chromeRects(root));
      readout.style.transform = `translate(${fixed(at.x)}px, ${fixed(at.y)}px)`;
    } else if (readout.style.display !== 'none') {
      readout.style.display = 'none';
      lastLines = '';
    }
  };

  const tick = (nowMs: number): void => {
    if (gone) return;
    raf = requestAnimationFrame(tick);
    const canvas = findCanvas();
    if (!canvas) {
      root.style.display = 'none';
      return;
    }
    const box = canvas.getBoundingClientRect();
    root.style.display = 'block';
    root.style.left = `${box.left}px`;
    root.style.top = `${box.top}px`;
    root.style.width = `${box.width}px`;
    root.style.height = `${box.height}px`;
    try {
      frame?.(nowMs);
      const m = model();
      if (m) draw(m, box.width, box.height);
    } catch (e) {
      // A drawing fault must not stop the frames that follow it, or take the tool down.
      console.error('interact overlay:', e);
    }
  };
  raf = requestAnimationFrame(tick);

  return {
    dispose(): void {
      gone = true;
      cancelAnimationFrame(raf);
      root.remove();
    },
  };
}
