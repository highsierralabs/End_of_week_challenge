// Dev page for the audio host (plan T07): Start, play and stop, a section loop, a level meter, the
// position, a scope drawn from vizFrame() (spectrum and waveform), a WAV render and a 5 s video
// (recorded from the host's aligned output stream), all on a small hard-coded song played through
// whatever src/dsp/registry.ts holds.
// The browser checks in shots/ drive it through `window.__audio`, whose functions measure what the
// plan's checks ask for and return plain numbers.
//
// Before changing: this page is served by the dev server only and never built for release.

import { browserEnv } from '../src/audio/browser';
import { canRecordVideo, createAudioHost, createHost, decodeWav, decodeWavHeader, fileNameFor, recordVideo, saveBlob } from '../src/audio';
import { type Position, type Song } from '../src/contracts';
import { renderSong } from '../src/dsp/engine';
import { REGISTRY } from '../src/dsp/registry';
import { testSong } from '../tests/audio/fixtures';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
// `?latency=playback` (or a number of seconds) asks for a larger output latency, to see how the
// recorded streams line up with the picture when the speakers are further behind the render.
const latencyHint = new URLSearchParams(location.search).get('latency');
const host = latencyHint
  ? createHost({
      ...browserEnv(),
      createContext: () => new AudioContext({ latencyHint: Number.isFinite(Number(latencyHint)) ? Number(latencyHint) : (latencyHint as AudioContextLatencyCategory) }),
    })
  : createAudioHost();
const song = testSong();
host.setSong(song);

const startBtn = $<HTMLButtonElement>('start');
const playBtn = $<HTMLButtonElement>('play');
const loopBtn = $<HTMLButtonElement>('loop');
const wavBtn = $<HTMLButtonElement>('wav');
const videoBtn = $<HTMLButtonElement>('video');
const stateEl = $('state');
const posEl = $('pos');
const meter = $('meter');
const meterBar = meter.firstElementChild as HTMLElement;
const out = $('out');
const canvas = $<HTMLCanvasElement>('scope');
const g = canvas.getContext('2d')!;
const errors: string[] = [];
window.addEventListener('error', (e) => errors.push(String(e.message)));
window.addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)));

const say = (text: string): void => {
  out.textContent = text;
};

function showState(): void {
  stateEl.textContent = host.error ? `${host.state}: ${host.error}` : `${host.state} (context ${host.contextState}, ${host.sampleRate} Hz)`;
  const running = host.state === 'running';
  playBtn.disabled = !running;
  loopBtn.disabled = !running;
  videoBtn.disabled = !running || !canRecordVideo();
}
host.onState(showState);
showState();

let playing = false;
let looping = false;
host.onFrame((f) => {
  if (f.pos.playing !== playing) {
    playing = f.pos.playing;
    playBtn.textContent = playing ? 'Stop' : 'Play';
  }
});

startBtn.addEventListener('click', () => void host.start());
playBtn.addEventListener('click', () => (playing ? host.stop() : host.play(host.position().section)));
loopBtn.addEventListener('click', () => {
  looping = !looping;
  loopBtn.setAttribute('aria-pressed', String(looping));
  host.setLoop(looping ? host.position().section : null);
});
wavBtn.addEventListener('click', async () => {
  say('Rendering...');
  const t0 = performance.now();
  const blob = await host.renderWav(song, { onProgress: (f) => say(`Rendering ${Math.round(f * 100)}%`) });
  say(`Rendered ${(blob.size / 1024).toFixed(0)} kB in ${(performance.now() - t0).toFixed(0)} ms.`);
  saveBlob(blob, fileNameFor(song.title, 'wav'));
});
videoBtn.addEventListener('click', async () => {
  // The aligned stream: the canvas shows what is heard, so the sound is held back to match it.
  const rec = recordVideo({ canvas, audio: host.alignedOutputStream(), onProgress: (s) => say(`Recording ${s.toFixed(1)} s`) });
  await new Promise((r) => setTimeout(r, 5000));
  const blob = await rec.stop();
  say(`Recorded ${(blob.size / 1024).toFixed(0)} kB of ${rec.mimeType}.`);
  saveBlob(blob, fileNameFor(song.title, rec.mimeType.includes('mp4') ? 'mp4' : 'webm'));
});

// ------------------------------------------------------------------ drawing

