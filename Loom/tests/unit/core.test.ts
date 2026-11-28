import { describe, expect, it } from 'vitest';
import { type Draft, drawdown, floats, problems, runs, period, treadlesFor, liftMasks, extendPicks } from '../../src/core/draft';
import { hangs, designHangs } from '../../src/core/fabric';
import { marksIsolated, satinDesign, satinMoves, straight, twillTieup, inOrder, point } from '../../src/core/structures';
import { overshotThreading, doubleCloth, summerAndWinter, blockDoubleWeave } from '../../src/core/blocks';
import { readWif, writeWif } from '../../src/core/wif';
import { LIBRARY } from '../../src/core/library';
import { yarn } from '../../src/core/yarns';

const Y = [yarn('cotton', 'natural'), yarn('cotton', 'indigo')];
function simple(shafts: number, threading: number[], tieup: number[][], treadling: number[][]): Draft {
  return { name: 't', shafts, treadles: tieup.length, threading, tieup, treadling, yarns: Y, warp: threading.map(() => 0), weft: treadling.map(() => 1), epc: 10, ppc: 10 };
}

describe('drawdown', () => {
  it('plain weave is a checkerboard', () => {
    const d = simple(2, straight(2, 6), [[0], [1]], inOrder(2, 4));
    const dd = drawdown(d);
    for (let p = 0; p < 4; p++) for (let e = 0; e < 6; e++) expect(dd[p * 6 + e]).toBe((e + p) % 2 === 0 ? 1 : 0);
  });
  it('a 2/2 twill steps one end per pick', () => {
    const d = simple(4, straight(4, 8), twillTieup(2, 2), inOrder(4, 8));
    const dd = drawdown(d);
    for (let p = 1; p < 8; p++) for (let e = 1; e < 8; e++) expect(dd[p * 8 + e]).toBe(dd[(p - 1) * 8 + e - 1]);
  });
  it('unthreaded ends are never lifted', () => {
    const d = simple(2, [0, -1, 1], [[0, 1]], [[0]]);
    expect([...drawdown(d)]).toEqual([1, 0, 1]);
  });
  it('a liftplan replaces the tie-up', () => {
    const d = { ...simple(2, [0, 1], [[0]], [[0], [0]]), liftplan: [[1], [0, 1]] };
    expect([...liftMasks(d)]).toEqual([2, 3]);
  });
});

describe('floats', () => {
  it('runs wrap cyclically', () => {
    expect(runs([1, 0, 0, 1, 1], true).map((r) => r.length).sort()).toEqual([2, 3]);
    expect(runs([1, 1, 1], true)).toEqual([{ value: 1, start: 0, length: 3 }]);
  });
  it('twill floats are two, satin floats are n - 1', () => {
    expect(floats(simple(4, straight(4, 8), twillTieup(2, 2), inOrder(4, 8)), undefined, true).longest).toBe(2);
    const s5 = LIBRARY.find((e) => e.id === 'satin5')!.make();
    expect(floats(s5, undefined, true).longest).toBe(4);
    const s8 = LIBRARY.find((e) => e.id === 'satin8')!.make();
    expect(floats(s8, undefined, true).longest).toBe(7);
  });
});

describe('satins', () => {
  it('regular satins exist for 5, 7, 8 shafts and not for 4 or 6', () => {
    expect(satinMoves(4)).toEqual([]);
    expect(satinMoves(5)).toEqual([2, 3]);
    expect(satinMoves(6)).toEqual([]);
    expect(satinMoves(7)).toEqual([2, 3, 4, 5]);
    expect(satinMoves(8)).toEqual([3, 5]);
  });
  it('their interlacings never touch', () => {
    for (let n = 5; n <= 16; n++) for (const m of satinMoves(n)) expect(marksIsolated(satinDesign(n, m), n)).toBe(true);
    expect(marksIsolated(satinDesign(6, 1), 6)).toBe(false);
  });
  it('a satin hangs together as an endless fabric', () => {
    for (const m of satinMoves(8)) expect(designHangs(satinDesign(8, m), 8, 8)).toBe(true);
  });
});

