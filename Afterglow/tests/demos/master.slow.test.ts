/** Qualifies each released score in one continuous 48 kHz pass. Only the balance check uses solos. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { DEMOS, newSong, STYLES } from '../../src/demos';
import { NOTE_NAMES, type Song } from '../../src/contracts';
import { Engine } from '../../src/dsp/engine';
import { REGISTRY } from '../../src/dsp/registry';
import { excerpt, levels, meteredRender, soloLevels } from '../../src/demos/mixdown';
import { encodeShare } from '../../src/state/codec';

async function qualify(song: Song, style: string) {
  const start = performance.now();
  const sr = 48000;
  const timing = new Engine(sr, REGISTRY);
  timing.handle({ type: 'song', song });
  const { audio, reduction } = meteredRender(song, REGISTRY, 2);
  const master = levels(audio);
  let offset = 0;
  const sections = song.sections.map((s, i) => {
    const next = offset + timing.sectionSamples(i);
    const level = levels(audio, offset, next);
    offset = next;
    return { name: s.name, bars: s.bars, rms: level.rms, activity: song.tracks.map(t => s.clips[t.id] ? 'X' : '.').join('') };
  });
  const high = sections.reduce((loud, s, i) => s.rms > sections[loud]!.rms ? i : loud, 0);
  const loud = sections[high]!;
  const stems = song.tracks.map((track, i) => ({ track, ...soloLevels(excerpt(song, high), REGISTRY, i) }));
  const link = '#s=' + await encodeShare(song);
  const fixed = (n: number) => n.toFixed(2);
  const rows = [
    [song.title, style, song.bpm, NOTE_NAMES[song.key.root] + ' ' + song.key.scale, fixed(offset / sr) + ' s', link.length + ' bytes'].join(' | '),
    'Role / preset / solo RMS / peak (dBFS)',
    ...stems.map(s => [s.track.role, s.track.preset, fixed(s.rms), fixed(s.peak)].join(' | ')),
    'Section / bars / active tracks / RMS (dBFS)',
    ...sections.map(s => [s.name, s.bars, s.activity, fixed(s.rms)].join(' | ')),
    'Master RMS ' + fixed(master.rms) + ', peak ' + fixed(master.peak) + ', reduction ' + fixed(reduction) +
      ', DC ' + master.dc.toExponential(2) + ', elapsed ' + fixed((performance.now() - start) / 1000) + ' s',
  ];
  process.stdout.write(rows.join('\n') + '\n');
  // The song's length is the engine's own figure (Engine.playLength: the fractional end of each
  // section is carried into the next), not the sum of the sections each taken from its own top,
  // which can be a few samples more. The per-section windows above use that sum, so they start
  // within a few samples of the true boundaries: all that a level over seconds of audio needs.
  // (Changed by the orchestrator on 2026-12-03, after the engine's second revision, review
  // finding 26; before it the two were the same number and this line compared the sum.)
  const played = timing.playLength(null);
  assert.equal(played + 2 * sr, audio.left.length);
  assert.ok(offset - played >= 0 && offset - played < song.sections.length, 'section windows drift by ' + (offset - played) + ' samples');
  assert.ok(Number.isFinite(master.rms) && Number.isFinite(master.peak), 'nonfinite master');
  assert.ok(master.rms >= -26 && master.rms <= -9, 'whole-song RMS ' + master.rms);
  assert.ok(master.left > 0.01 && master.right > 0.01);
  assert.ok(master.dc < 0.001, 'DC ' + master.dc);
  assert.ok(master.peak <= -0.3, 'limiter ceiling');
  assert.ok(reduction >= 0 && reduction < 3, 'average master reduction ' + reduction);
  assert.ok(loud.rms >= -20 && loud.rms <= -9, 'loudest section RMS ' + loud.rms);
  assert.ok(sections.every(s => s.rms > -60), 'silent section');
  assert.ok(loud.rms - sections[0]!.rms >= 3, 'intro contrast');
  const db = (role: string) => stems.find(s => s.track.role === role)!.rms;
  assert.ok(Math.abs(db('drums') - db('bass')) <= 6, 'bass versus kit');
  assert.ok(db('lead') <= db('drums') + 3, 'lead versus kit');
  const rms = stems.map(s => s.rms);
  assert.ok(Math.max(...rms) - Math.min(...rms) <= 20, 'solo spread');
}

for (const demo of DEMOS) {
  test('stored master: ' + demo.title, () => qualify(demo.song, demo.style));
}

for (const style of Object.values(STYLES)) {
  test('default new song: ' + style.label, () => qualify(newSong({ seed: 7, style: style.id }), style.id));
}
