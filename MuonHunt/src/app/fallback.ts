// The page shown when the 3D view cannot start (no WebGL 2): plain, full page, saying what to do.
// Built with DOM calls and static text, so nothing here can itself need WebGL or the UI.

const STYLE = `
.nogl { position: fixed; inset: 0; overflow: auto; padding: 8vh 24px 32px; box-sizing: border-box;
  background: linear-gradient(180deg, #171a36 0%, #4a2b52 62%, #e0814a 130%); color: #f3e6cc;
  font: 16px/1.55 system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; }
.nogl main { max-width: 38rem; margin: 0 auto; }
.nogl .eyebrow { margin: 0 0 6px; font-size: 12px; font-weight: 600; letter-spacing: 0.14em; text-transform: uppercase; color: #d9a45b; }
.nogl h1 { margin: 0 0 18px; font: 600 clamp(36px, 8vw, 56px)/1.05 'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif; }
.nogl h2 { margin: 26px 0 8px; font-size: 13px; letter-spacing: 0.14em; text-transform: uppercase; color: #d9a45b; }
.nogl p { margin: 0 0 12px; }
.nogl ul { margin: 0 0 12px; padding-left: 1.2em; }
.nogl li { margin-bottom: 6px; }
.nogl a { color: #f3c983; text-underline-offset: 3px; }
.nogl .links { display: flex; flex-wrap: wrap; gap: 8px 24px; }
.nogl .detail { margin-top: 28px; font-size: 13px; color: rgba(243, 230, 204, 0.62); }
.nogl .detail summary { cursor: pointer; }
.nogl .detail p { margin: 8px 0 0; word-break: break-word; }
`;

export interface FallbackOptions {
  /** one short line of what went wrong, shown small at the bottom (ASCII) */
  detail?: string;
  /** the plain sentence to open with (the scene's own, from SceneInitError); default: no WebGL 2 */
  message?: string;
}

function el<K extends keyof HTMLElementTagNameMap>(
  doc: Document, tag: K, text?: string, className?: string,
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

/** Replace the page with the message. Returns the root so a test can look at it. */
export function showNoWebGL(doc: Document = document, options: FallbackOptions = {}): HTMLElement {
  doc.getElementById('boot')?.remove();
  doc.getElementById('stage')?.setAttribute('hidden', '');
  doc.getElementById('ui')?.replaceChildren();

  if (!doc.getElementById('nogl-style')) {
    const style = el(doc, 'style', STYLE);
    style.id = 'nogl-style';
    doc.head.appendChild(style);
  }

  const root = el(doc, 'div', undefined, 'nogl');
  root.id = 'nogl';
  const main = el(doc, 'main');
  main.append(
    el(doc, 'p', 'A game of looking through stone', 'eyebrow'),
    el(doc, 'h1', 'Muon Hunt'),
    el(doc, 'p', options.message || 'This game draws its desert and its stone with WebGL 2, and this browser did not offer it.'),
    el(doc, 'h2', 'What to do'),
  );
  const steps = el(doc, 'ul');
  for (const text of [
    'Open the page in a current Chrome, Edge, Firefox or Safari.',
    "In the browser's settings, turn on hardware acceleration (also called graphics acceleration), then reload.",
    'If it still says this, update your graphics driver, or try another device.',
  ]) steps.appendChild(el(doc, 'li', text));
  main.appendChild(steps);

  main.appendChild(el(doc, 'p', 'These pages need no 3D and still work:'));
  const links = el(doc, 'p', undefined, 'links');
  for (const [href, label] of [['./sky.html', 'Sky: muons and weather'], ['./validation.html', 'Validation: checking the physics']] as const) {
    const a = el(doc, 'a', label);
    a.href = href;
    links.appendChild(a);
  }
  main.appendChild(links);
  if (options.detail) {
    // collapsed: for a bug report, not for the visitor to read
    const more = el(doc, 'details', undefined, 'detail');
    more.append(el(doc, 'summary', 'Details for a bug report'), el(doc, 'p', options.detail));
    main.appendChild(more);
  }

  root.appendChild(main);
  doc.body.appendChild(root);
  return root;
}
