// Just enough of a DOM for Preact to render the interface in Node, so a test can say "every
// screen renders and its buttons work" without a browser. Not a browser: no layout, no canvas, no
// real events. The Playwright smoke test (plan T09) covers those.

import { options } from 'preact';

interface Compound { tag: string | null; classes: string[]; id: string | null; attrs: [string, string | null][]; notAttrs: [string, string | null][] }

const attrPattern = /\[([\w-]+)(?:=["']?([^\]"']*)["']?)?\]/g;

function compound(text: string): Compound {
  const notAttrs: [string, string | null][] = [];
  const rest = text.replace(/:not\(([^)]*)\)/g, (_m, inner: string) => {
    for (const m of inner.matchAll(attrPattern)) notAttrs.push([m[1]!.toLowerCase(), m[2] ?? null]);
    return '';
  });
  return {
    tag: /^[a-zA-Z][\w-]*/.exec(rest)?.[0]?.toLowerCase() ?? null,
    classes: [...rest.matchAll(/\.([\w-]+)/g)].map((m) => m[1]!),
    id: /#([\w-]+)/.exec(rest)?.[1] ?? null,
    attrs: [...rest.matchAll(attrPattern)].map((m) => [m[1]!.toLowerCase(), m[2] ?? null] as [string, string | null]),
    notAttrs,
  };
}

function matchesCompound(el: FakeElement, c: Compound): boolean {
  if (c.tag && el.localName !== c.tag) return false;
  if (c.id && el.attributes.id !== c.id) return false;
  const classes = el.className.split(/\s+/);
  if (!c.classes.every((k) => classes.includes(k))) return false;
  const has = (name: string, value: string | null): boolean =>
    name in el.attributes && (value === null || el.attributes[name] === value);
  return c.attrs.every(([n, v]) => has(n, v)) && !c.notAttrs.some(([n, v]) => has(n, v));
}

/** A selector of compounds (tag, .class, #id, [attr], [attr="v"], :not([attr])) joined by spaces and commas. */
function matchesSelector(el: FakeElement, selector: string): boolean {
  return selector.split(',').some((alt) => {
    const parts = alt.trim().split(/\s+/).filter(Boolean).map(compound);
    const last = parts.pop();
    if (!last || !matchesCompound(el, last)) return false;
    let node: FakeNode | null = el.parentNode;
    while (parts.length) {
      const want = parts[parts.length - 1]!;
      while (node && !(node instanceof FakeElement && matchesCompound(node, want))) node = node.parentNode;
      if (!node) return false;
      parts.pop();
      node = node.parentNode;
    }
    return true;
  });
}

export class FakeNode {
  nodeType = 1;
  parentNode: FakeNode | null = null;
  childNodes: FakeNode[] = [];
  /** taken out of the page by its parent (and not put back): nothing under it is connected */
  removed = false;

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
    node.removed = false;
    return node;
  }

  appendChild<T extends FakeNode>(node: T): T {
    return this.insertBefore(node, null);
  }

  removeChild<T extends FakeNode>(node: T): T {
    const at = this.childNodes.indexOf(node);
    if (at >= 0) this.childNodes.splice(at, 1);
    node.parentNode = null;
    // a node that was in the page and has been taken out is gone, as in a browser (a node that never was in it
    // is not "disconnected" here: the top of the mounted tree has no parent either)
    node.removed = true;
    return node;
  }

  remove(): void {
    this.parentNode?.removeChild(this);
  }

  contains(other: FakeNode | null): boolean {
    for (let node: FakeNode | null = other; node; node = node.parentNode) if (node === this) return true;
    return false;
  }

  get isConnected(): boolean {
    if (this.removed) return false;
    for (let node = this.parentNode; node; node = node.parentNode) if (node.removed) return false;
    return true;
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
    this.attributes[name.toLowerCase()] = String(value);
  }

  getAttribute(name: string): string | null {
    return this.attributes[name.toLowerCase()] ?? null;
  }

  hasAttribute(name: string): boolean {
    return name.toLowerCase() in this.attributes;
  }

  removeAttribute(name: string): void {
    delete this.attributes[name.toLowerCase()];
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

  matches(selector: string): boolean {
    return matchesSelector(this, selector);
  }

  closest(selector: string): FakeElement | null {
    if (this.matches(selector)) return this;
    for (let node: FakeNode | null = this.parentNode; node; node = node.parentNode) {
      if (node instanceof FakeElement && node.matches(selector)) return node;
    }
    return null;
  }

  querySelectorAll(selector: string): FakeElement[] {
    return [...walk(this)].filter((n): n is FakeElement => n instanceof FakeElement && n !== this && n.matches(selector));
  }

  querySelector(selector: string): FakeElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  getClientRects(): unknown[] {
    return [{}];
  }

  select(): void {}

  getBoundingClientRect(): { left: number; top: number; right: number; bottom: number; width: number; height: number } {
    return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  }

  focus(): void {
    // as in a browser, nothing inside an inert subtree (the interface behind a dialog) can be given focus
    if (this.closest('[inert]')) return;
    if (activeDocument) activeDocument.activeElement = this;
  }

  scrollTo(): void {}

  get className(): string {
    return this.attributes.class ?? '';
  }
}

