/** Verifies the file and fragment formats with full songs, including both limits on share-link expansion. */
import { afterEach, expect, it, vi } from 'vitest';
import { deflateRawSync } from 'node:zlib';
import { TRACK_ROLES, type Song } from '../../src/contracts';
import { decodeShare, encodeShare, packSong, readShareFromHash, shareUrl, songFromFile, songToFile, unpackSong } from '../../src/state/codec';
import { emptySong, newClip, newSection, newTrack } from '../../src/state/factory';
import { createStorage, createStore } from '../../src/state';
import { assertSong, freeze } from './invariants';

function denseSong(): Song {
  const tracks = TRACK_ROLES.map((role, i) => {
    const track = newTrack(role);
    const clips = [0, 1].map(j => ({
      ...newClip(4, 'Variation ' + j), id: 'clip' + i + j,
      notes: Array.from({ length: 128 }, (_, k) => ({
        t: Math.floor(k / 2) * 6, d: 3 + j, p: (k % 2) * 4 + (i % 4) + (i ? 48 : 0), v: 80 + k % 40,
      })),
    }));
    return {
      ...track, id: 'track' + i, name: 'Part ' + i, preset: 'Soft tone', clips,
      mix: { ...track.mix, gain: -10.5, mute: i === 2, solo: i === 4, lowCut: 40, pan: 0.12 },
      arp: { ...track.arp, on: i === 1, rate: 12, octaves: 2, gate: 0.75 },
      params: { 'tone.decay': 0.55, 'voice.gain': -4 },
    };
  });
  const sections = Array.from({ length: 16 }, (_, i) => ({
    ...newSection('Part ' + i, 2), id: 'section' + i,
    clips: Object.fromEntries(tracks.map(t => [t.id, t.clips[i % 2]!.id])),
    chords: [{ at: 0, len: 16, root: i % 12, quality: 'sus4' as const }],
  }));
  return {
    ...emptySong('A dense song'), id: 'dense', seed: 31, bpm: 151.5, swing: 0.25,
    keyLock: false, key: { root: 4, scale: 'dorian' }, tracks, sections,
    viz: { scene: 'scope', palette: 3 }, fx: { 'comp.depth': 0.7 },
  };
}

afterEach(() => vi.unstubAllGlobals());

it.each([['factory', emptySong()], ['dense', denseSong()]] as const)('round-trips the %s song through all formats', async (label, song) => {
  assertSong(freeze(song));
  const packed = packSong(song);
  expect(unpackSong(packed)).toStrictEqual(song);
  const encoded = await encodeShare(song);
  expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
  expect(await decodeShare(encoded)).toStrictEqual(song);
  const url = await shareUrl(song, '/afterglow/#old');
  expect(url).toBe('/afterglow/#s=' + encoded);
  expect(await readShareFromHash(url.slice(url.indexOf('#')))).toStrictEqual(song);
  const file = songToFile(song);
  expect(JSON.parse(file).format).toBe('afterglow-song');
  // Compact: no indentation or line breaks, and exactly the marker followed by the song.
  expect(file).not.toMatch(/[\n\r\t]/);
  expect(file).toBe(JSON.stringify({ format: 'afterglow-song', ...song }));
  expect(songFromFile(file)).toStrictEqual(song);
  // A file saved indented by an earlier version still opens to the same song, also with Windows
  // line endings or tabs, as an editor might leave it.
  const indented = JSON.stringify({ format: 'afterglow-song', ...song }, null, 2);
  expect(indented).toContain('\n  ');
  expect(songFromFile(indented)).toStrictEqual(song);
  expect(songFromFile(indented.replace(/\n/g, '\r\n'))).toStrictEqual(song);
  expect(songFromFile(JSON.stringify({ format: 'afterglow-song', ...song }, null, '\t'))).toStrictEqual(song);
  expect(file.length).toBeLessThan(indented.length);
  if (label === 'dense') {
    console.log('Dense song file: ' + file.length + ' characters compact, ' + indented.length + ' indented');
    console.log('Dense share link (' + url.length + ' characters) ' + url);
  }
});

