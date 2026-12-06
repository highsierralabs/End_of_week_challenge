// The campaign is told in chapters. The level contract has no chapter field, so the split is made
// here, from the level's order: chapter 1 is the first eight expeditions (the basics), and every
// later one belongs to chapter 2 (harder problems). A site or a level added later falls into the
// right chapter without a change to the list.
import type { LevelDef } from '../contracts';

/** the order number of the last expedition of chapter 1 */
export const CHAPTER_ONE_LAST = 8;

export interface Chapter {
  number: number;
  /** "Chapter 1: the basics" */
  title: string;
  levels: LevelDef[];
}

const NAMES: Record<number, string> = { 1: 'the basics', 2: 'harder problems' };

export const chapterOf = (level: Pick<LevelDef, 'order'>): number => (level.order > CHAPTER_ONE_LAST ? 2 : 1);

/** The chapters that have levels, in order. Levels keep the order they were given in. */
export function chaptersOf(levels: readonly LevelDef[]): Chapter[] {
  const chapters: Chapter[] = [];
  for (const level of levels) {
    const number = chapterOf(level);
    let chapter = chapters.find((c) => c.number === number);
    if (!chapter) {
      chapter = { number, title: `Chapter ${number}: ${NAMES[number] ?? 'more'}`, levels: [] };
      chapters.push(chapter);
    }
    chapter.levels.push(level);
  }
  return chapters.sort((a, b) => a.number - b.number);
}

const WORDS = ['no', 'one', 'two', 'three', 'four'];

/** "11 expeditions in two chapters", or "4 expeditions" when there is only one chapter */
export function campaignLine(levels: readonly LevelDef[]): string {
  const count = chaptersOf(levels).length;
  const base = `${levels.length} expeditions`;
  return count > 1 ? `${base} in ${WORDS[count] ?? count} chapters` : base;
}
