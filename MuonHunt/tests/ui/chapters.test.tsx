// The campaign told in two chapters: the split is made from the level's order, the list shows a
// heading for each, and the totals are out of three stars a level.
import { h, render } from 'preact';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { LevelDef } from '../../src/contracts';
import { createStore, type MuonStore } from '../../src/game/store';
import { campaignLine, chapterOf, chaptersOf, CHAPTER_ONE_LAST } from '../../src/ui/chapters';
import type { App as AppComponent } from '../../src/ui/App';
import { level, rig } from '../game/fixtures';
import { button, elements, find, hasClass, install, later, type FakeElement } from './fakedom';

const eleven: LevelDef[] = Array.from({ length: 11 }, (_, i) => level({ id: `l${i + 1}`, order: i + 1, title: `Level ${i + 1}` }));

describe('chapters', () => {
  it('puts the first eight levels in chapter 1 and the rest in chapter 2', () => {
    expect(CHAPTER_ONE_LAST).toBe(8);
    expect(eleven.map(chapterOf)).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2]);
    const chapters = chaptersOf(eleven);
    expect(chapters.map((c) => c.title)).toEqual(['Chapter 1: the basics', 'Chapter 2: harder problems']);
    expect(chapters.map((c) => c.levels.length)).toEqual([8, 3]);
    expect(chapters[1]!.levels.map((l) => l.order)).toEqual([9, 10, 11]);
  });

  it('has one chapter when every level is in it, and none for no levels', () => {
    expect(chaptersOf(eleven.slice(0, 4))).toHaveLength(1);
    expect(chaptersOf([])).toEqual([]);
  });

  it('describes the campaign by its levels and its chapters', () => {
    expect(campaignLine(eleven)).toBe('11 expeditions in two chapters');
    expect(campaignLine(eleven.slice(0, 8))).toBe('8 expeditions');
  });
});

let env: ReturnType<typeof install>;
let App: typeof AppComponent;

beforeEach(async () => {
  env = install();
  ({ App } = await import('../../src/ui/App'));
});

afterEach(() => env.restore());

async function mount(stars: Record<string, number> = {}): Promise<{ root: FakeElement; store: MuonStore }> {
  (globalThis as Record<string, unknown>).matchMedia = (query: string) => ({
    matches: query.includes('prefers-reduced-motion'), addEventListener() {}, removeEventListener() {},
  });
  const r = rig({ levels: eleven });
  r.saved.set('muon-hunt:v1', JSON.stringify({ stars, wrong: {}, muted: false }));
  const store = createStore(r.deps);
  const root = env.document.createElement('div') as unknown as FakeElement;
  render(h(App, { store }), root as unknown as HTMLElement);
  await later();
  return { root, store };
}

describe('the title and the list of expeditions', () => {
  it('says how many expeditions there are and in how many chapters', async () => {
    const m = await mount();
    expect(m.root.textContent).toContain('11 expeditions in two chapters');
    expect(m.root.textContent).not.toContain('sealed vault');
  });

  it('shows the list in two groups, each under its heading, with the daily hunt after them', async () => {
    const m = await mount({ l1: 3, l2: 2, l9: 1 });
    button(m.root, 'Campaign')!.fire('click');
    await later();
    const headings = elements(m.root).filter((e) => hasClass(e, 'chapter-title'));
    expect(headings.map((e) => e.textContent.replace(/\s+/g, ' ').trim())).toEqual([
      'Chapter 1: the basics5 / 24 stars',
      'Chapter 2: harder problems1 / 9 stars',
    ]);
    const sections = elements(m.root).filter((e) => hasClass(e, 'chapter'));
    expect(sections).toHaveLength(2);
    const inFirst = elements(sections[0]!).filter((e) => hasClass(e, 'expedition'));
    const inSecond = elements(sections[1]!).filter((e) => hasClass(e, 'expedition'));
    expect(inFirst).toHaveLength(8);
    expect(inSecond).toHaveLength(3);
    expect(inSecond[0]!.textContent).toContain('Level 9');
    // every expedition and the daily hunt is still a button in the list
    expect(elements(m.root).filter((e) => hasClass(e, 'expedition'))).toHaveLength(12);
    // the totals are out of three stars each
    expect(m.root.textContent).toContain('6 / 33 stars');
    expect(find(m.root, (e) => e.attributes.role === 'heading')).toBeDefined();
  });

  it('opens a level from either chapter', async () => {
    const m = await mount();
    button(m.root, 'Campaign')!.fire('click');
    await later();
    button(m.root, 'Level 10')!.fire('click');
    await later();
    expect(m.store.level.value?.id).toBe('l10');
  });
});
