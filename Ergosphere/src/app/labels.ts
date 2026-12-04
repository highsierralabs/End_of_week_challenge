// The names beside the bodies (plan T14): a handful of text boxes laid over the picture and
// moved every frame to where plan T16's anchors say each body is drawn.
//
// The one thing to know before changing anything: this runs in the frame loop, so it touches
// the page as little as it can. Boxes are made once and reused, text is written only when it
// changes, and a box is moved with a transform, which the browser composes without laying the
// page out again. The names are set with `textContent`: a body's name comes from a shared link
// and must never be read as markup.
import { type PlacedLabel } from './pick';

export interface LabelLayer {
  /** Show exactly these names. The list may be reused by the caller afterwards. */
  show(labels: readonly PlacedLabel[]): void;
  /** Hide every name. */
  clear(): void;
  /** Move the boxes into another element, or out of the page with null. */
  attach(host: HTMLElement | null): void;
}

interface Box {
  readonly el: HTMLSpanElement;
  text: string;
  x: number;
  y: number;
  selected: boolean;
  shown: boolean;
}

export function createLabelLayer(): LabelLayer {
  const boxes: Box[] = [];
  let host: HTMLElement | null = null;
  let live = 0;

  const boxAt = (i: number): Box => {
    let box = boxes[i];
    if (!box) {
      const el = document.createElement('span');
      el.className = 'eg-label';
      el.hidden = true;
      box = { el, text: '', x: NaN, y: NaN, selected: false, shown: false };
      boxes[i] = box;
      host?.append(el);
    }
    return box;
  };

  return {
    show(labels) {
      if (!host) return;
      const n = labels.length;
      for (let i = 0; i < n; i++) {
        const label = labels[i]!;
        const box = boxAt(i);
        if (box.text !== label.name) {
          box.text = label.name;
          box.el.textContent = label.name;
        }
        const x = Math.round(label.left);
        const y = Math.round(label.top);
        if (box.x !== x || box.y !== y) {
          box.x = x;
          box.y = y;
          box.el.style.transform = `translate(${x}px, ${y}px)`;
        }
        if (box.selected !== label.selected) {
          box.selected = label.selected;
          box.el.classList.toggle('eg-label--selected', label.selected);
        }
        if (!box.shown) {
          box.shown = true;
          box.el.hidden = false;
        }
      }
      for (let i = n; i < live; i++) {
        const box = boxes[i]!;
        if (box.shown) {
          box.shown = false;
          box.el.hidden = true;
        }
      }
      live = n;
    },
    clear() {
      for (let i = 0; i < live; i++) {
        const box = boxes[i]!;
        box.shown = false;
        box.el.hidden = true;
      }
      live = 0;
    },
    attach(next) {
      host = next;
      for (const box of boxes) {
        if (next) next.append(box.el);
        else box.el.remove();
      }
    },
  };
}
