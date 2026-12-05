// Rev 6 (visitor QA): the wait a throw's warp advice is computed from, and the "Keep throwing"
// switch's hint, which must describe the state the switch shows.
import { describe, expect, it } from 'vitest';
import { approachTime, type Prediction } from '../../src/interact/predict';
import { repeatHint } from '../../src/interact/throw/palette';

const prediction = (markers: Prediction['markers']): Prediction => ({
  refId: 'hole', points: new Float64Array(0), times: new Float64Array(0), count: 0, end: 'time', markers,
  periapsis: null, closest: 0, span: 0, steps: 0, counted: [],
});

describe('approachTime', () => {
  it('is the time of the first marker on the path', () => {
    expect(approachTime(prediction([
      { kind: 'periapsis', pos: [0, 0, 0], t: 40, bodyId: 'hole', distance: 1 },
      { kind: 'tidal', pos: [0, 0, 0], t: 25, bodyId: 'hole', distance: 2 },
    ]))).toBe(25);
  });

  it('is unknown for a path with no approach on it', () => {
    expect(approachTime(prediction([]))).toBeNull();
  });
});

describe('the Keep throwing hint', () => {
  it('says what the switch does in the state it shows', () => {
    expect(repeatHint(true)).toMatch(/^On:/);
    expect(repeatHint(false)).toMatch(/^Off:/);
  });
});
