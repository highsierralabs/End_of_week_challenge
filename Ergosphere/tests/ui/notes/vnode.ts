// A helper for the notes tests (plan T18): walks what a hook-free Preact component returned,
// without a browser, and lists the elements, the text and the properties it would produce.
//
// The one thing to know before changing anything: it can only open components that use no
// hooks (a hook needs Preact's renderer). That is why src/ui/notes/body.tsx has none: its
// output is the part of the build that turns other plans' text into elements, and this walk is
// how the tests prove no markup is ever built from that text.
import { type VNode } from 'preact';

export interface Walked {
  /** Tag names of every element, in order. */
  readonly tags: string[];
  /** Every piece of text, in order, exactly as it would be put in the page. */
  readonly texts: string[];
  /** Every property name set on any element. */
  readonly props: string[];
  /** Every link address. */
  readonly hrefs: string[];
}

function isVNode(x: unknown): x is VNode<Record<string, unknown>> {
  return typeof x === 'object' && x !== null && 'type' in x && 'props' in x;
}

export function walk(node: unknown, out: Walked = { tags: [], texts: [], props: [], hrefs: [] }): Walked {
  if (node === null || node === undefined || typeof node === 'boolean') return out;
  if (typeof node === 'string' || typeof node === 'number') {
    out.texts.push(String(node));
    return out;
  }
  if (Array.isArray(node)) {
    for (const child of node) walk(child, out);
    return out;
  }
  if (!isVNode(node)) throw new Error(`not something Preact renders: ${String(node)}`);
  const props = node.props ?? {};
  if (typeof node.type === 'function') {
    // A component with no hooks, or a fragment: open it.
    return walk((node.type as (p: unknown) => unknown)(props), out);
  }
  out.tags.push(String(node.type));
  for (const [name, value] of Object.entries(props)) {
    if (name === 'children') continue;
    out.props.push(name);
    if (name === 'href' && typeof value === 'string') out.hrefs.push(value);
  }
  return walk(props.children, out);
}