describe('hanging together', () => {
  it('plain weave hangs together', () => {
    expect(hangs(simple(2, straight(2, 10), [[0], [1]], inOrder(2, 10))).hangs).toBe(true);
  });
  it('an end on a shaft no treadle lifts falls out', () => {
    const r = hangs(simple(3, straight(3, 9), [[0], [1]], inOrder(2, 10)));
    expect(r.verdict.kind).toBe('loose');
    if (r.verdict.kind === 'loose') expect(r.verdict.looseEnds).toEqual([2, 5, 8]);
  });
  it('double cloth: two shuttles give two cloths, one shuttle a tube or double width', () => {
    const y = { warp: Y[0]!, warp2: Y[1]!, ground: Y[0]!, pattern: Y[1]! };
    const two = hangs(doubleCloth('x', 'two', y, 16, 16));
    const tube = hangs(doubleCloth('x', 'tube', y, 16, 16));
    const width = hangs(doubleCloth('x', 'width', y, 16, 16));
    expect(two.verdict.kind === 'two' && two.verdict.joined).toBe('none');
    expect(tube.verdict.kind === 'two' && tube.verdict.joined).toBe('both');
    expect(width.verdict.kind === 'two' && width.verdict.joined).toBe('left');
    // The top layer is the one on shafts 1 and 3.
    if (two.verdict.kind === 'two') expect(two.verdict.layers[0]!.ends.every((e) => e % 2 === 0)).toBe(true);
  });
  it('block double weave locks the layers together', () => {
    const y = { warp: Y[0]!, warp2: Y[1]!, ground: Y[0]!, pattern: Y[1]! };
    const b = blockDoubleWeave('x', { threading: [0, 1, 0, 1], treadling: [[0], [1], [0]] }, y).draft;
    expect(hangs(b).hangs).toBe(true);
    // ...but a single block is two cloths.
    const one = blockDoubleWeave('x', { threading: [0, 0, 0], treadling: [[0], [0]] }, y).draft;
    expect(hangs(one).verdict.kind).toBe('two');
  });
});

describe('block weaves', () => {
  it('overshot threadings alternate odd and even shafts', () => {
    const th = overshotThreading([0, 1, 2, 3, 2, 1, 0, 3, 1], [4, 2, 6, 4, 2, 2, 8, 3, 5]);
    for (let i = 1; i < th.length; i++) expect((th[i]! + th[i - 1]!) % 2).toBe(1);
  });
  it('summer and winter never floats more than three', () => {
    const d = summerAndWinter('x', { threading: [0, 1, 2, 0, 1, 2], treadling: [[0], [1], [2], [0, 1], [1, 2], [0, 2]] }, { warp: Y[0]!, ground: Y[0]!, pattern: Y[1]! }).draft;
    expect(floats(d).longest).toBeLessThanOrEqual(3);
    expect(problems(d)).toEqual([]);
  });
  it('a liftplan becomes one treadle per distinct lift', () => {
    const t = treadlesFor([[0], [1, 2], [0], [3]])!;
    expect(t.tieup).toEqual([[0], [1, 2], [3]]);
    expect(t.treadling).toEqual([[0], [1], [0], [2]]);
    expect(treadlesFor([[0], [1], [2]], 2)).toBeNull();
  });
});

describe('period', () => {
  it('finds the smallest repeat', () => {
    expect(period(point(4, 24))).toBe(6);
    expect(period([1, 2, 1, 2, 1])).toBe(2);
  });
});

describe('the pattern book', () => {
  it('every draft is sound', () => {
    for (const e of LIBRARY) expect(problems(e.make()), e.id).toEqual([]);
  });
  it('every draft hangs together except the separate double cloths', () => {
    for (const e of LIBRARY) {
      const r = hangs(e.make());
      if (e.id === 'dw-two' || e.id === 'dw-tube' || e.id === 'dw-width') expect(r.verdict.kind, e.id).toBe('two');
      else expect(r.hangs, `${e.id}: ${r.verdict.text}`).toBe(true);
    }
  });
});

describe('WIF', () => {
  it('round-trips every draft in the pattern book', () => {
    for (const e of LIBRARY) {
      const d = e.make();
      const back = readWif(writeWif(d));
      expect(back.threading, e.id).toEqual(d.threading);
      expect([...drawdown(back)], e.id).toEqual([...drawdown(d)]);
      expect(back.warp, e.id).toEqual(d.warp);
      expect(back.weft, e.id).toEqual(d.weft);
      expect(back.yarns.map((y) => y.color), e.id).toEqual(d.yarns.map((y) => y.color));
      expect(back.epc).toBeCloseTo(d.epc, 2);
      expect(back.name).toBe(d.name);
    }
  });
  it('reads a sinking-shed file by flipping the tie-up', () => {
    const text = '[WIF]\nVersion=1.1\n[WEAVING]\nShafts=2\nTreadles=2\nRising Shed=false\n[WARP]\nThreads=2\n[WEFT]\nThreads=2\n[THREADING]\n1=1\n2=2\n[TIEUP]\n1=1\n2=2\n[TREADLING]\n1=1\n2=2\n';
    const d = readWif(text);
    expect(d.tieup).toEqual([[1], [0]]);
  });
  it('refuses a file with no threading', () => {
    expect(() => readWif('[WIF]\nVersion=1.1\n')).toThrow(/threading/);
  });
  it('extends picks round the treadling', () => {
    const d = simple(2, straight(2, 4), [[0], [1]], inOrder(2, 2));
    expect(extendPicks(d, 5).treadling).toEqual([[0], [1], [0], [1], [0]]);
  });
});

