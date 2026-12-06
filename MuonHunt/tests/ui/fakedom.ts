// Just enough of a DOM for Preact to render the interface in Node, so a test can say "every
// screen renders and its buttons work" without a browser. Not a browser: no layout, no canvas, no
// real events. The Playwright smoke test (plan T09) covers those.

export class FakeNode {
  nodeType = 1;
  parentNode: FakeNode | null = null;
  childNodes: FakeNode[] = [];

  get firstChild(): FakeNode | null {
    return this.childNodes[0] ?? null;
  }

  get nextSibling(): FakeNode | null {
    const siblings = this.parentNode?.childNodes;
    if (!siblings) return null;
    return siblings[siblings.indexOf(this) + 1] ?? null;
  }

  insertBefore<T extends FakeNode>(node: T, reference: FakeNode | null): T {
    node.remove();
    const at = reference ? this.childNodes.indexOf(reference) : -1;
    if (at < 0) this.childNodes.push(node);
    else this.childNodes.splice(at, 0, node);
    node.parentNode = this;
    return node;
  }

  appendChild<T extends FakeNode>(node: T): T {
    return this.insertBefore(node, null);
  }

  removeChild<T extends FakeNode>(node: T): T {
    const at = this.childNodes.indexOf(node);
    if (at >= 0) this.childNodes.splice(at, 1);
    node.parentNode = null;
    return node;
  }

  remove(): void {
    this.parentNode?.removeChild(this);
  }

  get textContent(): string {
    return this.childNodes.map((c) => c.textContent).join('');
  }

  set textContent(value: string) {
    this.childNodes = [];
    if (value) this.appendChild(new FakeText(value));
  }
}

export class FakeText extends FakeNode {
  override nodeType = 3;
  data: string;

  constructor(data: string) {
    super();
    this.data = data;
  }

  override get textContent(): string {
    return this.data;
  }

  override set textContent(value: string) {
    this.data = value;
  }
}

type Handler = (event: Record<string, unknown>) => unknown;

export class FakeElement extends FakeNode {
  localName: string;
  namespaceURI: string;
  attributes: Record<string, string> = {};
  style: Record<string, unknown> & { cssText?: string; setProperty?: () => void } = { setProperty() {} };
  private handlers = new Map<string, Handler[]>();
  // properties a real element has, so Preact lowercases event names the way a browser does
  onclick = null;
  oninput = null;
  onchange = null;
  onkeydown = null;
  onpointerdown = null;
  onpointermove = null;
  onpointerleave = null;
  onfocus = null;
  clientWidth = 0;

  constructor(localName: string, namespaceURI = 'http://www.w3.org/1999/xhtml') {
    super();
    this.localName = localName;
    this.namespaceURI = namespaceURI;
  }

  setAttribute(name: string, value: unknown): void {
    this.attributes[name] = String(value);
  }

  removeAttribute(name: string): void {
    delete this.attributes[name];
  }

  addEventListener(type: string, handler: Handler): void {
    this.handlers.set(type, [...(this.handlers.get(type) ?? []), handler]);
  }

  removeEventListener(type: string, handler: Handler): void {
    this.handlers.set(type, (this.handlers.get(type) ?? []).filter((h) => h !== handler));
  }

  /** run the handlers for an event on this element, bubbling to its parents */
  fire(type: string, init: Record<string, unknown> = {}): void {
    let stopped = false;
    const event: Record<string, unknown> = {
      type, target: this, preventDefault() {}, stopPropagation() { stopped = true; }, ...init,
    };
    const path: FakeNode[] = [];
    for (let node: FakeNode | null = this as FakeNode; node; node = node.parentNode) path.push(node);
    for (const node of path) {
      if (stopped) break;
      if (!(node instanceof FakeElement)) continue;
      event.currentTarget = node;
      for (const handler of node.handlers.get(type) ?? []) handler.call(node, event);
    }
  }

  getContext(): null {
    return null;
  }

  getBoundingClientRect(): { left: number; top: number; right: number; bottom: number; width: number; height: number } {
    return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  }

  focus(): void {}
  scrollTo(): void {}
  closest(): null {
    return null;
  }

  querySelector(): null {
    return null;
  }

  get className(): string {
    return this.attributes.class ?? '';
  }
}

export interface FakeDocument {
  createElement: (tag: string) => FakeElement;
  createElementNS: (ns: string, tag: string) => FakeElement;
  createTextNode: (text: string) => FakeText;
  activeElement: null;
}

export function install(): { document: FakeDocument; restore: () => void } {
  const g = globalThis as Record<string, unknown>;
  const before: Record<string, unknown> = {};
  const set = (name: string, value: unknown): void => {
    before[name] = g[name];
    g[name] = value;
  };
  const document: FakeDocument = {
    createElement: (tag: string) => new FakeElement(tag),
    createElementNS: (ns: string, tag: string) => new FakeElement(tag, ns),
    createTextNode: (text: string) => new FakeText(text),
    activeElement: null,
  };
  set('document', document);
  set('window', Object.assign(Object.create(null), {
    addEventListener() {}, removeEventListener() {}, innerWidth: 1366, innerHeight: 768,
  }));
  set('requestAnimationFrame', (fn: () => void) => setTimeout(fn, 0));
  set('cancelAnimationFrame', (id: number) => clearTimeout(id));
  return {
    document,
    restore: () => {
      for (const [name, value] of Object.entries(before)) {
        if (value === undefined) delete g[name];
        else g[name] = value;
      }
    },
  };
}

export function* walk(node: FakeNode): Generator<FakeNode> {
  yield node;
  for (const child of node.childNodes) yield* walk(child);
}

export function elements(root: FakeNode): FakeElement[] {
  return [...walk(root)].filter((n): n is FakeElement => n instanceof FakeElement);
}

export const hasClass = (el: FakeElement, name: string): boolean => el.className.split(/\s+/).includes(name);

/** the first element for which `test` is true */
export function find(root: FakeNode, test: (el: FakeElement) => boolean): FakeElement | null {
  return elements(root).find(test) ?? null;
}

/** a button (or link) by its visible words, or its aria-label */
export function button(root: FakeNode, label: string | RegExp): FakeElement | null {
  const matches = (s: string): boolean => (typeof label === 'string' ? s.includes(label) : label.test(s));
  return find(root, (el) =>
    ['button', 'a'].includes(el.localName)
    && (matches(el.textContent.trim()) || matches(el.attributes['aria-label'] ?? '')));
}

/** a button whose words are exactly `label` */
export function buttonExact(root: FakeNode, label: string): FakeElement | null {
  return find(root, (el) => el.localName === 'button' && el.textContent.trim() === label);
}

export const later = (ms = 30): Promise<void> => new Promise((r) => setTimeout(r, ms));
