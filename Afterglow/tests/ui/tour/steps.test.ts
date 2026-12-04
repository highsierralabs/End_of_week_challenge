// The tour's pure rules: the step machine, the first-visit offer, where the callout goes, and the
// steps' own content (short, sentence case, each pointing at a control by role and name).

import { describe, expect, it } from 'vitest';
import { TOUR_STEPS, placeCallout, placePhoneCard, shouldOffer, stepLabel, tourReducer, type TourState } from '../../../src/ui/tour/steps';

describe('tourReducer', () => {
  const at = (index: number): TourState => ({ open: true, index });

  it('starts at the first step and walks forward', () => {
    let s = tourReducer({ open: false }, { type: 'start' });
    expect(s).toEqual(at(0));
    s = tourReducer(s, { type: 'next' });
    expect(s).toEqual(at(1));
  });

  it('finishes when Next is pressed on the last step', () => {
    expect(tourReducer(at(TOUR_STEPS.length - 1), { type: 'next' })).toEqual({ open: false });
  });

  it('Back stays on the first step and goes back otherwise', () => {
    expect(tourReducer(at(0), { type: 'back' })).toEqual(at(0));
    expect(tourReducer(at(3), { type: 'back' })).toEqual(at(2));
  });

  it('Skip ends the tour from any step', () => {
    for (let i = 0; i < TOUR_STEPS.length; i++) expect(tourReducer(at(i), { type: 'skip' })).toEqual({ open: false });
  });

  it('goto clamps to the steps and leaves a closed tour closed', () => {
    expect(tourReducer(at(0), { type: 'goto', index: 99 })).toEqual(at(TOUR_STEPS.length - 1));
    expect(tourReducer(at(2), { type: 'goto', index: -4 })).toEqual(at(0));
    expect(tourReducer({ open: false }, { type: 'goto', index: 2 })).toEqual({ open: false });
  });

  it('Next and Back do nothing to a closed tour, and a tour of no steps never opens', () => {
    expect(tourReducer({ open: false }, { type: 'next' })).toEqual({ open: false });
    expect(tourReducer({ open: false }, { type: 'back' })).toEqual({ open: false });
    expect(tourReducer({ open: false }, { type: 'start' }, 0)).toEqual({ open: false });
  });
});

describe('shouldOffer', () => {
  it('offers once, on a visit that a share link did not open', () => {
    expect(shouldOffer({ offered: false, shared: false })).toBe(true);
    expect(shouldOffer({ offered: true, shared: false })).toBe(false);
    expect(shouldOffer({ offered: false, shared: true })).toBe(false);
    expect(shouldOffer({ offered: true, shared: true })).toBe(false);
  });
});

describe('placeCallout', () => {
  const card = { width: 300, height: 150 };

  it('goes below a control near the top, centred on it and inside the window', () => {
    const p = placeCallout({ left: 20, top: 10, width: 40, height: 40 }, card, 1440, 900);
    expect(p.side).toBe('below');
    expect(p.top).toBe(62);
    expect(p.left).toBe(12);
  });

  it('goes above a control near the bottom', () => {
    const p = placeCallout({ left: 600, top: 820, width: 100, height: 40 }, card, 1440, 900);
    expect(p.side).toBe('above');
    expect(p.top + card.height).toBeLessThanOrEqual(820);
  });

  it('goes beside a control as tall as the window', () => {
    const p = placeCallout({ left: 0, top: 60, width: 600, height: 840 }, card, 1440, 900);
    expect(p.side).toBe('right');
    expect(p.left).toBe(612);
  });

  it('sits over a control that fills the window, never outside it', () => {
    const p = placeCallout({ left: 0, top: 0, width: 1440, height: 900 }, card, 1440, 900);
    expect(p.side).toBe('over');
    expect(p.left).toBeGreaterThanOrEqual(12);
    expect(p.top).toBeGreaterThanOrEqual(12);
    expect(p.left + card.width).toBeLessThanOrEqual(1440 - 12);
    expect(p.top + card.height).toBeLessThanOrEqual(900 - 12);
  });

  it('never leaves the window for a control at its right edge', () => {
    const p = placeCallout({ left: 1400, top: 10, width: 36, height: 36 }, card, 1440, 900);
    expect(p.left + card.width).toBeLessThanOrEqual(1428);
  });
});

describe('placePhoneCard', () => {
  it('sits just above the tab bar when the control is clear of it', () => {
    const p = placePhoneCard({ left: 10, top: 8, width: 44, height: 44 }, 160, 390, 844, 780);
    expect(p.top).toBe(780 - 8 - 160);
    expect(p.left).toBe(8);
  });

  it('moves above a small control the card would cover', () => {
    const p = placePhoneCard({ left: 10, top: 700, width: 120, height: 40 }, 160, 390, 844, 780);
    expect(p.side).toBe('above');
    expect(p.top + 160).toBeLessThanOrEqual(700);
  });

  it('stays at the bottom over a whole view, and with no control at all', () => {
    expect(placePhoneCard({ left: 0, top: 60, width: 390, height: 700 }, 160, 390, 844, 780).top).toBe(612);
    expect(placePhoneCard(null, 160, 390, 844, 780).top).toBe(612);
  });
});

describe('the steps', () => {
  it('are six, with distinct ids and a counter for each', () => {
    expect(TOUR_STEPS.length).toBe(6);
    expect(new Set(TOUR_STEPS.map((s) => s.id)).size).toBe(6);
    expect(stepLabel(0)).toBe('Step 1 of 6');
  });

  it('are short, in sentence case, and each points at a control', () => {
    for (const s of TOUR_STEPS) {
      expect(s.anchor.length).toBeGreaterThan(0);
      expect(s.text.split(/[.!?](\s|$)/).filter((x) => x && x.trim()).length).toBeLessThanOrEqual(2);
      expect(s.text.length).toBeLessThanOrEqual(110);
      expect(s.title[0]).toBe(s.title[0]!.toUpperCase());
      // Sentence case: no capital after the first word of the title.
      expect(s.title.slice(1)).toBe(s.title.slice(1).toLowerCase());
    }
  });

  it('switch the phone to the view each describes, in the order of the bottom tabs', () => {
    expect(TOUR_STEPS.map((s) => s.view)).toEqual(['song', 'song', 'clip', 'clip', 'sound', 'scene']);
  });
});
