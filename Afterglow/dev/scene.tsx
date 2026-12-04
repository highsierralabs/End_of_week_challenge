// Dev page for plan T17: the scene dock, the scene view, play mode and the export dialog on a
// real store and the real audio host, playing a short original song of 8 bars (16 s at 120 bpm)
// on the three real instruments, so a whole-song video takes about 20 seconds to record.
// The browser checks in shots/ drive it through `window.__scene`. Dev only: the dev server serves
// dev/*.html, the build never includes them.
//
// Before changing: the checks find controls by their accessible names and read state through
// `window.__scene`; keep both stable.

import { render } from 'preact';
import { signal } from '@preact/signals';
import { createAudioHost, decodeWavHeader } from '../src/audio';
import { type Note, type Song } from '../src/contracts';
import {
  addSection, addTrack, assignClip, createStorage, createStore, emptySong, packSong, readShareFromHash, renameSection,
  setArp, setBpm, setClipBars, setClipNotes, setSectionBars, setViz, songFromFile,
} from '../src/state';
import { ExportDialog } from '../src/ui/export';
import { webmDurationMs } from '../src/ui/export/webm';
import { Button, ToastHost } from '../src/ui/kit';
import { PlayMode, SceneDock, SceneView, liveStages, stageArbiter } from '../src/ui/scene';
import '../src/ui/kit/theme.css';

// ---------------------------------------------------------------------------- the song

function drumNotes(): Note[] {
  const n: Note[] = [];
  for (let beat = 0; beat < 4; beat++) {
    const t = beat * 24;
    n.push({ t, d: 6, p: 0, v: beat === 0 ? 120 : 108 });
    if (beat % 2 === 1) n.push({ t, d: 6, p: 1, v: 104 });
    n.push({ t: t + 12, d: 6, p: beat === 3 ? 5 : 4, v: 84 });
    n.push({ t: t + 18, d: 3, p: 4, v: 56 });
  }
  return n;
}

const eighths = (pitches: number[], d = 10, v = 100): Note[] => pitches.map((p, i) => ({ t: i * 12, d, p, v }));

function devSong(): Song {
  let s = emptySong('Night signal');
  s = setBpm(s, 120);
  const intro = s.sections[0]!.id;
  s = renameSection(s, intro, 'Intro');
  s = setSectionBars(s, intro, 4);
  s = addSection(s);
  const drop = s.sections[1]!.id;
  s = renameSection(s, drop, 'Drop');
  s = setSectionBars(s, drop, 4);
  s = addTrack(s, 'arp', 'fm');
  s = addTrack(s, 'lead', 'sub');
  const [drums, bass, arp, lead] = s.tracks;
  const clip = (t: typeof drums) => t!.clips[0]!.id;

  s = setClipNotes(s, drums!.id, clip(drums), drumNotes());
  s = setClipBars(s, bass!.id, clip(bass), 2);
  s = setClipNotes(s, bass!.id, clip(bass), eighths([45, 45, 57, 45, 45, 57, 45, 48, 41, 41, 53, 41, 43, 43, 55, 43]));
  s = setClipBars(s, arp!.id, clip(arp), 2);
  s = setClipNotes(s, arp!.id, clip(arp), [
    { t: 0, d: 96, p: 57, v: 92 }, { t: 0, d: 96, p: 60, v: 92 }, { t: 0, d: 96, p: 64, v: 92 },
    { t: 96, d: 48, p: 53, v: 92 }, { t: 96, d: 48, p: 57, v: 92 }, { t: 96, d: 48, p: 60, v: 92 },
    { t: 144, d: 48, p: 55, v: 92 }, { t: 144, d: 48, p: 59, v: 92 }, { t: 144, d: 48, p: 62, v: 92 },
  ]);
  s = setArp(s, arp!.id, { on: true, mode: 'upDown', rate: 6, octaves: 2, gate: 0.55 });
  s = setClipBars(s, lead!.id, clip(lead), 4);
  const phrase: [number, number, number][] = [
    [0, 69, 22], [24, 72, 22], [48, 76, 34], [84, 74, 10],
    [96, 72, 22], [120, 71, 22], [144, 69, 46],
    [192, 76, 22], [216, 74, 22], [240, 72, 22], [264, 74, 22],
    [288, 71, 22], [312, 69, 22], [336, 67, 22], [360, 69, 22],
  ];
  s = setClipNotes(s, lead!.id, clip(lead), phrase.map(([t, p, d]) => ({ t, d, p, v: 100 })));

  for (const t of [drums, bass, arp]) s = assignClip(s, intro, t!.id, clip(t));
  for (const t of [drums, bass, arp, lead]) s = assignClip(s, drop, t!.id, clip(t));
  return setViz(s, { scene: 'horizon', palette: 0 });
}

