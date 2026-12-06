import { describe, expect, it } from 'vitest';
import { nextStep, type GuideState } from '../../src/ui/guide';

const state = (over: Partial<GuideState> = {}): GuideState => ({
  isLab: false, secrets: 0, placed: 0, maxDetectors: 1, running: false, muons: 0, claiming: false,
  finished: false, choose: false, strongest: 0, compact: false, par: 0, spent: 0, weatherUncorrected: false, ...over,
});

describe('the next step', () => {
  it('walks a first-time visitor from placing to counting to reading to answering', () => {
    expect(nextStep(state())).toMatchObject({ step: 1 });
    expect(nextStep(state()).text).toContain('Place a telescope');
    expect(nextStep(state({ placed: 1 }))).toMatchObject({ step: 2 });
    expect(nextStep(state({ placed: 1 })).text).toContain('Count');
    expect(nextStep(state({ placed: 1, muons: 5000, strongest: 6 }))).toMatchObject({ step: 3 });
    expect(nextStep(state({ placed: 1, muons: 5000, strongest: 6, claiming: true }))).toMatchObject({ step: 4 });
  });

  it('speaks of tapping on a phone and clicking on a desktop', () => {
    expect(nextStep(state({ compact: true })).text).toContain('tap');
    expect(nextStep(state()).text).toContain('click');
  });

  it('steers the first count by par: a day when a week would blow it', () => {
    const tight = nextStep(state({ placed: 1, par: 3 }));
    expect(tight.text).toContain('1 day first');
    expect(tight.text).toContain('Par is 3 detector-days');
    expect(nextStep(state({ placed: 1, par: 30 })).text).toContain('1 week');
    // two telescopes spend two detector-days a day
    expect(nextStep(state({ placed: 2, par: 12 })).text).toContain('1 day first');
    expect(nextStep(state({ placed: 1, par: 8, spent: 2 })).text).toContain('1 day first');
  });

  it('counts down to par when nothing stands out, and says when par is spent', () => {
    expect(nextStep(state({ placed: 1, muons: 9, par: 10, spent: 4 })).text).toContain('6 detector-days left to par');
    expect(nextStep(state({ placed: 1, muons: 9, par: 10, spent: 12 })).text).toContain('past par');
  });

  it('says when counting is going on', () => {
    expect(nextStep(state({ placed: 1, running: true })).text).toContain('Counting');
  });

  it('points to a second telescope when one view cannot give a distance', () => {
    const one = nextStep(state({ placed: 1, maxDetectors: 2, muons: 9, strongest: 8 }));
    expect(one.text).toContain('second telescope');
    const two = nextStep(state({ placed: 2, maxDetectors: 2, muons: 9, strongest: 8 }));
    expect(two.text).toContain('Mark where');
  });

  it('suggests more counting when nothing stands out', () => {
    expect(nextStep(state({ placed: 1, muons: 9, strongest: 2 })).text).toContain('Nothing clear');
  });

  it('warns that weather can fake a signal until the pressure correction is on', () => {
    const faked = nextStep(state({ placed: 1, muons: 9, strongest: 9, weatherUncorrected: true }));
    expect(faked.text).toContain('air pressure can fake one');
    expect(nextStep(state({ placed: 1, muons: 9, strongest: 9 })).text).not.toContain('air pressure');
    // nothing to warn about when no signal shows
    expect(nextStep(state({ placed: 1, muons: 9, strongest: 1, weatherUncorrected: true })).text).toContain('Nothing clear');
  });

  it('asks for an answer on a question level', () => {
    expect(nextStep(state({ placed: 1, muons: 9, choose: true })).text).toContain('answer the question');
  });

  it('asks a lab visitor to hide something first, and says when the stone is open', () => {
    expect(nextStep(state({ isLab: true })).text).toContain('Hide something');
    expect(nextStep(state({ isLab: true, secrets: 1 })).text).toContain('Place a telescope');
    expect(nextStep(state({ finished: true, placed: 1 })).text).toContain('open');
  });
});
