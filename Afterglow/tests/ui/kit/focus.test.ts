// Tests for the dialog's focus trap in src/ui/kit/Dialog.tsx: which elements count as tabbable
// (isTabbable, focusables) and where Tab and Shift+Tab go (trapStep). Regression tests for review
// findings A22 and B17 (plan T10, revision 2): the export dialog's hidden file input, which has a
// negative tab index, was the trap's last stop, so Shift+Tab from the first control landed on
// nothing visible.
//
// Before changing it: there is no DOM in these tests. FakeEl implements only what isTabbable reads
// (tabIndex, matches(':disabled'), closest() for attribute selectors, getClientRects, computed
// visibility, parentElement and children for <details>), so a new check in isTabbable needs a
// matching field here. The real browser check is in the gallery (shots/, plan T10).

import { describe, expect, it } from 'vitest';
import { focusables, isTabbable, trapStep } from '../../../src/ui/kit/Dialog';

/** Tags whose IDL tabIndex is 0 without a tabindex attribute. */
const NATIVE = new Set(['A', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'IFRAME']);

/** An element and its ancestors, nearest first. */
function lineage(from: FakeEl): FakeEl[] {
  const out: FakeEl[] = [];
  for (let e: FakeEl | null = from; e; e = e.parentElement) out.push(e);
  return out;
}

class FakeEl {
  parentElement: FakeEl | null = null;
  children: FakeEl[] = [];
  attrs = new Map<string, string>();
  style: { display?: string; visibility?: string } = {};
  disabled = false;
  open = false;
  isContentEditable = false;
  ownerDocument = { defaultView: { getComputedStyle: (el: FakeEl) => ({ visibility: el.visibility() }) } };
  constructor(public tagName: string) {}

  get tabIndex(): number {
    const t = this.attrs.get('tabindex');
    if (t !== undefined) return Number.isFinite(Number(t)) ? Number(t) : -1;
    if (this.tagName === 'SUMMARY') return this.parentElement?.tagName === 'DETAILS' ? 0 : -1;
    return NATIVE.has(this.tagName) ? 0 : -1;
  }
  hasAttribute(name: string) {
    return this.attrs.has(name);
  }
  matches(sel: string) {
    if (sel !== ':disabled') throw new Error(`FakeEl.matches: ${sel}`);
    return this.disabled;
  }
  /** Supports only a list of bare attribute selectors: '[inert], [hidden]'. */
  closest(sel: string): FakeEl | null {
    const names = sel.split(',').map((s) => s.trim().replace(/^\[|\]$/g, ''));
    return lineage(this).find((e) => names.some((n) => e.attrs.has(n))) ?? null;
  }
  getClientRects() {
    return lineage(this).some((e) => e.style.display === 'none') ? [] : [{}];
  }
  visibility(): string {
    return lineage(this).find((e) => e.style.visibility)?.style.visibility ?? 'visible';
  }
  querySelectorAll() {
    const out: FakeEl[] = [];
    const walk = (e: FakeEl) => {
      for (const c of e.children) {
        out.push(c);
        walk(c);
      }
    };
    walk(this);
    return out;
  }
  add(...kids: FakeEl[]) {
    for (const k of kids) {
      k.parentElement = this;
      this.children.push(k);
    }
    return this;
  }
}

function el(tag: string, setup: (e: FakeEl) => void = () => undefined): FakeEl {
  const e = new FakeEl(tag.toUpperCase());
  setup(e);
  return e;
}
const asEl = (e: FakeEl) => e as unknown as HTMLElement;
const tabbable = (e: FakeEl) => isTabbable(asEl(e));

