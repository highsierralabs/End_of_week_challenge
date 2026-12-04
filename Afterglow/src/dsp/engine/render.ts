// Offline render: a song (or one section looped) to two Float32Arrays, by running a fresh engine
// faster than real time. The export worker calls this, so a WAV is the same engine playing the
// same song from a fresh start (architecture section 4): same messages, same block grid.
//
// Before changing: the length is the engine's own count (Engine.playLength: section lengths in
// samples, each section's fractional end carried into the next), not seconds, so the last bar
// ends on the sample where the engine posts 'ended'. The tail starts there.

import { type DspRegistry, type RenderOptions, type RenderResult, type Song } from '../../contracts';
import { Engine } from './engine';

/** Frames rendered per process call; any size gives the same samples. */
const CHUNK = 4096;
const PROGRESS_STEPS = 50;

export function renderSong(song: Song, registry: DspRegistry, opts: RenderOptions): RenderResult {
  const sampleRate = opts.sampleRate;
  const tail = Math.max(0, Number.isFinite(opts.tail) ? (opts.tail as number) : 4);
  const engine = new Engine(sampleRate, registry);
  engine.handle({ type: 'song', song });

  let body = 0;
  const count = song.sections.length;
  if (opts.section !== undefined && count > 0) {
    const section = Math.min(count - 1, Math.max(0, Math.floor(opts.section)));
    const loops = Math.max(1, Math.floor(opts.loops ?? 1));
    body = engine.playLength(section, loops);
    if (body > 0) engine.playLoops(section, loops);
  } else {
    body = engine.playLength(null);
    if (body > 0) engine.handle({ type: 'play', once: true });
  }

  const total = body + Math.round(tail * sampleRate);
  const left = new Float32Array(total);
  const right = new Float32Array(total);
  const step = Math.max(CHUNK, Math.ceil(total / PROGRESS_STEPS));
  let nextReport = step;
  for (let pos = 0; pos < total; pos += CHUNK) {
    const end = Math.min(total, pos + CHUNK);
    engine.process(left.subarray(pos, end), right.subarray(pos, end));
    engine.drain();
    if (opts.onProgress && end >= nextReport && end < total) {
      opts.onProgress(end / total);
      nextReport += step;
    }
  }
  opts.onProgress?.(1);
  return { sampleRate, left, right };
}