function draw(): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(canvas.clientWidth * dpr);
  const h = Math.round(canvas.clientHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const f = host.vizFrame();
  const p = host.positionNow();
  g.fillStyle = '#05030a';
  g.fillRect(0, 0, w, h);
  const bands = f.spectrum.length;
  const bw = w / bands;
  g.fillStyle = '#7a3cff';
  for (let k = 0; k < bands; k++) {
    const v = f.spectrum[k]!;
    g.fillRect(k * bw + 1, h - v * h, bw - 2, v * h);
  }
  g.strokeStyle = '#ff5fc8';
  g.lineWidth = 2 * dpr;
  g.beginPath();
  for (let i = 0; i < f.wave.length; i++) {
    const x = (i / (f.wave.length - 1)) * w;
    const y = h / 2 - f.wave[i]! * (h / 2) * 0.9;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.stroke();
  // Kick flash and the playhead through the song.
  g.fillStyle = `rgba(255, 95, 200, ${0.35 * f.kick})`;
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#7fd8ff';
  g.fillRect(f.progress * w - dpr, 0, 2 * dpr, h);
  meterBar.style.width = `${Math.round(f.level * 100)}%`;
  meter.setAttribute('aria-valuenow', f.level.toFixed(2));
  const bar = Math.floor(p.tick / 96) + 1;
  const beat = Math.floor((p.tick % 96) / 24) + 1;
  posEl.textContent = `section ${p.section + 1}, bar ${bar}.${beat}, tick ${p.tick.toFixed(1)}`;
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);

// ------------------------------------------------------------------ checks (window.__audio)

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const TPS = (song.bpm * 24) / 60;
const SONG_TICKS = 288;

interface PlayoutStats {
  fallbackFramesEvents?: number;
  fallbackDuration?: number;
  totalDuration?: number;
  underrunEvents?: number;
  underrunDuration?: number;
}
const playout = (): PlayoutStats | null => {
  const s = (host.context as unknown as { playoutStats?: PlayoutStats } | null)?.playoutStats;
  return s ? { fallbackFramesEvents: s.fallbackFramesEvents, fallbackDuration: s.fallbackDuration, totalDuration: s.totalDuration, underrunEvents: s.underrunEvents, underrunDuration: s.underrunDuration } : null;
};

/** Play for `seconds` and measure frames, the position and the level. */
async function measurePlay(seconds: number) {
  const ctx = host.context!;
  const stamps: number[] = [];
  const songAt: number[] = [];
  const arrivals: number[] = [];
  let unwrap = 0;
  let lastFrameTick = -1;
  const off = host.onFrame((f) => {
    if (!f.pos.playing) return;
    if (lastFrameTick >= 0 && f.pos.songTick < lastFrameTick - 100) unwrap += SONG_TICKS;
    lastFrameTick = f.pos.songTick;
    stamps.push(host.diagnostics().lastFrameAt);
    arrivals.push(performance.now() / 1000);
    songAt.push((f.pos.songTick + unwrap) / TPS);
  });
  const before = playout();
  const perf0 = performance.now();
  const ctx0 = ctx.currentTime;
  host.play(0);
  let backwards = 0;
  let maxBack = 0;
  let steps = 0;
  let stepSum = 0;
  let maxStep = 0;
  let last: Position | null = null;
  let posUnwrap = 0;
  let levelSum = 0;
  let levelN = 0;
  let levelMin = 1;
  const t0 = performance.now();
  await new Promise<void>((resolve) => {
    const tick = (): void => {
      const p = host.positionNow();
      const f = host.vizFrame();
      if (p.playing && last && last.playing) {
        let d = p.songTick - last.songTick;
        if (d < -100) {
          posUnwrap += SONG_TICKS;
          d += SONG_TICKS;
        }
        if (d < 0) {
          backwards++;
          maxBack = Math.max(maxBack, -d);
        }
        steps++;
        stepSum += d;
        maxStep = Math.max(maxStep, d);
      }
      if (performance.now() - t0 > 1000) {
        levelSum += f.level;
        levelN++;
        levelMin = Math.min(levelMin, f.level);
      }
      last = p;
      if (performance.now() - t0 < seconds * 1000) requestAnimationFrame(tick);
      else resolve();
    };
    requestAnimationFrame(tick);
  });
  const perfElapsed = (performance.now() - perf0) / 1000;
  const ctxElapsed = ctx.currentTime - ctx0;
  const after = playout();
  host.stop();
  off();
  // Frame cadence from the audio stamps, and the engine's song time against the audio clock.
  const gaps: number[] = [];
  for (let i = 1; i < stamps.length; i++) gaps.push(Math.round((stamps[i]! - stamps[i - 1]!) * ctx.sampleRate));
  const offsets = songAt.map((s, i) => s - stamps[i]!);
  const offMin = Math.min(...offsets);
  const offMax = Math.max(...offsets);
  const late = gaps.filter((gp) => gp > 1024 + 128).length;
  // When each frame reached the page against when its audio was rendered: a worklet that falls
  // behind, or a busy main thread, shows up as frames arriving late.
  const delays = arrivals.map((a, i) => a - stamps[i]!);
  const dMin = Math.min(...delays);
  const arrivalLateMs = delays.map((d) => (d - dMin) * 1000);
  return {
    seconds,
    frames: stamps.length,
    framesPerSecond: stamps.length / ctxElapsed,
    frameGapSamples: { min: Math.min(...gaps), max: Math.max(...gaps), overOneFrame: late },
    engineVsClockDriftMs: (offMax - offMin) * 1000,
    arrival: { maxLateMs: Math.max(...arrivalLateMs), over20ms: arrivalLateMs.filter((d) => d > 20).length, over50ms: arrivalLateMs.filter((d) => d > 50).length },
    contextVsWallDriftMs: (perfElapsed - ctxElapsed) * 1000,
    playout: { before, after },
    positionNow: { samples: steps, backwards, maxBackTicks: maxBack, meanStepTicks: stepSum / Math.max(1, steps), maxStepTicks: maxStep, unwrapped: posUnwrap },
    level: { mean: levelSum / Math.max(1, levelN), min: levelMin },
  };
}

/** The level `ms` after a stop (tails included). */
async function levelAfterStop(ms: number) {
  host.stop();
  await sleep(ms);
  let max = 0;
  for (let i = 0; i < 10; i++) {
    max = Math.max(max, host.vizFrame().level);
    await sleep(20);
  }
  return { msAfterStop: ms, maxLevel: max, playing: host.position().playing };
}

/** Render a song of `repeat` A/B pairs (20 pairs = 2 minutes) and check the WAV. */
async function renderCheck(repeat: number, compare: boolean) {
  const s = testSong({ repeat });
  const t0 = performance.now();
  let progressCalls = 0;
  const blob = await host.renderWav(s, { onProgress: () => progressCalls++ });
  const ms = performance.now() - t0;
  const buf = await blob.arrayBuffer();
  const h = decodeWavHeader(buf);
  const wav = decodeWav(buf);
  let peak = 0;
  for (let i = 0; i < wav.left.length; i++) peak = Math.max(peak, Math.abs(wav.left[i]!), Math.abs(wav.right[i]!));
  const songSeconds = (repeat * 3 * 96) / TPS;
  const result: Record<string, unknown> = {
    type: blob.type,
    bytes: blob.size,
    ms,
    progressCalls,
    header: h,
    songSeconds,
    expectedFrames: Math.ceil(songSeconds * 48000) + 4 * 48000,
    peak,
  };
  if (compare) {
    // The same song through the same engine on the main thread: the WAV must be these samples.
    const ref = renderSong(s, REGISTRY, { sampleRate: 48000 });
    let maxErr = 0;
    for (let i = 0; i < ref.left.length; i++) {
      maxErr = Math.max(maxErr, Math.abs(wav.left[i]! - Math.max(-1, Math.min(1, ref.left[i]!))), Math.abs(wav.right[i]! - Math.max(-1, Math.min(1, ref.right[i]!))));
    }
    result.referenceFrames = ref.left.length;
    result.maxErrorLsb = maxErr * 32767;
  }
  return result;
}

/** Cancel a long render partway. */
async function cancelCheck() {
  const ac = new AbortController();
  const p = host.renderWav(testSong({ repeat: 40 }), { signal: ac.signal });
  await sleep(200);
  ac.abort();
  try {
    await p;
    return { canceled: false };
  } catch (e) {
    return { canceled: true, name: (e as Error).name };
  }
}

/** Record `seconds` of video while playing and inspect the file; stop is called twice. */
async function recordCheck(seconds: number, which: 'aligned' | 'raw' = 'aligned') {
  host.play(0);
  const rec = recordVideo({ canvas, audio: which === 'aligned' ? host.alignedOutputStream() : host.outputStream(), fps: 30 });
  await sleep(seconds * 1000);
  const first = rec.stop();
  const second = rec.stop();
  const blob = await first;
  const again = await second;
  const third = await rec.stop();
  const stopTwice = { samePromise: first === second, sameBlob: blob === again && blob === third };
  host.stop();
  const url = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = false;
  video.volume = 0;
  video.playsInline = true;
  video.src = url;
  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error(`video error ${video.error?.code}`));
  });
  let duration = video.duration;
  if (!Number.isFinite(duration)) {
    // MediaRecorder WebM has no duration in its header; seeking far makes the element find it.
    await new Promise<void>((resolve) => {
      video.ondurationchange = () => {
        if (Number.isFinite(video.duration)) resolve();
      };
      video.currentTime = 1e7;
      setTimeout(resolve, 3000);
    });
    duration = video.duration;
    video.currentTime = 0;
  }
  const width = video.videoWidth;
  const height = video.videoHeight;
  // Audio: let the element decode a moment of it, and decode the whole track with Web Audio.
  let audioBytes = -1;
  try {
    await video.play();
    await sleep(700);
    video.pause();
    audioBytes = (video as unknown as { webkitAudioDecodedByteCount?: number }).webkitAudioDecodedByteCount ?? -1;
  } catch (e) {
    errors.push(`video play: ${String(e)}`);
  }
  let decoded: { duration: number; channels: number; peak: number } | string;
  try {
    const ab = await host.context!.decodeAudioData(await blob.arrayBuffer());
    let peak = 0;
    for (let c = 0; c < ab.numberOfChannels; c++) for (const v of ab.getChannelData(c)) peak = Math.max(peak, Math.abs(v));
    decoded = { duration: ab.duration, channels: ab.numberOfChannels, peak };
  } catch (e) {
    decoded = `decodeAudioData failed: ${String(e)}`;
  }
  URL.revokeObjectURL(url);
  return { which, outputDelay: host.outputDelay, mimeType: rec.mimeType, blobType: blob.type, bytes: blob.size, width, height, duration, audioBytes, decoded, stopTwice };
}