export interface FakeDocument {
  /** the first element still in the page that matches (the page is whatever was created and not taken out) */
  querySelector: (selector: string) => FakeElement | null;
  createElement: (tag: string) => FakeElement;
  createElementNS: (ns: string, tag: string) => FakeElement;
  createTextNode: (text: string) => FakeText;
  activeElement: FakeElement | null;
  title: string;
  addEventListener: (type: string, handler: (event: Record<string, unknown>) => void, capture?: boolean) => void;
  removeEventListener: (type: string, handler: (event: Record<string, unknown>) => void, capture?: boolean) => void;
}

let activeDocument: FakeDocument | null = null;
const documentHandlers = new Map<string, Array<(event: Record<string, unknown>) => void>>();

/** A key pressed on the page: the handlers registered on the document see it, as in a browser. */
export function pressKey(key: string, init: Record<string, unknown> = {}): { defaultPrevented: boolean } {
  const event: Record<string, unknown> & { defaultPrevented: boolean } = {
    type: 'keydown', key, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, defaultPrevented: false,
    preventDefault() { event.defaultPrevented = true; }, stopPropagation() {}, ...init,
  };
  for (const handler of documentHandlers.get('keydown') ?? []) handler(event);
  return event;
}

/** the focused element, if the page put focus on one */
export const focused = (): FakeElement | null => activeDocument?.activeElement ?? null;

export function install(): { document: FakeDocument; restore: () => void } {
  const g = globalThis as Record<string, unknown>;
  const before: Record<string, unknown> = {};
  const set = (name: string, value: unknown): void => {
    before[name] = g[name];
    g[name] = value;
  };
  const created: FakeElement[] = [];
  const make = (tag: string, ns?: string): FakeElement => {
    const el = new FakeElement(tag, ns);
    created.push(el);
    return el;
  };
  const document: FakeDocument = {
    querySelector: (selector: string) => created.find((el) => el.isConnected && el.matches(selector)) ?? null,
    createElement: (tag: string) => make(tag),
    createElementNS: (ns: string, tag: string) => make(tag, ns),
    createTextNode: (text: string) => new FakeText(text),
    activeElement: null,
    title: '',
    addEventListener(type, handler) {
      documentHandlers.set(type, [...(documentHandlers.get(type) ?? []), handler]);
    },
    removeEventListener(type, handler) {
      documentHandlers.set(type, (documentHandlers.get(type) ?? []).filter((h) => h !== handler));
    },
  };
  documentHandlers.clear();
  activeDocument = document;
  // effects run on the next tick, not after the 35 ms Preact waits for a frame to paint
  options.requestAnimationFrame = (callback) => { setTimeout(callback, 0); };
  set('document', document);
  set('window', Object.assign(Object.create(null), {
    addEventListener() {}, removeEventListener() {}, innerWidth: 1366, innerHeight: 768,
  }));
  set('requestAnimationFrame', (fn: () => void) => setTimeout(fn, 0));
  set('cancelAnimationFrame', (id: number) => clearTimeout(id));
  return {
    document,
    restore: () => {
      activeDocument = null;
      delete options.requestAnimationFrame;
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
