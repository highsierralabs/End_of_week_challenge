// The last polish round (plan T05, "Polish 2"): the skip buttons stand right after the screen's heading, the size chosen for
// the next telescope is the store's, the phone sheet's fold control has a word on it, and a plain read of the style
// sheets for the pointer targets, the solid phone sheet, the title's shade and the forced-colors swatches.
import { readFileSync } from 'node:fs';
import { h, render } from 'preact';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createStore, type MuonStore } from '../../src/game/store';
import { COMPACT_QUERY, type App as AppComponent } from '../../src/ui/App';
import { rig } from '../game/fixtures';
import { button, elements, find, hasClass, install, later, type FakeElement } from './fakedom';

let env: ReturnType<typeof install>;
let App: typeof AppComponent;

beforeEach(async () => {
  env = install();
  ({ App } = await import('../../src/ui/App'));
});

afterEach(() => env.restore());

async function mount(compact = false): Promise<{ root: FakeElement; store: MuonStore }> {
  (globalThis as Record<string, unknown>).matchMedia = (query: string) => ({
    matches: query === COMPACT_QUERY ? compact : query.includes('prefers-reduced-motion'),
    addEventListener() {},
    removeEventListener() {},
  });
  const store = createStore(rig().deps);
  const root = env.document.createElement('div') as unknown as FakeElement;
  render(h(App, { store }), root as unknown as HTMLElement);
  await later();
  return { root, store };
}

const REACHABLE = ['button', 'a', 'select', 'input', 'textarea'];

describe('the skip buttons', () => {
  it('are the first things a Tab reaches after the screen heading, where focus lands on a new screen', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    await later();
    const all = elements(m.root);
    const heading = all.find((e) => e.localName === 'h1' && e.attributes.tabindex === '-1')!;
    expect(heading).toBeDefined();
    const after = all.slice(all.indexOf(heading) + 1).filter((e) => REACHABLE.includes(e.localName));
    expect(after[0]!.textContent).toBe('Jump to the radiograph');
    expect(after[1]!.textContent).toBe('Jump to your answer');
    // and nothing before the heading is one of them (they were ahead of the field book's own header)
    const before = all.slice(0, all.indexOf(heading)).filter((e) => REACHABLE.includes(e.localName));
    expect(before.some((e) => e.textContent.startsWith('Jump to'))).toBe(false);
  });

  it('follow the heading in the lab too, ahead of the site picker', async () => {
    const m = await mount();
    m.store.actions.openLab('block');
    await m.store.idle();
    await later();
    const all = elements(m.root);
    const heading = all.find((e) => e.localName === 'h1' && e.attributes.tabindex === '-1')!;
    const after = all.slice(all.indexOf(heading) + 1).filter((e) => REACHABLE.includes(e.localName));
    expect(after[0]!.textContent).toBe('Jump to the radiograph');
    expect(after[2]!.localName).toBe('select');
  });
});

describe('the size chosen for the next telescope', () => {
  it('is the store\'s, so closing the tray does not forget it and a new level starts over', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    await later();
    expect(m.store.newSize.value).toBeNull();
    const group = find(m.root, (e) => e.attributes['aria-label'] === 'Plate width of the new telescope')!;
    const small = elements(group).find((e) => e.localName === 'button')!;
    small.fire('click');
    await later();
    expect(m.store.newSize.value).toBe('small');
    expect(elements(group).find((e) => e.localName === 'button' && e.attributes['aria-pressed'] === 'true')).toBe(small);
    m.store.actions.startLevel('one');
    await m.store.idle();
    expect(m.store.newSize.value).toBeNull();
  });
});

describe('the phone sheet', () => {
  it('has a fold control with a word on it, not an arrow alone, and its word turns over with it', async () => {
    const m = await mount(true);
    m.store.actions.startLevel('one');
    await m.store.idle();
    await later();
    const fold = find(m.root, (e) => hasClass(e, 'sheet-fold'))!;
    expect(fold).not.toBeNull();
    expect(fold.textContent).toBe('Hide');
    // the accessible name holds the visible word (label in name)
    expect(fold.attributes['aria-label']).toContain(fold.textContent);
    fold.fire('click');
    await later();
    const folded = find(m.root, (e) => hasClass(e, 'sheet-fold'))!;
    expect(folded.textContent).toBe('Show');
    expect(folded.attributes['aria-label']).toContain(folded.textContent);
    expect(button(m.root, 'Hide the panel')).toBeNull();
  });
});