/** The dev song with only its kick, dry: one clean onset every beat for the alignment check. */
function kickSong(): Song {
  const s = testSong();
  const drums = s.tracks[0]!;
  const clip = drums.clips[0]!;
  return {
    ...s,
    id: 'song-kick',
    tracks: [{ ...drums, mix: { ...drums.mix, delay: 0, reverb: 0, chorus: 0 }, clips: [{ ...clip, notes: clip.notes.filter((n) => n.p === 0) }] }],
    sections: s.sections.map((sec) => ({ ...sec, clips: { 'trk-drums': 'clp-beat' } })),
  };
}

/**
 * How far the picture and the sound of a recording are apart. A small canvas is painted white
 * whenever vizFrame().kick is above 0.5 and recorded with the chosen stream while a kick-only song
 * plays; then the file's sound is decoded for kick onsets, its picture is played back frame by
 * frame for the first white frame of each flash, and each flash is paired with the nearest onset.
 * Positive offsets: the picture is late. The engine reports a note in the frame after it (frames
 * are 1024 samples) and the canvas changes only at a paint, so even a perfect stream shows the
 * flash 0 to about 40 ms after the sound. decodeAudioData ignores where the file's audio track
 * starts (20 to 120 ms after the picture in Chromium's files), so these offsets carry that error.
 * With `keep` the file comes back too: decode it with its timestamps (ffmpeg's
 * aresample=async=1:first_pts=0) for the offsets a player shows.
 */
