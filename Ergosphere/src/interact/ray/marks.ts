// The "Trace a ray" tool's marks over the canvas (plan T20 Rev 5): a numbered cross at each
// traced pixel, a numbered label where each path ends, the word "diagram" beside the ray being
// looked at, and the keyboard cursor. The paths themselves are drawn in the scene by the ray-path
// layer (src/render/overlays/rays.ts); this is only what is flat on the glass.
//
// The one thing to know before changing anything: like the other tools' overlay (overlay.ts) it
// takes no pointer event and is hidden from assistive technology, because the palette and the
// app's caption say everything it shows. A cross marks a pixel only while the camera is where
// the ray was traced from; after the camera moves (and the rays are not following it) the
// pixel no longer means that ray, and only the label at the path's end stays.
import '../interact.css';
import './ray.css';
import { type AppServices } from '../../contracts/ui';
import { BODY_STRIDE, OFF_POS } from '../../contracts/sim';
import { toolCanvas } from '../overlay';
import { RAY_TOKENS, type RaySession } from './session';

const SVG_NS = 'http://www.w3.org/2000/svg';
const fixed = (x: number): string => (Math.round(x * 100) / 100).toString();

export interface RayMarks {
  dispose(): void;
}

function node<K extends keyof SVGElementTagNameMap>(name: K, cls: string, parent: Element): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, name);
  el.setAttribute('class', cls);
  parent.appendChild(el);
  return el;
}

function cross(parent: Element, x: number, y: number, r: number, token: string, cls: string): void {
  const g = node('g', cls, parent);
  g.setAttribute('transform', `translate(${fixed(x)} ${fixed(y)})`);
  g.style.setProperty('--ray-colour', `var(${token})`);
  node('circle', 'rx-ring', g).setAttribute('r', String(r));
  node('path', 'rx-cross', g).setAttribute('d', `M${-r - 5} 0H${-r + 3}M${r - 3} 0H${r + 5}M0 ${-r - 5}V${-r + 3}M0 ${r - 3}V${r + 5}`);
}

function label(parent: Element, x: number, y: number, text: string, token: string): void {
  const t = node('text', 'rx-label', parent);
  t.setAttribute('x', fixed(x));
  t.setAttribute('y', fixed(y));
  t.style.setProperty('--ray-colour', `var(${token})`);
  t.textContent = text;
}

/** Put the marks up; `frame` runs once per animation frame before drawing (the session's refresh). */
export function createRayMarks(app: AppServices, session: RaySession): RayMarks {
  const root = document.createElement('div');
  root.className = 'ix-overlay';
  root.setAttribute('aria-hidden', 'true');
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'ix-svg');
  root.appendChild(svg);
  document.body.appendChild(root);
  let raf = 0;
  let gone = false;

  const tick = (now: number): void => {
    if (gone) return;
    raf = requestAnimationFrame(tick);
    const canvas = toolCanvas();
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
      session.refresh(now);
      svg.replaceChildren();
      const key = session.cameraKey();
      const snap = app.snapshot.peek();
      const cur = session.current.peek();
      for (const r of session.rays.peek()) {
        const token = RAY_TOKENS[(r.label - 1) % RAY_TOKENS.length]!;
        const here = r.cameraKey === key;
        const isCurrent = r.key === cur;
        if (here) cross(svg, r.trace.px, r.trace.py, isCurrent ? 7 : 5, token, isCurrent ? 'rx-mark rx-mark--current' : 'rx-mark');
        // Where the path ends (for the sky, where the tracer handed over to its closed form).
        const t = r.trace;
        const end = Math.max(0, t.tailFrom - 1);
        let ax = t.anchor[0];
        let ay = t.anchor[1];
        let az = t.anchor[2];
        if (snap && t.anchorId !== null) {
          const i = snap.meta.findIndex((m) => m.id === t.anchorId);
          if (i >= 0 && i < snap.n) {
            ax = snap.state[i * BODY_STRIDE + OFF_POS] ?? ax;
            ay = snap.state[i * BODY_STRIDE + OFF_POS + 1] ?? ay;
            az = snap.state[i * BODY_STRIDE + OFF_POS + 2] ?? az;
          }
        }
        const at = app.camera.project([ax + t.path[end * 3]!, ay + t.path[end * 3 + 1]!, az + t.path[end * 3 + 2]!]);
        const text = isCurrent ? `${r.label} · diagram` : String(r.label);
        if (at && Number.isFinite(at.x) && Number.isFinite(at.y) && Math.abs(at.x) < 2e4 && Math.abs(at.y) < 2e4) label(svg, at.x + 8, at.y - 8, text, token);
        else if (here) label(svg, t.px + 10, t.py - 10, text, token);
      }
      const c = session.cursor.peek();
      if (c) {
        const g = node('g', 'rx-cursor', svg);
        g.setAttribute('transform', `translate(${fixed(c.x)} ${fixed(c.y)})`);
        node('circle', 'rx-cursor-ring', g).setAttribute('r', '11');
        node('path', 'rx-cursor-cross', g).setAttribute('d', 'M-18 0H-4M4 0H18M0 -18V-4M0 4V18');
      }
    } catch (e) {
      // A drawing fault must not stop the frames that follow it, or take the tool down.
      console.error('ray marks:', e);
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
