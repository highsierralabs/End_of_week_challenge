// The ways in to the tour and the missions (plan T14 Rev 2): present only when the build has the panel.
import { describe, expect, it } from 'vitest';
import { type PanelDef } from '../../src/contracts/ui';
import { guidesIn, offerTour } from '../../src/app/guides';
import { EMPTY_LAYOUT } from '../../src/ui/shell/layout';

const panel = (id: string, dock: PanelDef['dock'] = 'left'): PanelDef => ({ id, title: id, dock, component: () => null } as unknown as PanelDef);
const ANSWERED = { hintSeen: true, tourOffered: true };
const FRESH = { hintSeen: true, tourOffered: false };

describe('guidesIn', () => {
  it('gives nothing when the build has neither panel', () => {
    expect(guidesIn([panel('catalog'), panel('editor', 'right')])).toEqual([]);
  });

  it('gives the tour, then the missions, in that order, whatever the registry order', () => {
    const got = guidesIn([panel('missions'), panel('catalog'), panel('tour')]);
    expect(got.map((g) => g.def.id)).toEqual(['tour', 'missions']);
    expect(got.map((g) => g.fallbackIcon)).toEqual(['play', 'target']);
  });
});

describe('offerTour', () => {
  const withTour = [panel('catalog'), panel('tour')];

  it('offers it once the hint is gone, while unanswered', () => {
    expect(offerTour(FRESH, withTour, EMPTY_LAYOUT, false, false)).toBe(true);
  });

  it('never offers it again once answered either way', () => {
    expect(offerTour(ANSWERED, withTour, EMPTY_LAYOUT, false, false)).toBe(false);
  });

  it('waits for the first-visit hint to go', () => {
    expect(offerTour({ hintSeen: false, tourOffered: false }, withTour, EMPTY_LAYOUT, false, false)).toBe(false);
  });

  it('makes no offer without the tour, with a sheet open, or with the tour already open', () => {
    expect(offerTour(FRESH, [panel('catalog')], EMPTY_LAYOUT, false, false)).toBe(false);
    expect(offerTour(FRESH, withTour, EMPTY_LAYOUT, true, true)).toBe(false);
    expect(offerTour(FRESH, withTour, { ...EMPTY_LAYOUT, left: 'tour' }, false, false)).toBe(false);
  });
});
