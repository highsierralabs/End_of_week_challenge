/** Check the editable score itself. Sharing, repair, and pitch checks exercise the same data a visitor opens. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { composeSong, type StyleId } from '../../src/composer';
import { CLIP_BARS, DRUM_LANES, inScale, secondsPerTick, songTicks, type Song } from '../../src/contracts';
import { buildSong, DEMOS, newSong, STYLES } from '../../src/demos';
import { attackMs } from '../../src/demos/sounds';
import { PRESETS } from '../../src/presets';
import { decodeShare, encodeShare, repairSong } from '../../src/state';
import { briefs } from './arrangements';

function checkScore(song: Song) {
  assert.deepEqual(repairSong(song), song);
  assert.ok(song.tracks.length >= 6 && song.tracks.length <= 8);
  assert.ok(song.sections.length >= 5);
  const length = songTicks(song) * secondsPerTick(song.bpm);
  assert.ok(length >= 90 && length <= 200);
  assert.ok(new Set(song.sections.map(s => Object.keys(s.clips).sort().join())).size >= 2);
  for (const t of song.tracks) {
    const preset = PRESETS.find(p => p.name === t.preset)!;
    assert.equal(t.kind, preset.kind);
    assert.deepEqual(t.params, preset.params);
    const assignments = new Set(song.sections.map(s => s.clips[t.id]).filter(Boolean));
    assert.deepEqual(assignments, new Set(t.clips.map(c => c.id)));
    assert.ok(t.clips.length > 0);
    const notes = t.clips.flatMap(c => c.notes);
    assert.ok(t.clips.every(c => c.notes.length && CLIP_BARS.some(b => b === c.bars)));
    if (t.role === 'drums') {
      assert.ok(notes.every(n => n.p >= 0 && n.p < DRUM_LANES.length));
      for (const s of song.sections.filter(s => s.name === 'Chorus')) {
        const clip = t.clips.find(c => c.id === s.clips[t.id])!;
        for (let bar = 0; bar < clip.bars; bar++) {
          assert.ok(clip.notes.some(n => n.t === bar * 96 && n.p === 0 && n.v >= 110));
        }
      }
    } else {
      const range = t.role === 'bass' ? [28, 52] : t.role === 'lead' ? [60, 88] :
        t.role === 'pad' ? [50, 83] : [52, 76];
      assert.ok(notes.every(n => inScale(n.p, song.key.root, song.key.scale) && n.p >= range[0]! && n.p <= range[1]!),
        t.role + ' register or key');
      const d = notes.map(n => n.d).sort((a, b) => a - b);
      const median = (d[Math.floor(d.length / 2)]! + d[Math.floor((d.length - 1) / 2)]!) / 2;
      const duration = (t.arp.on ? Math.min(median, t.arp.rate * t.arp.gate) : median) * secondsPerTick(song.bpm) * 1000;
      assert.ok(attackMs[preset.id]! < duration, t.preset + ' attack exceeds articulation');
    }
    if (t.role === 'chords' || t.role === 'pad') assert.ok(t.mix.chorus > 0);
  }
}

test('the catalog covers each style, six keys and tempos, and the three instrument families', () => {
  assert.ok(DEMOS.length >= 6);
  for (const values of [DEMOS.map(d => d.id), DEMOS.map(d => d.title), DEMOS.map(d => d.bpm),
    DEMOS.map(d => JSON.stringify(d.song.key))]) assert.equal(new Set<number | string>(values).size, DEMOS.length);
  assert.deepEqual(new Set(DEMOS.map(d => d.style)), new Set(Object.keys(STYLES)));
  assert.deepEqual(new Set(DEMOS.flatMap(d => d.song.tracks.map(t => t.kind))), new Set(['drums', 'sub', 'fm']));
  assert.ok(DEMOS.some(d => d.song.swing > 0.1));
  assert.ok(DEMOS.some(d => d.song.tracks.some(t => t.arp.on)));
  const song = DEMOS[0]!.song, lead = song.tracks.find(t => t.role === 'lead')!;
  const intro = lead.clips.find(c => c.id === song.sections[0]!.clips[lead.id])!;
  const verse = lead.clips.find(c => c.id === song.sections[1]!.clips[lead.id])!;
  assert.ok(intro.notes.length >= 3 && intro.notes[0]!.t * secondsPerTick(song.bpm) < 20);
  assert.deepEqual(intro.notes, verse.notes.filter(n => n.t >= intro.notes[0]!.t && n.t < intro.bars * 96));
});

for (const demo of DEMOS) {
  test(demo.title + ' keeps its edited score through storage, repair and sharing', async () => {
    const song = demo.song;
    checkScore(song);
    assert.ok(songTicks(song) * secondsPerTick(song.bpm) <= 180);
    const brief = briefs.find(b => b.id === demo.id)!;
    // The demos are stored songs, written once from the first composer and the editorial briefs
    // and then mixed. They no longer equal what `score(brief)` gives: the composer's second
    // revision writes different parts from the same seeds, and the demos were deliberately not
    // rewritten with it. So the stored song is what is checked here, not its regeneration.
    assert.equal(song.title, demo.title);
    assert.equal(song.bpm, demo.bpm);
    assert.equal(demo.blurb, brief.blurb);
    const link = await encodeShare(song);
    console.log(demo.title + ' share fragment: ' + (3 + link.length) + ' bytes');
    assert.ok(3 + link.length < 12000);
    assert.deepEqual(await decodeShare(link), song);
  });
}

for (const style of Object.keys(STYLES) as StyleId[]) {
  test(style + ' builds ten reproducible, distinct, playable scores', async () => {
    const melodies = new Set<string>();
    for (let seed = 0; seed < 10; seed++) {
      const song = newSong({ seed, style });
      checkScore(song);
      assert.ok(3 + (await encodeShare(song)).length < 12000);
      assert.deepEqual(newSong({ seed, style }), song);
      melodies.add(JSON.stringify(song.tracks.find(t => t.role === 'lead')!.clips.map(c => c.notes)));
    }
    assert.equal(melodies.size, 10);
  });
}

test('the builder preserves exact repeated periods, trailing rests and shared clips', () => {
  const sketch = composeSong({ seed: 10, style: 'outrun', bars: 16 });
  const original = { t: 0, p: 69, v: 99, d: 12 };
  const a = [original, { ...original, t: 96 }];
  const b = [original];
  const sections = [a, b, a].map(notes =>
    ({ ...sketch.sections[0]!, bars: 2, parts: { lead: notes } }));
  const song = buildSong({ ...sketch, roles: ['lead'], sections });
  const t = song.tracks[0]!;
  assert.deepEqual(t.clips.map(c => c.bars), [1, 2]);
  assert.equal(song.sections[0]!.clips[t.id], song.sections[2]!.clips[t.id]);
  assert.notEqual(t.clips[0]!.notes[0], original);
});

test('explicit tempo and key reach the finished song', () => {
  const key = { root: 3, scale: 'harmonicMinor' as const };
  const song = newSong({ seed: 83, style: 'arcade', bpm: 142, key });
  assert.deepEqual(song.key, key);
  assert.equal(song.bpm, 142);
});
