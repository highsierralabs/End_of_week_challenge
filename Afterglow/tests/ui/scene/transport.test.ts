// Tests for taking the transport from the studio and giving it back (src/ui/scene/transport.ts):
// play mode's whole-song playback lifts the studio's section loop, and the studio's own setting
// is put back afterwards. The host calls are replayed on the real engine, message for message as
// the audio host sends them (`setLoop` is a "loop" message, `play` a "play" message).

import { describe, expect, it } from 'vitest';
import { REGISTRY } from '../../../src/dsp/registry';
import { createEngine } from '../../../src/dsp/engine';
import { addSection, createStorage, createStore, emptySong } from '../../../src/state';
import { type AppLike } from '../../../src/ui/scene/app';
import { playWholeSong, restoreStudioLoop, studioLoop } from '../../../src/ui/scene/transport';

/** A host whose transport calls go straight to an engine, as the audio host's messages do. */
function engineHost(engine: ReturnType<typeof createEngine>) {
  return {
    setLoop(section: number | null) {
      engine.handle({ type: 'loop', section });
    },
    play(section?: number, tick?: number, once?: boolean) {
      const msg: { section?: number; tick?: number; once?: boolean } = {};
      if (section !== undefined) msg.section = section;
      if (tick !== undefined) msg.tick = tick;
      if (once !== undefined) msg.once = once;
      engine.handle({ type: 'play', ...msg });
    },
  };
}

describe('play mode and the studio loop', () => {
  // Review finding B15 (ui-review-b): "Play from the start" started at section 0 while the
  // studio's loop of section 0 was still set, so play mode never left the first section.
  it('play from the start advances beyond a previously looped first section (review B15)', () => {
    const song = emptySong();
    song.bpm = 200;
    song.sections[0]!.bars = 1;
    song.sections.push({ ...song.sections[0]!, id: 'second' });
    const engine = createEngine(48000, REGISTRY);
    engine.handle({ type: 'song', song });
    // The studio had "Loop section" on with the first section selected.
    engine.handle({ type: 'loop', section: 0 });
    // What play mode's play button does.
    playWholeSong(engineHost(engine));
    engine.process(new Float32Array(63000), new Float32Array(63000));
    const visited = new Set(engine.drain().flatMap(f => f.type === 'frame' ? [f.pos.section] : []));
    expect([...visited]).toContain(1);
  });

  it('gives the studio its own loop setting back', () => {
    const store = createStore({ storage: createStorage(), initial: addSection(emptySong()) });
    const calls: (number | null)[] = [];
    const host = { setLoop: (s: number | null) => calls.push(s), play: () => undefined };
    const app = { store, host } as unknown as AppLike;
    try {
      // Loop off: nothing loops.
      expect(studioLoop(app)).toBeNull();
      // Loop on with the second section selected: that section loops again after play mode.
      store.select({ sectionId: store.song.peek().sections[1]!.id });
      store.loopSection.value = true;
      expect(studioLoop(app)).toBe(1);
      playWholeSong(host);
      restoreStudioLoop(app);
      expect(calls).toEqual([null, 1]);
    } finally {
      store.dispose();
    }
  });
});