async function alignCheck(seconds: number, which: 'aligned' | 'raw', keep = false) {
  const ctx = host.context!;
  const flash = document.createElement('canvas');
  flash.width = 64;
  flash.height = 64;
  flash.style.cssText = 'width:32px;height:32px';
  document.body.appendChild(flash);
  const fg = flash.getContext('2d')!;
  let drawing = true;
  const paint = (): void => {
    if (!drawing) return;
    fg.fillStyle = host.vizFrame().kick > 0.5 ? '#ffffff' : '#000000';
    fg.fillRect(0, 0, 64, 64);
    requestAnimationFrame(paint);
  };
  requestAnimationFrame(paint);
  host.stop();
  host.setSong(kickSong());
  await sleep(400);
  const audio = which === 'aligned' ? host.alignedOutputStream() : host.outputStream();
  const rec = recordVideo({ canvas: flash, audio, fps: 60 });
  await sleep(300);
  host.play(0);
  await sleep(seconds * 1000);
  host.stop();
  await sleep(300);
  const blob = await rec.stop();
  drawing = false;
  host.setSong(song);

  const ab = await ctx.decodeAudioData(await blob.arrayBuffer());
  const ch = ab.getChannelData(0);
  let peak = 0;
  for (const v of ch) peak = Math.max(peak, Math.abs(v));
  const onsets: number[] = [];
  let last = -1;
  for (let i = 0; i < ch.length; i++) {
    const t = i / ab.sampleRate;
    if (Math.abs(ch[i]!) > 0.3 * peak && (last < 0 || t - last > 0.25)) {
      onsets.push(t);
      last = t;
    }
  }

  const url = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.src = url;
  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error(`video error ${video.error?.code}`));
  });
  const reader = document.createElement('canvas');
  reader.width = 8;
  reader.height = 8;
  const rg = reader.getContext('2d', { willReadFrequently: true })!;
  const flashes: number[] = [];
  let frames = 0;
  let wasWhite = false;
  type FrameCb = (now: number, meta: { mediaTime: number }) => void;
  const rvfc = video as unknown as { requestVideoFrameCallback(cb: FrameCb): number };
  await new Promise<void>((resolve) => {
    const step: FrameCb = (_now, meta) => {
      frames++;
      rg.drawImage(video, 0, 0, 8, 8);
      const white = rg.getImageData(4, 4, 1, 1).data[0]! > 128;
      if (white && !wasWhite) flashes.push(meta.mediaTime);
      wasWhite = white;
      rvfc.requestVideoFrameCallback(step);
    };
    rvfc.requestVideoFrameCallback(step);
    video.onended = () => resolve();
    setTimeout(resolve, (seconds + 2) * 2000 + 3000);
    video.playbackRate = 0.5;
    void video.play();
  });
  URL.revokeObjectURL(url);
  flash.remove();
  const offsetsMs = flashes.map((f) => {
    let best = Infinity;
    for (const o of onsets) if (Math.abs(f - o) < Math.abs(best)) best = f - o;
    return Math.round(best * 1000);
  });
  const sorted = [...offsetsMs].sort((a, b) => a - b);
  return {
    which,
    outputDelayMs: Math.round(host.outputDelay * 1000),
    lagNowMs: Math.round((ctx.currentTime - host.diagnostics().audibleTime) * 1000),
    onsets: onsets.length,
    flashes: flashes.length,
    videoFrames: frames,
    offsetsMs,
    medianMs: sorted.length ? sorted[Math.floor(sorted.length / 2)] : null,
    // The file itself, for a check outside the browser that reads its timestamps.
    file: keep ? await blobBase64(blob) : undefined,
  };
}