// --------------------------------------------------------------------------- the studio

/** In-memory Storage, so the dev page never touches the studio's saved song. */
function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => { m.delete(k); },
    setItem: (k, v) => { m.set(k, String(v)); },
  };
}

const store = createStore({ storage: createStorage(memoryStorage()), initial: devSong() });
const host = createAudioHost();
store.attachHost(host);
const app = { store, host };

const errors: string[] = [];
addEventListener('error', (e) => errors.push(String(e.message)));
addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)));

const exportOpen = signal(false);
const playOpen = signal(false);
const showView = signal(true);
const showDock = signal(true);
const audio = signal(host.state);
host.onState(() => {
  audio.value = host.state;
});

function Page() {
  const playing = store.transport.value.playing;
  const song = store.song.value;
  return (
    <div class="dev">
      <header class="dev__bar">
        <strong class="dev__name">Scene dev</strong>
        <Button variant={audio.value === 'running' ? 'solid' : 'lit'} tone="accent" onClick={() => void host.start()} disabled={audio.value === 'running'}>
          {audio.value === 'running' ? 'Sound on' : 'Start'}
        </Button>
        <Button variant={playing ? 'lit' : 'solid'} tone="accent" icon={playing ? 'stop' : 'play'} onClick={() => store.togglePlay()}>
          {playing ? 'Stop' : 'Play'}
        </Button>
        <Button variant="ghost" icon="undo" disabled={!store.canUndo.value} onClick={() => store.undo()}>Undo</Button>
        <Button variant="ghost" icon="redo" disabled={!store.canRedo.value} onClick={() => store.redo()}>Redo</Button>
        <Button icon="share" onClick={() => { exportOpen.value = true; }}>Export and share</Button>
        <Button icon="expand" onClick={() => { playOpen.value = true; }}>Play mode</Button>
        <Button variant="ghost" pressed={showView.value} onClick={() => { showView.value = !showView.value; }}>Scene view</Button>
        <Button variant="ghost" pressed={showDock.value} onClick={() => { showDock.value = !showDock.value; }}>Dock</Button>
        <span class="dev__state" data-testid="state">
          {song.title}: {song.viz.scene}, palette {song.viz.palette}, {audio.value}
        </span>
      </header>
      <main class="dev__main">
        {showView.value && (
          <div class="dev__view">
            <SceneView app={app} />
          </div>
        )}
        {showDock.value && (
          <div class="dev__dock">
            <SceneDock app={app} />
          </div>
        )}
      </main>
      <ExportDialog app={app} open={exportOpen.value} onClose={() => { exportOpen.value = false; }} />
      <PlayMode app={app} open={playOpen.value} onClose={() => { playOpen.value = false; }} />
      <ToastHost />
    </div>
  );
}

const style = document.createElement('style');
style.textContent = `
  .dev { min-height: 100dvh; display: flex; flex-direction: column; }
  .dev__bar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2); padding: var(--sp-3) var(--sp-4); border-bottom: 1px solid var(--rule); background: var(--s1); }
  .dev__name { font-family: var(--font-display); letter-spacing: var(--tracking-caps); text-transform: uppercase; font-size: var(--fs-xs); margin-right: var(--sp-3); }
  .dev__state { margin-left: auto; font-size: var(--fs-xs); color: var(--text-faint); }
  .dev__main { position: relative; flex: 1 1 auto; padding: var(--sp-5); }
  .dev__view { max-width: 1180px; }
  .dev__dock { position: fixed; right: var(--sp-5); bottom: var(--sp-5); width: 320px; }
  @media (max-width: 640px) {
    .dev__main { padding: var(--sp-3); }
    .dev__dock { position: static; width: auto; margin-top: var(--sp-4); }
  }
`;
document.head.appendChild(style);
render(<Page />, document.getElementById('app')!);

// ------------------------------------------------------------------------ check helpers

