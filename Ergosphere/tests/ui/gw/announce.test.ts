// What the wave panel says aloud about the displays' exaggeration (plan T27 Rev 5): the line under
// "Automatic exaggeration" stopped being a live region after an accessibility audit heard it
// change 54 times in about 27 s of GW150914. A screen reader now hears only a move into another
// power of ten.
import { describe, expect, it } from 'vitest';
import { exaggerationNews } from '../../../src/ui/gw/text';

/** The factors the audit's log printed through GW150914's last orbits, merger and ringdown, in order. */
const AUDIT_RUN = [430, 420, 410, 400, 390, 380, 370, 370, 360, 350, 340, 340, 330, 330, 320, 310, 300, 290, 270, 260, 250, 240, 230, 230, 130, 130, 120, 120, 120, 44, 15, 15, 21, 33, 48];

function lines(factors: readonly number[], manual = false): string[] {
  let decade: number | null = null;
  const said: string[] = [];
  for (const f of factors) {
    const news = exaggerationNews(decade, f, manual);
    decade = news.decade;
    if (news.line) said.push(news.line);
  }
  return said;
}

describe('the exaggeration announcement', () => {
  it('says one line through the audit run, where the old live region changed 54 times', () => {
    expect(lines(AUDIT_RUN)).toEqual(['Strain now shown at least 10 times larger.']);
  });

  it('says nothing at the first reading, nothing while set by hand, and nothing without a factor', () => {
    expect(exaggerationNews(null, 430, false)).toEqual({ decade: 2, line: null });
    expect(lines([430, 40, 4], true)).toEqual([]);
    expect(exaggerationNews(2, Number.NaN, false)).toEqual({ decade: null, line: null });
    expect(exaggerationNews(2, 0.5, false)).toEqual({ decade: null, line: null });
  });

  it('does not chatter about a factor that wobbles across a power of ten', () => {
    expect(lines([120, 99, 101, 98, 102, 99, 101])).toEqual([]);
    expect(lines([120, 85, 101, 85])).toEqual(['Strain now shown at least 10 times larger.']);
  });
});