describe('isTabbable', () => {
  it('counts buttons, fields and elements with a zero or positive tab index', () => {
    expect(tabbable(el('button'))).toBe(true);
    expect(tabbable(el('input'))).toBe(true);
    expect(tabbable(el('div', (e) => e.attrs.set('tabindex', '0')))).toBe(true);
    expect(tabbable(el('div', (e) => e.attrs.set('tabindex', '2')))).toBe(true);
  });
  it('leaves out a negative tab index (the export dialog file input, A22 and B17)', () => {
    expect(tabbable(el('input', (e) => e.attrs.set('tabindex', '-1')))).toBe(false);
    expect(tabbable(el('div', (e) => e.attrs.set('tabindex', '-2')))).toBe(false);
    expect(tabbable(el('div'))).toBe(false);
  });
  it('leaves out disabled controls', () => {
    expect(tabbable(el('button', (e) => (e.disabled = true)))).toBe(false);
  });
  it('leaves out anything inert or hidden by attribute, on itself or an ancestor', () => {
    expect(tabbable(el('button', (e) => e.attrs.set('hidden', '')))).toBe(false);
    expect(tabbable(el('button', (e) => e.attrs.set('inert', '')))).toBe(false);
    const b = el('button');
    el('div', (e) => e.attrs.set('inert', '')).add(b);
    expect(tabbable(b)).toBe(false);
    const c = el('button');
    el('section', (e) => e.attrs.set('hidden', '')).add(c);
    expect(tabbable(c)).toBe(false);
  });
  it('leaves out display: none and visibility: hidden, on itself or an ancestor', () => {
    expect(tabbable(el('button', (e) => (e.style.display = 'none')))).toBe(false);
    const b = el('button');
    el('div', (e) => (e.style.display = 'none')).add(b);
    expect(tabbable(b)).toBe(false);
    const c = el('button');
    el('div', (e) => (e.style.visibility = 'hidden')).add(c);
    expect(tabbable(c)).toBe(false);
    expect(tabbable(el('button', (e) => (e.style.visibility = 'collapse')))).toBe(false);
    // A child made visible again inside a hidden parent is shown, and reachable.
    const d = el('button', (e) => (e.style.visibility = 'visible'));
    el('div', (e) => (e.style.visibility = 'hidden')).add(d);
    expect(tabbable(d)).toBe(true);
  });
  it('inside a closed details, only its summary is reachable; open, everything is', () => {
    const summary = el('summary');
    const inside = el('button');
    const details = el('details').add(summary, el('div').add(inside));
    expect(tabbable(summary)).toBe(true);
    expect(tabbable(inside)).toBe(false);
    details.open = true;
    expect(tabbable(inside)).toBe(true);
    // Nested: an open details inside a closed one is still out of reach.
    const deep = el('button');
    const outer = el('details').add(el('summary'), el('details', (e) => (e.open = true)).add(el('summary'), deep));
    expect(tabbable(deep)).toBe(false);
    outer.open = true;
    expect(tabbable(deep)).toBe(true);
  });
  it('counts an editable region without a tab index', () => {
    expect(tabbable(el('div', (e) => (e.isContentEditable = true)))).toBe(true);
  });
});

describe('focusables', () => {
  it('lists the export dialog file card without its hidden picker', () => {
    // FileCard: Save, Open, and a visually hidden file input with tabIndex -1.
    const close = el('button');
    const save = el('button');
    const open = el('button');
    const picker = el('input', (e) => e.attrs.set('tabindex', '-1'));
    const box = el('div', (e) => e.attrs.set('tabindex', '-1')).add(el('header').add(close), el('div').add(save, open, picker));
    expect(focusables(box as unknown as Element)).toEqual([close, save, open]);
  });
});

describe('trapStep', () => {
  // Elements are numbers in document order; the box is 0 and comes before all of them.
  const follows = (a: number, b: number) => a > b;
  const list = [10, 20, 30];

  it('Shift+Tab from the first control goes to the last reachable one', () => {
    expect(trapStep(list, 10, true, follows)).toBe(30);
  });
  it('Tab from the last control goes to the first', () => {
    expect(trapStep(list, 30, false, follows)).toBe(10);
  });
  it('leaves moves between controls to the browser', () => {
    expect(trapStep(list, 10, false, follows)).toBeUndefined();
    expect(trapStep(list, 20, true, follows)).toBeUndefined();
  });
  it('from the box itself: Shift+Tab wraps to the last, Tab is left to the browser', () => {
    expect(trapStep(list, 0, true, follows)).toBe(30);
    expect(trapStep(list, 0, false, follows)).toBeUndefined();
  });
  it('from an unreachable control past the last one (the hidden picker), Tab wraps to the first', () => {
    expect(trapStep(list, 35, false, follows)).toBe(10);
    expect(trapStep(list, 35, true, follows)).toBeUndefined();
    expect(trapStep(list, 15, false, follows)).toBeUndefined();
  });
  it('from outside the dialog (focus fell to the page), Tab goes to the first and Shift+Tab to the last', () => {
    expect(trapStep(list, null, false, follows)).toBe(10);
    expect(trapStep(list, null, true, follows)).toBe(30);
  });
  it('with nothing reachable, focus stays where it is', () => {
    expect(trapStep([], 0, false, follows)).toBeNull();
    expect(trapStep([], null, true, follows)).toBeNull();
  });
});
