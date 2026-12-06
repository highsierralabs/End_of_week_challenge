import { describe, expect, it } from 'vitest';
import { nextStep, type GuideState } from '../../src/ui/guide';

const state = (over: Partial<GuideState> = {}): GuideState => ({
  isLab: false, secrets: 0, placed: 0, maxDetectors: 1, running: false, muons: 0, claiming: false,
  finished: false, choose: false, strongest: 0, compact: false, ...over,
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

  it('asks for an answer on a question level', () => {
    expect(nextStep(state({ placed: 1, muons: 9, choose: true })).text).toContain('answer the question');
  });

  it('asks a lab visitor to hide something first, and says when the stone is open', () => {
    expect(nextStep(state({ isLab: true })).text).toContain('Hide something');
    expect(nextStep(state({ isLab: true, secrets: 1 })).text).toContain('Place a telescope');
    expect(nextStep(state({ finished: true, placed: 1 })).text).toContain('open');
  });
});