/** Mean luminance (0..1) of a WebGL canvas, read right after the stage's frame in the same task. */
function sampleCanvas(canvas: HTMLCanvasElement): Promise<number> {
  const probe = document.createElement('canvas');
  probe.width = 48;
  probe.height = 27;
  const g = probe.getContext('2d', { willReadFrequently: true })!;
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      g.drawImage(canvas, 0, 0, probe.width, probe.height);
      const d = g.getImageData(0, 0, probe.width, probe.height).data;
      let sum = 0;
      for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!;
      resolve(sum / (d.length / 4) / 255);
    });
  });
}

/** Luminance of a canvas over `ms`, sampled every frame: the mean and the spread. */
async function watchCanvas(canvas: HTMLCanvasElement, ms: number): Promise<{ n: number; mean: number; std: number; min: number; max: number }> {
  const vals: number[] = [];
  const end = performance.now() + ms;
  while (performance.now() < end) vals.push(await sampleCanvas(canvas));
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const std = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length);
  return { n: vals.length, mean, std, min: Math.min(...vals), max: Math.max(...vals) };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Load a video by URL and report what a player sees: length, picture, sound. */
async function inspectVideo(url: string) {
  const res = await fetch(url);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const headerMs = webmDurationMs(bytes.subarray(0, 4096));
  const blob = new Blob([bytes], { type: res.headers.get('content-type') ?? '' });
  const objUrl = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.src = objUrl;
  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error(`video error ${video.error?.code}`));
  });
  const metaDuration = video.duration;
  // Seek far, so a file without a Duration would have to reveal its true end.
  let seekedDuration = video.duration;
  await new Promise<void>((resolve) => {
    video.onseeked = () => resolve();
    video.currentTime = 1e6;
    setTimeout(resolve, 4000);
  });
  seekedDuration = video.duration;
  // Pictures at the start, the middle and the end.
  const probe = document.createElement('canvas');
  probe.width = 64;
  probe.height = 36;
  const g = probe.getContext('2d', { willReadFrequently: true })!;
  const frames: { t: number; luma: number }[] = [];
  for (const t of [0.05, 1, seekedDuration / 2, seekedDuration - 0.3]) {
    await new Promise<void>((resolve) => {
      video.onseeked = () => resolve();
      video.currentTime = t;
      setTimeout(resolve, 3000);
    });
    g.drawImage(video, 0, 0, probe.width, probe.height);
    const d = g.getImageData(0, 0, probe.width, probe.height).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i]! + d[i + 1]! + d[i + 2]!;
    frames.push({ t, luma: sum / (d.length / 4) / 765 });
  }
  // Sound: decode the whole track and measure it.
  let audioInfo: { duration: number; channels: number; peak: number; rms: number; firstSound: number } | string;
  try {
    const ctx = new OfflineAudioContext(2, 48000, 48000);
    const ab = await ctx.decodeAudioData(bytes.slice().buffer);
    let peak = 0;
    let sq = 0;
    let first = -1;
    const ch0 = ab.getChannelData(0);
    for (let i = 0; i < ch0.length; i++) {
      const v = Math.abs(ch0[i]!);
      if (v > peak) peak = v;
      sq += v * v;
      if (first < 0 && v > 0.05) first = i / ab.sampleRate;
    }
    audioInfo = { duration: ab.duration, channels: ab.numberOfChannels, peak, rms: Math.sqrt(sq / ch0.length), firstSound: first };
  } catch (e) {
    audioInfo = `decode failed: ${String(e)}`;
  }
  URL.revokeObjectURL(objUrl);
  return { bytes: bytes.length, type: blob.type, headerMs, metaDuration, seekedDuration, width: video.videoWidth, height: video.videoHeight, frames, audio: audioInfo };
}

/**
 * How far the picture lags the sound in a recorded video: the frame brightness's rises and the
 * sound's onsets between `from` and `to` seconds, cross-correlated over lags of -250..250 ms.
 * A positive lag means the picture comes after the sound.
 */
