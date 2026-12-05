// Where the focus goes when what had it disappears, and how F6 walks the page's regions (plan T14
// Rev 7). An accessibility audit found the focus on the page's body after "Close Catalog",
// "Launch a ship here", opening a mission and pressing its Start, and Escape with the Throw tool
// up (WCAG 2.4.3). The DOM half of src/ui/shell/focus.ts was checked in Chromium and Firefox by
// the audit's own scripts; these tests hold the decisions.
import { describe, expect, it } from 'vitest';
import { type FocusMemory, type FocusScene, REGION_SELECTORS, nextRegion, rescuePlan } from '../../../src/ui/shell/focus';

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
