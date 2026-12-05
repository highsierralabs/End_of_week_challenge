// Where the focus goes when what had it disappears, and how F6 walks the page's regions (plan T14
// Rev 7). An accessibility audit found the focus on the page's body after "Close Catalog",
// "Launch a ship here", opening a mission and pressing its Start, and Escape with the Throw tool
// up (WCAG 2.4.3). The DOM half of src/ui/shell/focus.ts was checked in Chromium and Firefox by
// the audit's own scripts; these tests hold the decisions.
import { describe, expect, it } from 'vitest';
import { type FocusMemory, type FocusScene, REGION_SELECTORS, SHEET_REGION, nextRegion, rescuePlan } from '../../../src/ui/shell/focus';

const inPanel = (panelId: string, wasFold = false): FocusMemory => ({ panelId, toolId: null, wasFold });
const inPalette = (toolId: string): FocusMemory => ({ panelId: null, toolId, wasFold: false });
const scene = (over: Partial<FocusScene> = {}): FocusScene => ({ sameFrame: false, panelShown: false, tabShown: false, toolShown: false, ...over });

describe('rescuePlan: after each action of the audit', () => {
  it('"Close Catalog" (the frame is gone, its tab stays): back to the tab that opened it', () => {
    expect(rescuePlan(inPanel('catalog'), scene({ tabShown: true }))).toBe('tab');
  });

  it('Escape closing a sheet on a phone: back to its tab in the tab bar', () => {
    expect(rescuePlan(inPanel('editor'), scene({ tabShown: true }))).toBe('tab');
  });

  it('opening a mission, pressing Start, a result card: the new view\'s heading in the same panel', () => {
    expect(rescuePlan(inPanel('missions'), scene({ sameFrame: true, tabShown: true }))).toBe('heading');
  });

  it('"Launch a ship here" (the button gives way to the ship\'s read-out): the panel\'s heading', () => {
    expect(rescuePlan(inPanel('ship'), scene({ sameFrame: true }))).toBe('heading');
  });

  it('folding or unfolding a sheet (a new frame of the same panel): its fold button', () => {
    expect(rescuePlan(inPanel('waves', true), scene({ panelShown: true, tabShown: true }))).toBe('fold');
    expect(rescuePlan(inPanel('waves', false), scene({ panelShown: true }))).toBe('heading');
  });

  it('Escape putting the Throw tool down (its palette goes): the Throw button', () => {
    expect(rescuePlan(inPalette('throw'), scene({ toolShown: true }))).toBe('tool');
    expect(rescuePlan(inPalette('throw'), scene())).toBeNull();
  });

  it('leaves alone what the shell knows nothing about (the photo bar puts its own focus back)', () => {
    expect(rescuePlan({ panelId: null, toolId: null, wasFold: false }, scene({ sameFrame: true, tabShown: true }))).toBeNull();
    expect(rescuePlan(inPanel('notes'), scene())).toBeNull();
  });
});

describe('nextRegion: F6 and Shift+F6', () => {
  const all = (): boolean => true;

  it('walks forward and back, wrapping at the ends', () => {
    expect(nextRegion(0, 4, false, all)).toBe(1);
    expect(nextRegion(3, 4, false, all)).toBe(0);
    expect(nextRegion(0, 4, true, all)).toBe(3);
    expect(nextRegion(2, 4, true, all)).toBe(1);
  });

  it('starts at the first region, or the last going back, from outside them all', () => {
    expect(nextRegion(-1, 4, false, all)).toBe(0);
    expect(nextRegion(-1, 4, true, all)).toBe(3);
  });

  it('skips regions with nothing to focus, and gives up when there are none', () => {
    const usable = (i: number): boolean => i === 0 || i === 3;
    expect(nextRegion(0, 5, false, usable)).toBe(3);
    expect(nextRegion(3, 5, false, usable)).toBe(0);
    expect(nextRegion(-1, 5, true, usable)).toBe(3);
    expect(nextRegion(1, 3, false, () => false)).toBeNull();
    expect(nextRegion(0, 0, false, all)).toBeNull();
  });

  it('visits the bars, both sides, a sheet, the foot and the picture, in that order', () => {
    expect(REGION_SELECTORS[0]).toBe('.eg-top');
    expect(REGION_SELECTORS.indexOf('.eg-side--left > .ek-panel')).toBeLessThan(REGION_SELECTORS.indexOf('.eg-side--right > .ek-panel'));
    expect(REGION_SELECTORS.at(-1)).toBe('canvas.eg-view');
  });
});

