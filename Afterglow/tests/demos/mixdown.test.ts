/** A one-bar two-strip rehearsal exercises the opt-in path in under ten seconds of rendered audio. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { composeSong } from '../../src/composer';
import { buildSong } from '../../src/demos';
import { soloLevels } from '../../src/demos/mixdown';
import { REGISTRY } from '../../src/dsp/registry';

test('a measured mix brings the bass within six dB of the kit and keeps the written parts', () => {
  const sketch = composeSong({ style: 'darksynth', seed: 1, bpm: 200, bars: 3 });
  const chorus = sketch.sections.find(s => s.name === 'Chorus')!;
  const duet = { ...sketch, roles: sketch.roles.filter(r => r === 'drums' || r === 'bass'), sections: [chorus] };
  assert.equal(chorus.bars, 1);
  const original = structuredClone(duet);
  const before = buildSong(duet, { seed: 1 });
  const after = buildSong(duet, { seed: 1, automix: true });
  assert.deepEqual(duet, original);
  assert.deepEqual(after.sections, before.sections);
  assert.ok(after.tracks.some((t, i) => t.mix.gain !== before.tracks[i]!.mix.gain));
  assert.ok(Number.isFinite(after.fx['master.gain']));
  const drums = soloLevels(after, REGISTRY, 0);
  const bass = soloLevels(after, REGISTRY, 1);
  assert.ok(Math.abs(drums.rms - bass.rms) <= 6);
});
