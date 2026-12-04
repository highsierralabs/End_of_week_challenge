// Dev page for the audio host (plan T07): Start, play and stop, a section loop, a level meter, the
// position, a scope drawn from vizFrame() (spectrum and waveform), a WAV render and a 5 s video,
// all on a small hard-coded song played through whatever src/dsp/registry.ts holds.
// The browser checks in shots/ drive it through `window.__audio`, whose functions measure what the
// plan's checks ask for and return plain numbers.
//
// Before changing: this page is served by the dev server only and never built for release.

import { canRecordVideo, createAudioHost, decodeWav, decodeWavHeader, fileNameFor, recordVideo, saveBlob } from '../src/audio';
import { type Position } from '../src/contracts';
import { renderSong } from '../src/dsp/engine';
import { REGISTRY } from '../src/dsp/registry';
import { testSong } from '../tests/audio/fixtures';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const host = createAudioHost();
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
  const rec = recordVideo({ canvas, audio: host.outputStream(), onProgress: (s) => say(`Recording ${s.toFixed(1)} s`) });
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

/** Record `seconds` of video while playing and inspect the file. */
async function recordCheck(seconds: number) {
  host.play(0);
  const rec = recordVideo({ canvas, audio: host.outputStream(), fps: 30 });
  await sleep(seconds * 1000);
  const blob = await rec.stop();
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
  return { mimeType: rec.mimeType, blobType: blob.type, bytes: blob.size, width, height, duration, audioBytes, decoded };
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
  workletOk: () => host.state === 'running' && host.node !== null,
};