// Rev 8: the page as src/app/main.tsx and Shell.tsx mount it, as a tree of plain nodes, and the
// part of CSS selectors REGION_SELECTORS uses (tags, classes, attributes, child and descendant
// combinators). Vitest runs without a DOM here; the real page was checked in Chromium (F6 with a
// sheet open on a phone, plan T14 Rev 8).
interface Node {
  readonly tag: string;
  readonly classes: readonly string[];
  readonly attrs: Readonly<Record<string, string>>;
  parent: Node | null;
  readonly children: Node[];
}
const el = (tag: string, classes: string[] = [], attrs: Record<string, string> = {}, children: Node[] = []): Node => {
  const node: Node = { tag, classes, attrs, parent: null, children };
  for (const c of children) c.parent = node;
  return node;
};
const compound = (node: Node, part: string): boolean => {
  const tag = /^[a-z]+/.exec(part)?.[0];
  if (tag && node.tag !== tag) return false;
  for (const m of part.matchAll(/\.([\w-]+)/g)) if (!node.classes.includes(m[1]!)) return false;
  for (const m of part.matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/g)) {
    const v = node.attrs[m[1]!];
    if (v === undefined || (m[2] !== undefined && v !== m[2])) return false;
  }
  return true;
};
const matches = (node: Node, selector: string): boolean => {
  const parts = selector.split(/\s*(>)\s*|\s+/).filter((x) => x !== undefined && x !== '');
  const walk = (n: Node | null, i: number): boolean => {
    if (!n || !compound(n, parts[i]!)) return false;
    if (i === 0) return true;
    if (parts[i - 1] === '>') return walk(n.parent, i - 2);
    for (let up = n.parent; up; up = up.parent) if (walk(up, i - 1)) return true;
    return false;
  };
  return walk(node, parts.length - 1);
};
const all = (root: Node): Node[] => [root, ...root.children.flatMap(all)];

describe('F6 finds an open sheet where the page really mounts it (Rev 8)', () => {
  const sheetMark = { 'data-panel-id': 'catalog', [`data-${SHEET_REGION.name}`]: SHEET_REGION.value };
  const sheet = el('section', ['ek-panel', 'ek-panel--sheet'], sheetMark);
  const folded = el('section', ['ek-panel'], { 'data-panel-id': 'waves' });
  const shell = el('div', ['eg-shell'], {}, [el('header', ['eg-top']), el('div', ['eg-mid']), el('footer', ['eg-bottom'], {}, [folded])]);
  const ui = el('div', [], {}, [el('div', ['eg-labels']), shell, sheet]);
  const body = el('body', [], {}, [el('div', [], { id: 'app' }, [el('canvas', ['eg-view']), ui])]);
  const regionOf = (node: Node): number => REGION_SELECTORS.findIndex((s) => matches(node, s));

  it('the expanded sheet, a sibling of .eg-shell inside #app, is the sheet region', () => {
    const i = regionOf(sheet);
    expect(i).toBeGreaterThan(REGION_SELECTORS.indexOf('.eg-side--right > .eg-rail'));
    expect(i).toBeLessThan(REGION_SELECTORS.indexOf('.eg-bottom'));
    expect(all(body).filter((n) => matches(n, REGION_SELECTORS[i]!))).toEqual([sheet]);
  });

  it('a folded sheet in the foot is not a sheet region (the foot is)', () => {
    expect(all(body).some((n) => n === folded && REGION_SELECTORS.some((s) => s.includes('data-region') && matches(n, s)))).toBe(false);
  });

  it('the old selector, a child of body, found nothing in this page', () => {
    expect(all(body).filter((n) => matches(n, 'body > .ek-panel[data-panel-id]'))).toEqual([]);
  });
});