async function syncCheck(url: string, from = 5, to = 11) {
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
  const rate = 200;
  const n = Math.round((to - from) * rate);
  // Sound: onset strength from a 10 ms envelope.
  const ab = await new OfflineAudioContext(2, 48000, 48000).decodeAudioData(bytes.slice().buffer);
  const ch = ab.getChannelData(0);
  const env = new Float32Array(n);
  const hop = ab.sampleRate / rate;
  for (let i = 0; i < n; i++) {
    const a = Math.floor((from + i / rate) * ab.sampleRate);
    let s = 0;
    for (let j = 0; j < hop * 2; j++) s += Math.abs(ch[a + j] ?? 0);
    env[i] = s;
  }
  const sound = new Float32Array(n);
  for (let i = 1; i < n; i++) sound[i] = Math.max(0, env[i]! - env[i - 1]!);
  // Picture: brightness of each frame, held between frames.
  const video = document.createElement('video');
  video.muted = true;
  video.src = URL.createObjectURL(new Blob([bytes]));
  await new Promise<void>((r) => { video.onloadeddata = () => r(); });
  const probe = document.createElement('canvas');
  probe.width = 64;
  probe.height = 36;
  const g = probe.getContext('2d', { willReadFrequently: true })!;
  const luma = new Float32Array(n);
  const fps = 30;
  let last = 0;
  for (let f = Math.floor(from * fps); f <= Math.ceil(to * fps); f++) {
    await new Promise<void>((r) => { video.onseeked = () => r(); video.currentTime = (f + 0.5) / fps; });
    g.drawImage(video, 0, 0, 64, 36);
    const d = g.getImageData(0, 0, 64, 36).data;
    let s = 0;
    for (let i = 0; i < d.length; i += 4) s += d[i]! + d[i + 1]! + d[i + 2]!;
    const i0 = Math.round((f / fps - from) * rate);
    const i1 = Math.round(((f + 1) / fps - from) * rate);
    for (let i = Math.max(0, i0); i < Math.min(n, i1); i++) luma[i] = s;
    last = s;
  }
  void last;
  const pic = new Float32Array(n);
  for (let i = 1; i < n; i++) pic[i] = Math.max(0, luma[i]! - luma[i - 1]!);
  const norm = (x: Float32Array) => {
    const m = x.reduce((a, b) => a + b, 0) / x.length;
    const sd = Math.sqrt(x.reduce((a, b) => a + (b - m) ** 2, 0) / x.length) || 1;
    return x.map((v) => (v - m) / sd);
  };
  const a = norm(sound);
  const b = norm(pic);
  let best = 0;
  let bestLag = 0;
  const scores: [number, number][] = [];
  for (let lag = -50; lag <= 50; lag++) {
    let s = 0;
    for (let i = 0; i < n; i++) {
      const j = i + lag;
      if (j >= 0 && j < n) s += a[i]! * b[j]!;
    }
    s /= n;
    scores.push([lag * 1000 / rate, s]);
    if (s > best) { best = s; bestLag = lag; }
  }
  URL.revokeObjectURL(video.src);
  return { lagMs: bestLag * 1000 / rate, score: best, atZero: scores.find((x) => x[0] === 0)?.[1] ?? 0 };
}

/** Parse a WAV by URL: header, length, level. */
async function inspectWav(url: string) {
  const buf = await (await fetch(url)).arrayBuffer();
  const h = decodeWavHeader(buf);
  const v = new DataView(buf);
  let peak = 0;
  let sq = 0;
  const n = (h.dataBytes / 2) | 0;
  for (let i = 0; i < n; i++) {
    const s = v.getInt16(h.dataOffset + i * 2, true) / 32768;
    if (Math.abs(s) > peak) peak = Math.abs(s);
    sq += s * s;
  }
  return { ...h, seconds: h.frames / h.sampleRate, peak, rms: Math.sqrt(sq / n) };
}

declare global {
  interface Window {
    __scene: unknown;
  }
}

window.__scene = {
  store,
  host,
  errors,
  stages: liveStages,
  claims: () => stageArbiter.list(),
  sampleCanvas,
  watchCanvas,
  inspectVideo,
  inspectWav,
  syncCheck,
  sleep,
  song: () => store.song.peek(),
  viz: () => ({ ...store.song.peek().viz }),
  packed: () => JSON.stringify(packSong(store.song.peek())),
  /** Decode a share URL and compare it with the current song (both packed the same way). */
  async checkLink(url: string) {
    const song = await readShareFromHash(new URL(url).hash);
    return { ok: song !== null, equal: song !== null && JSON.stringify(packSong(song)) === JSON.stringify(packSong(store.song.peek())), title: song?.title ?? null };
  },
  checkFile(text: string) {
    const song = songFromFile(text);
    return { ok: song !== null, equal: song !== null && JSON.stringify(packSong(song)) === JSON.stringify(packSong(store.song.peek())), title: song?.title ?? null };
  },
  openExport: () => { exportOpen.value = true; },
  openPlay: () => { playOpen.value = true; },
  setShowView: (v: boolean) => { showView.value = v; },
  setShowDock: (v: boolean) => { showDock.value = v; },
  renderer() {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    if (!gl) return 'none';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  },
};