describe('what the polish round asked of the style sheets', () => {
  const css = readFileSync(new URL('../../src/ui/styles.css', import.meta.url), 'utf8');

  /** the declarations of the first rule whose selector is exactly `selector` */
  function rule(selector: string): string {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(css);
    expect(match, `rule ${selector}`).not.toBeNull();
    return match![1]!;
  }
  const px = (body: string, property: string): number => Number(new RegExp(`${property}:\\s*([\\d.]+)px`).exec(body)?.[1] ?? 0);

  it('gives every desktop control a pointer area of at least 24 x 24 px (WCAG 2.2, target size)', () => {
    const dot = rule('.help-dot');
    expect(px(dot, 'width')).toBeGreaterThanOrEqual(24);
    expect(px(dot, 'height')).toBeGreaterThanOrEqual(24);
    expect(px(rule('.app input[type=\'range\']'), 'height')).toBeGreaterThanOrEqual(24);
    expect(px(rule('.switch input'), 'height')).toBeGreaterThanOrEqual(24);
    expect(px(rule('.switch input'), 'width')).toBeGreaterThanOrEqual(24);
    expect(px(rule('.time-slider'), 'height')).toBeGreaterThanOrEqual(24);
    expect(px(rule('.segmented.mini button'), 'min-height')).toBeGreaterThanOrEqual(24);
    expect(px(rule('.clear'), 'min-height')).toBeGreaterThanOrEqual(24);
    expect(px(rule('.title-links a'), 'min-height')).toBeGreaterThanOrEqual(24);
    // the switch's pill is still 34 x 20 to look at; its pointer area is the pseudo-element beyond it
    expect(rule('.switch-track::before')).toMatch(/inset:\s*-2px 0/);
    expect(px(rule('.switch-track'), 'height')).toBe(20);
  });

  it('draws the help dot\'s circle itself, 20 px, inside its 24 px button, and keeps the layout by a negative margin', () => {
    expect(rule('.help-dot')).toMatch(/margin:\s*-2px/);
    expect(rule('.help-dot::before')).toMatch(/inset:\s*2px/);
    expect(rule('.help-dot')).toMatch(/border-radius:\s*50%/);
  });

  it('makes the phone sheet solid, so the scene\'s labels do not show through its head', () => {
    const body = rule('.sheet.panel');
    expect(body).toMatch(/rgb\(\s*21,\s*16,\s*29\s*\)/);
    expect(body).not.toMatch(/rgba\(\s*21,\s*16,\s*29/);
  });

  it('sizes the title\'s shade on a narrow window by the column of words, and lets the scene show above it', () => {
    const body = rule('.is-compact .title-screen::before');
    expect(body).toMatch(/height:\s*calc\(var\(--title-col-h,\s*100%\)\s*\+\s*72px\)/);
    // it starts clear at its top edge
    expect(body).toMatch(/linear-gradient\(180deg,\s*rgba\(16,\s*11,\s*26,\s*0\)\s*0,/);
    // and a window on its side keeps the one that fades out sideways
    expect(rule('.is-compact.is-side .title-screen::before')).toMatch(/inset:\s*0/);
  });

  it('keeps the Sound button on the links row: the links wrap among themselves', () => {
    expect(rule('.title-links')).toMatch(/flex-wrap:\s*wrap/);
    expect(rule('.title-foot')).not.toMatch(/flex-wrap/);
    expect(rule('.title-foot .icon-btn')).toMatch(/margin:\s*-2px 0 0 auto/);
  });

  it('holds the marker\'s sheet to 60% on a short phone and puts the sliders in two columns', () => {
    const media = /@media \(max-height: 700px\) \{([\s\S]*?)\n\}/.exec(css.slice(css.indexOf('a short phone (360 x 640)')));
    expect(media).not.toBeNull();
    const block = media![1]!;
    expect(block).toMatch(/\.sheet\.is-open\.tab-dig \{ max-height: 60%; \}/);
    expect(block).toMatch(/\.claim-sliders \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  });

  it('keeps the legend swatches visible under forced colors, with an edge in the system\'s text color', () => {
    const forced = css.slice(css.indexOf('@media (forced-colors: active)'));
    expect(forced).toMatch(/\.key \{ border: 1px solid CanvasText; \}/);
    expect(forced).toMatch(/\.key-line \{ border: 1\.6px solid CanvasText;/);
    expect(forced).toMatch(/\.key-cross::before, \.key-cross::after \{ background: CanvasText; \}/);
    expect(forced).toMatch(/\.key-dash, \.key-cross \{ forced-color-adjust: none; \}/);
    // solid panels, and paragraphs on Canvas: no patches of Canvas behind the lines of a translucent panel
    expect(forced).toMatch(/\.app p \{ background: Canvas; \}/);
    expect(forced).toMatch(/\.sheet\.panel, \.phone-bar \{\s*background: Canvas;/);
  });
});
