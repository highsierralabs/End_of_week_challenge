// Tests for the video recording's state machine: the path a recording takes, what each state
// lets happen, and that late or repeated events never move a recording backwards.

import { describe, expect, it } from 'vitest';
import { IDLE, type RecordEvent, type RecordState, isBusy, recordFraction, recordStep } from '../../../src/ui/export/recording';

function run(events: RecordEvent[], from: RecordState = IDLE): RecordState {
  return events.reduce(recordStep, from);
}

describe('recording state machine', () => {
  it('goes from idle to done through each phase', () => {
    let s = recordStep(IDLE, { type: 'start' });
    expect(s.phase).toBe('preparing');
    expect(isBusy(s)).toBe(true);
    s = recordStep(s, { type: 'began', expected: 18 });
    expect(s).toEqual({ phase: 'recording', elapsed: 0, expected: 18 });
    s = recordStep(s, { type: 'tick', elapsed: 9 });
    expect(recordFraction(s)).toBeCloseTo(0.5, 9);
    s = recordStep(s, { type: 'ended' });
    expect(s.phase).toBe('tail');
    s = recordStep(s, { type: 'tick', elapsed: 17 });
    s = recordStep(s, { type: 'stop' });
    expect(s).toEqual({ phase: 'saving', elapsed: 17 });
    s = recordStep(s, { type: 'saved', fileName: 'a.webm', bytes: 1000, seconds: 18 });
    expect(s).toEqual({ phase: 'done', fileName: 'a.webm', bytes: 1000, seconds: 18 });
    expect(isBusy(s)).toBe(false);
    expect(recordFraction(s)).toBe(1);
  });

  it('stops early and saves what was recorded', () => {
    const s = run([{ type: 'start' }, { type: 'began', expected: 30 }, { type: 'tick', elapsed: 4 }, { type: 'stop' }]);
    expect(s).toEqual({ phase: 'saving', elapsed: 4 });
  });

  it('cancels from any working phase before saving, and not after', () => {
    expect(run([{ type: 'start' }, { type: 'cancel' }]).phase).toBe('cancelled');
    expect(run([{ type: 'start' }, { type: 'began', expected: 5 }, { type: 'cancel' }]).phase).toBe('cancelled');
    expect(run([{ type: 'start' }, { type: 'began', expected: 5 }, { type: 'ended' }, { type: 'cancel' }]).phase).toBe('cancelled');
    const saving = run([{ type: 'start' }, { type: 'began', expected: 5 }, { type: 'stop' }]);
    expect(recordStep(saving, { type: 'cancel' })).toBe(saving);
  });

  it('fails only while working, and can start again after', () => {
    const failed = run([{ type: 'start' }, { type: 'began', expected: 5 }, { type: 'fail', message: 'The recording failed.' }]);
    expect(failed).toEqual({ phase: 'failed', message: 'The recording failed.' });
    expect(recordStep(IDLE, { type: 'fail', message: 'x' })).toBe(IDLE);
    expect(recordStep(failed, { type: 'start' }).phase).toBe('preparing');
    expect(recordStep(failed, { type: 'reset' })).toBe(IDLE);
  });

  it('ignores events that do not apply', () => {
    const rec = run([{ type: 'start' }, { type: 'began', expected: 10 }, { type: 'tick', elapsed: 5 }]);
    // A tick that goes back, or is not a number, is dropped.
    expect(recordStep(rec, { type: 'tick', elapsed: 3 })).toBe(rec);
    expect(recordStep(rec, { type: 'tick', elapsed: Number.NaN })).toBe(rec);
    // Starting twice, or resetting while busy, does nothing.
    expect(recordStep(rec, { type: 'start' })).toBe(rec);
    expect(recordStep(rec, { type: 'reset' })).toBe(rec);
    // A second "ended" in the tail, a "began" out of turn, a "saved" before saving.
    const tail = recordStep(rec, { type: 'ended' });
    expect(recordStep(tail, { type: 'ended' })).toBe(tail);
    expect(recordStep(tail, { type: 'began', expected: 1 })).toBe(tail);
    expect(recordStep(tail, { type: 'saved', fileName: 'x', bytes: 1, seconds: 1 })).toBe(tail);
    // Nothing moves a finished recording except start and reset.
    const done = run([{ type: 'stop' }, { type: 'saved', fileName: 'x.webm', bytes: 2, seconds: 3 }], tail);
    for (const e of [{ type: 'ended' }, { type: 'stop' }, { type: 'cancel' }, { type: 'tick', elapsed: 99 }] as RecordEvent[]) {
      expect(recordStep(done, e)).toBe(done);
    }
  });

  it('reports an unknown fraction while preparing or with no expected length', () => {
    expect(recordFraction(recordStep(IDLE, { type: 'start' }))).toBeNull();
    expect(recordFraction(run([{ type: 'start' }, { type: 'began', expected: 0 }]))).toBeNull();
    expect(recordFraction(run([{ type: 'start' }, { type: 'began', expected: 4 }, { type: 'tick', elapsed: 9 }]))).toBe(1);
  });
});