describe('historical drafts', () => {
  it('Honeysuckle woven as drawn in gives Atwater\'s printed treadling', async () => {
    const { SOURCES } = await import('../../src/core/historical-data');
    const { asDrawnInTreadling, printedTreadling } = await import('../../src/core/historical');
    const hs = SOURCES.find((s) => s.id === 'atwater-1928-06-honeysuckle')!;
    expect(asDrawnInTreadling(hs)).toEqual(printedTreadling(hs));
  });
  it('every overshot draft read from a book has tabby picks that weave plain', async () => {
    const { HISTORICAL } = await import('../../src/core/historical');
    for (const e of HISTORICAL.filter((x) => x.family === 'Overshot')) {
      const d = e.make();
      const dd = drawdown(d);
      const E = d.threading.length;
      let n = 0;
      d.weft.forEach((y, p) => {
        if (y !== 1) return;
        n++;
        for (let x = 1; x < E; x++) expect(dd[p * E + x], `${e.id} pick ${p}`).not.toBe(dd[p * E + x - 1]);
      });
      expect(n, e.id).toBeGreaterThan(0);
    }
  });
});
describe('review fixes', () => {
  it('refuses a WIF file that threads an end on two shafts', () => {
    const text = '[WIF]\nVersion=1.1\n[WEAVING]\nShafts=2\nTreadles=1\nRising Shed=yes\n[THREADING]\n1=1,2\n[TIEUP]\n1=1\n[TREADLING]\n1=1\n';
    expect(() => readWif(text)).toThrow(/2 shafts at once/);
  });
  it('keeps a semicolon in a text value but strips it after a number', () => {
    const text = '[WIF]\nVersion=1.1\n[TEXT]\nTitle=Plain ; with a semicolon\n[WEAVING]\nShafts=2 ; two\nTreadles=2\nRising Shed=yes ; lifting\n[THREADING]\n1=1\n2=2\n[TIEUP]\n1=1\n2=2\n[TREADLING]\n1=1\n2=2\n';
    const d = readWif(text);
    expect(d.name).toBe('Plain ; with a semicolon');
    expect(d.shafts).toBe(2);
    expect(d.tieup).toEqual([[0], [1]]);
  });
  it('records a thrown pick as thrown, and the draft continues after it', async () => {
    const { Model } = await import('../../src/app/model');
    const m = new Model('twill22');
    m.weave({ mask: 0b1001, yarn: 1, from: 5 });
    expect(m.cloth[0]).toEqual({ mask: 9, yarn: 1, from: 5 });
    expect(m.next).toBe(6);
    m.weave({ mask: 1, from: -1 });
    expect(m.next).toBe(6);
    expect(m.onDraft()).toBe(false);
  });
});
describe('double width, opened out', () => {
  it('unfolds into one cloth twice as wide, plain weave throughout', async () => {
    const { unfoldDoubleWidth } = await import('../../src/core/unfold');
    const d = LIBRARY.find((e) => e.id === 'dw-width')!.make();
    const u = unfoldDoubleWidth(d, hangs(d))!;
    expect(u).not.toBeNull();
    expect(u.threading.length).toBe(d.threading.length);
    expect(u.epc).toBeCloseTo(d.epc / 2);
    expect(hangs(u).hangs).toBe(true);
    expect(floats(u, undefined, false).longest).toBeLessThanOrEqual(2);
    expect(problems({ ...u, shafts: 4 })).toEqual([]);
  });
  it('leaves a tube and two separate cloths alone', async () => {
    const { unfoldDoubleWidth } = await import('../../src/core/unfold');
    for (const id of ['dw-tube', 'dw-two']) {
      const d = LIBRARY.find((e) => e.id === id)!.make();
      expect(unfoldDoubleWidth(d, hangs(d))).toBeNull();
    }
  });
});