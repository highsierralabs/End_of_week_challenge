/**
 * Measure each new song in one continuous playback. Preset envelopes, ducking
 * and effect tails all contribute to the contrast heard at section boundaries.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { STYLES } from '../../src/composer';
import { newSong } from '../../src/demos/build';
import { levels } from '../../src/demos/mixdown';
import { Engine, renderSong } from '../../src/dsp/engine';
import { REGISTRY } from '../../src/dsp/registry';

for (const { id: style } of Object.values(STYLES)) {
  test(style + ' intros leave at least 3 dB for the ensemble', () => {
    let minimum = Infinity, closestSeed = 0;
    // Seeds 1 through 10 include the default and all three entrances for each style.
    for (let seed = 1; seed <= 10; seed++) {
      const song = newSong({ style, seed });
      const audio = renderSong(song, REGISTRY, { sampleRate: 48000, tail: 0 });
      const timing = new Engine(audio.sampleRate, REGISTRY);
      timing.handle({ type: 'song', song });
      let offset = 0;
      const sectionRms = song.sections.map((_, i) => {
        // Match the mastering test's windows, trimming rounding drift at the end of playback.
        const end = Math.min(offset + timing.sectionSamples(i), audio.left.length);
        const { rms } = levels(audio, offset, end);
        offset = end;
        return rms;
      });
      const contrast = Math.max(...sectionRms) - sectionRms[0]!;
      assert.ok(Number.isFinite(contrast) && contrast >= 3, `${style} seed ${seed}: ${contrast.toFixed(2)} dB`);
      if (contrast < minimum) {
        minimum = contrast;
        closestSeed = seed;
      }
    }
    process.stdout.write(`${style}: 10/10 passed, minimum ${minimum.toFixed(2)} dB at seed ${closestSeed}\n`);
  });
}
