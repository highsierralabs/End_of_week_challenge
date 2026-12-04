// Regression from the independent engine review (finding 26): section boundaries carry their
// fractional sample into the next section, so loops stay on the tempo grid however long they run.
// The reviewer's demonstration renders 14 s at 44.1 kHz (eight one-bar loops at 137 bpm). That is
// above the "about ten seconds" this suite allows a file; it is kept whole and alone in this file
// because its logging instruments make it take tens of milliseconds, and a shorter run would need
// a weaker assertion (the drift reaches 4 samples only after eight bars).

import { describe, expect, it } from 'vitest';
import { type Note, songTicks } from '../../../src/contracts';
import { Engine, renderSong } from '../../../src/dsp/engine';
import { clip, note, run, section, song, testKit, track } from './helpers';

function part(notes: Note[]) {
  return song([track('lead', 'drums', [clip('c', 1, notes)])], [section('verse', 1, { lead: 'c' })]);
}

describe('engine review: tempo grid', () => {
  it('finding 26: loop downbeats stay on an absolute fractional-sample tempo grid', () => {
    const rate = 44100;
    const bpm = 137;
    const s = { ...part([note(0, 1, 0)]), bpm };
    const kit = testKit();
    const e = new Engine(rate, kit.registry);
    e.handle({ type: 'song', song: s });
    e.handle({ type: 'play' });
    const bar = (240 * rate) / bpm;
    run(e, Math.ceil(8 * bar) + 128, 4096);
    expect(kit.instruments[0]!.ons()[8]!.at).toBe(Math.ceil(8 * bar));
  });

  it('finding 26: an export lasts the song on that same grid, and ends where the engine posts ended', () => {
    // Not the reviewer's: the render length uses the same cumulative count as the transport.
    const rate = 44100;
    const bpm = 137;
    const s = song([track('d', 'drums', [clip('c', 1, [note(0, 1, 1)])])], [section('a', 1, { d: 'c' }), section('b', 2, { d: 'c' }), section('c', 1, { d: 'c' })], { bpm });
    const spt = (rate * 60) / (bpm * 24);
    const out = renderSong(s, testKit().registry, { sampleRate: rate, tail: 0 });
    expect(out.left.length).toBe(Math.ceil(songTicks(s) * spt - 1e-7));
    const kit = testKit();
    const e = new Engine(rate, kit.registry);
    e.handle({ type: 'song', song: s });
    e.handle({ type: 'play', once: true });
    const { messages } = run(e, out.left.length + 128);
    expect(messages.filter((m) => m.type === 'ended').length).toBe(1);
    // The transport stops (allNotesOff) on the sample the render ends on.
    expect(kit.instruments[0]!.events.find((x) => x.kind === 'allOff')!.at).toBe(out.left.length);
  });
});