async function blobBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/**
 * A real fault in the worklet and a restart: a malformed song is posted straight to the node (the
 * host would never send one), the host should show failed with its context closed, and a second
 * start should play the song again with frames, sound and a moving playhead.
 */
async function faultCheck() {
  host.play(0);
  await sleep(500);
  const oldCtx = host.context!;
  const oldStream = host.outputStream();
  host.node!.port.postMessage({ type: 'song', song: { tracks: 5, sections: 'x' } });
  const t0 = performance.now();
  while (host.state === 'running' && performance.now() - t0 < 3000) await sleep(20);
  const afterFault = { state: host.state, error: host.error, oldContext: oldCtx.state, playing: host.position().playing, nowPlaying: host.positionNow().playing };
  await sleep(100);
  await host.start();
  const framesBefore = host.diagnostics().frames;
  host.play(0);
  await sleep(1500);
  const p1 = host.positionNow();
  await sleep(500);
  const p2 = host.positionNow();
  let level = 0;
  for (let i = 0; i < 10; i++) {
    level = Math.max(level, host.vizFrame().level);
    await sleep(20);
  }
  const restarted = {
    state: host.state,
    newContext: host.context !== oldCtx,
    newStream: host.outputStream() !== oldStream,
    frames: host.diagnostics().frames - framesBefore,
    playing: p2.playing,
    advancedTicks: p2.songTick - p1.songTick,
    level,
  };
  host.stop();
  return { afterFault, restarted };
}

declare global {
  interface Window {
    __audio: unknown;
  }
}
window.__audio = {
  host,
  errors,
  canRecordVideo,
  measurePlay,
  levelAfterStop,
  renderCheck,
  cancelCheck,
  recordCheck,
  alignCheck,
  faultCheck,
  workletOk: () => host.state === 'running' && host.node !== null,
};
