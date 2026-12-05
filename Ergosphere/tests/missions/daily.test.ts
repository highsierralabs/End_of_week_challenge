// The daily challenge of plan T30 Rev 4: the same date gives the same challenge, the date is the
// visitor's local one, every template's recorded solution wins at both ends of what it can draw
// (and its untouched start does not: daily.slow.test.ts), the best scores survive bad storage,
// and the share line says the date and the score.
import { describe, expect, it } from 'vitest';
import { validateScene } from '../../src/contracts/scene';
import { DAILY_ID, DAILY_KEY, DAILY_TEMPLATES, dailyFor, dateText, localDateKey, readBests, seedOf, shareLine, withScore, writeBests } from '../../src/missions/daily';
import { leversFor } from '../../src/missions/engine';
import { replay, summary } from './replay';

function memory(init: Record<string, string> = {}, broken = false) {
  const data: Record<string, string> = { ...init };
  return {
    data,
    getItem: (k: string) => { if (broken) throw new Error('forbidden'); return data[k] ?? null; },
    setItem: (k: string, v: string) => { if (broken) throw new Error('full'); data[k] = v; },
  };
}

const days = (n: number): string[] => Array.from({ length: n }, (_, i) => localDateKey(new Date(2026, 11, 1 + i)));

describe('the day\'s challenge', () => {
  it('is a pure function of the local date', () => {
    expect(localDateKey(new Date(2026, 11, 5, 23, 59))).toBe('2026-12-05');
    expect(localDateKey(new Date(2027, 0, 1, 0, 0))).toBe('2027-01-01');
    expect(dateText('2026-12-05')).toBe('5 December 2026');
    expect(seedOf('2026-12-05')).toBe(seedOf('2026-12-05'));
    expect(seedOf('2026-12-05')).not.toBe(seedOf('2026-12-06'));
    const a = dailyFor('2026-12-05');
    const b = dailyFor('2026-12-05');
    expect([a.template, a.param, a.mission.title]).toEqual([b.template, b.param, b.mission.title]);
  });

  it('draws every template over two months, with parameters in range, and valid missions', () => {
    const seen = new Set<string>();
    for (const key of days(60)) {
      const d = dailyFor(key);
      seen.add(d.template);
      const t = DAILY_TEMPLATES.find((x) => x.id === d.template)!;
      expect(d.param, key).toBeGreaterThanOrEqual(t.range[0]);
      expect(d.param, key).toBeLessThanOrEqual(t.range[1]);
      expect(d.mission.id).toBe(DAILY_ID);
      expect(d.mission.hints).toHaveLength(3);
      expect(d.mission.score).toBeDefined();
      expect(d.mission.title[0]).toMatch(/[A-Z]/);
    }
    expect([...seen].sort()).toEqual(DAILY_TEMPLATES.map((t) => t.id).sort());
  });

  it('builds scenes the validator accepts unchanged', () => {
    for (const t of DAILY_TEMPLATES) {
      for (const p of t.range) {
        const m = t.mission(p);
        for (const given of [leversFor(m), m.solution.levers]) expect(validateScene(m.build(leversFor(m, given))).repairs, `${t.id} ${p}`).toEqual([]);
      }
    }
  });
});

/** Both ends of what each template can draw, and the middle. */
const samples = DAILY_TEMPLATES.flatMap((t) => [t.range[0], Math.round((t.range[0] + t.range[1]) / 2), t.range[1]].map((p) => [`${t.id} ${p}`, t, p] as const));

describe.each(samples)('template %s', (_name, t, p) => {
  it('is won by its recorded solution, with a score', () => {
    const m = t.mission(p);
    const s = m.solution;
    const r = replay(m, s.levers, s.steps(), s.within, s.look);
    console.log(`${summary(m, r)}; score ${r.status.score}`);
    expect(r.status.state).toBe('won');
    expect(r.status.score).not.toBeNull();
    expect(Number.isFinite(r.status.score!)).toBe(true);
  });
});

describe('best scores', () => {
  it('tolerate a corrupt, foreign or missing value', () => {
    for (const text of ['{', 'null', '[]', '"x"', '{"best":[1]}', '{"best":{"2026-12-05":"9","x":3,"2026-12-06":null}}']) {
      expect(readBests(memory({ [DAILY_KEY]: text }))).toEqual({});
    }
    expect(readBests(memory({}, true))).toEqual({});
    expect(readBests(null)).toEqual({});
  });

  it('keep the best of a day, drop the oldest days, and survive a round trip', () => {
    let b = withScore({}, '2026-12-05', 40);
    b = withScore(b, '2026-12-05', 30);
    expect(b['2026-12-05']).toBe(40);
    b = withScore(b, '2026-12-05', 70);
    expect(b['2026-12-05']).toBe(70);
    for (const key of days(70)) b = withScore(b, key, 1);
    expect(Object.keys(b)).toHaveLength(60);
    expect(b['2026-12-01']).toBeUndefined();
    const store = memory();
    expect(writeBests(store, b)).toBe(true);
    expect(readBests(store)).toEqual(b);
    expect(writeBests(memory({}, true), b)).toBe(false);
  });

  it('share as one plain line with the date and the score', () => {
    const d = dailyFor('2026-12-05');
    const line = shareLine(d, 87);
    expect(line).toContain('5 December 2026');
    expect(line).toContain(d.mission.title);
    expect(line).toContain(d.mission.score!.text(87));
    expect(line).not.toMatch(/https?:|[<>]/);
  });
});