it('omits factory defaults and flattens the four note fields in contract order', () => {
  const packed = packSong(emptySong()) as Record<string, unknown>;
  expect(packed).not.toHaveProperty('b');
  expect(packed).not.toHaveProperty('k');
  expect(packed).not.toHaveProperty('z');
  expect(packed.t).toEqual(expect.arrayContaining([expect.not.objectContaining({ m: expect.anything() })]));
  const dense = packSong(denseSong()) as { t: { c: { a: number[] }[] }[] };
  expect(dense.t[0]!.c[0]!.a.slice(0, 8)).toEqual([0, 3, 0, 80, 0, 3, 4, 81]);
});

it('rejects corrupt, truncated, noncanonical, and oversized fragments', async () => {
  const encoded = await encodeShare(denseSong());
  for (const bad of ['', 'AA', '!!!', 'A=', 'a/b+', encoded.slice(0, -16), encoded + '\n', 'A'.repeat(200_001)]) {
    expect(await decodeShare(bad)).toBeNull();
  }
  const encodeRaw = (s: string) => deflateRawSync(s).toString('base64url');
  expect(await decodeShare(encodeRaw('{"v":1'))).toBeNull();
  expect(await decodeShare(encodeRaw('{"n":"No arrangement"}'))).toBeNull();
  expect(await decodeShare(encodeRaw('{"v":1,"s":[],"t":[{"c":[{"a":[1,2,3]}]}]}'))).toBeNull();
  expect(unpackSong({ v: 1, s: [], t: [{ c: [{ a: [1, 2, 3] }] }] })).toBeNull();
  const json = JSON.stringify(packSong(emptySong()));
  expect(await decodeShare(encodeRaw(json.padEnd(2_000_001, ' ')))).toBeNull();
  expect(await decodeShare(encodeRaw(json.padEnd(2_000_000, ' ')))).not.toBeNull();
  expect(await readShareFromHash('#other=' + encoded)).toBeNull();
});

it('checks the fragment limit before opening an inflater and handles unavailable compression', async () => {
  const inflater = vi.fn();
  vi.stubGlobal('DecompressionStream', inflater);
  expect(await decodeShare('A'.repeat(200_001))).toBeNull();
  expect(inflater).not.toHaveBeenCalled();
  vi.stubGlobal('DecompressionStream', undefined);
  expect(await decodeShare('AAAA')).toBeNull();
  vi.stubGlobal('CompressionStream', undefined);
  await expect(encodeShare(emptySong())).rejects.toThrow('compression');
});

it('repairs files on import and rejects malformed files', () => {
  expect(songFromFile(JSON.stringify({ ...emptySong(), bpm: 999 } ))!.bpm).toBe(200);
  expect(songFromFile(JSON.stringify({ ...emptySong(), format: 'something-else' }))).toBeNull();
  expect(songFromFile('bad')).toBeNull();
});

it('rejects unrelated documents and keeps the current song intact', () => {
  const original = emptySong('Original');
  const store = createStore({ storage: createStorage(), initial: original });
  try {
    for (const file of [
      { title: 'Meeting notes', paragraphs: ['Review the draft'] },
      { title: 'Reading list', books: [] },
      { title: 'Tracks only', tracks: [] }, { title: 'Sections only', sections: [] },
      { tracks: [], sections: {} }, { tracks: {}, sections: [] },
    ]) {
      const opened = songFromFile(JSON.stringify(file));
      if (opened) store.load(opened, { keepHistory: true });
      expect(opened).toBeNull();
      expect(store.song.peek()).toBe(original);
      expect(store.song.peek().title).toBe('Original');
      expect(store.canUndo.peek()).toBe(false);
    }
    expect(songFromFile('{"format":"afterglow-song","title":"Damaged song"}')?.title).toBe('Damaged song');
    expect(songFromFile(JSON.stringify(original))).toStrictEqual(original);
    expect(songFromFile(songToFile(original))).toStrictEqual(original);
  } finally { store.dispose(); }
});
