// Dev page for the panels (plan T16): a real store holding a song with a drum machine, analog
// synth and FM synth tracks, and a fake audio host that records every call and feeds made-up
// meter frames about 47 times a second. Dev only: vite serves dev/*.html, never builds them.
//
// Before changing it: the browser check in shots/ reads `window.__panels` (the store, the
// recorded calls, the parameter ids of each table) and the counters by data-testid; keep those
// stable.

import { render } from 'preact';
import { signal } from '@preact/signals';
import { type AudioHost } from '../src/audio';
import { ENGINE_FX_PARAMS, type FromEngine, type Position, type Song, type VizFrame } from '../src/contracts';
import { REGISTRY } from '../src/dsp/registry';
import { addTrack, createStorage, createStore, emptySong, setKeyLock, setTrackParams, type Store } from '../src/state';
import { Button, Toggle, ToastHost } from '../src/ui/kit';
import { FxPanel, InstrumentPanel, MixerPanel } from '../src/ui/panels';
import { presetsFor } from '../src/ui/panels/presetSource';
import '../src/ui/kit/theme.css';

// ---------------------------------------------------------------------------------------------
// A store in memory, so the page never touches the visitor's saved song.

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() { return this.map.size; }
  clear() { this.map.clear(); }
  getItem(key: string) { return this.map.get(key) ?? null; }
  key(i: number) { return [...this.map.keys()][i] ?? null; }
  removeItem(key: string) { this.map.delete(key); }
  setItem(key: string, value: string) { this.map.set(key, value); }
}

function demoSong(): Song {
  let song = emptySong('Panel check');
  song = addTrack(song, 'keys');
  song = addTrack(song, 'lead');
  song = addTrack(song, 'pad');
  for (const t of song.tracks) {
    const p = presetsFor(t.kind, t.role)[0];
    if (p) song = setTrackParams(song, t.id, p.params, p.name);
  }
  // A few notes, so changing an instrument has something to warn about.
  const bass = song.tracks[1]!;
  song = { ...song, tracks: song.tracks.map((t) => (t.id === bass.id ? { ...t, clips: t.clips.map((c, i) => (i === 0 ? { ...c, notes: [{ t: 0, d: 12, p: 45, v: 100 }, { t: 24, d: 12, p: 45, v: 100 }] } : c)) } : t)) };
  return song;
}

// ---------------------------------------------------------------------------------------------
// The fake host.

type Frame = Extract<FromEngine, { type: 'frame' }>;
export interface Call { type: string; args: unknown[]; at: number }

const calls: Call[] = [];
const counts = { param: signal(0), song: signal(0), noteOn: signal(0), noteOff: signal(0), frames: signal(0) };
const framesOn = signal(true);
// Off unmounts the instrument panel, as leaving its tab does in the studio (review B14).
const instrumentShown = signal(true);

function record(type: string, ...args: unknown[]) {
  calls.push({ type, args, at: performance.now() });
  if (calls.length > 20000) calls.splice(0, 10000);
}

function fakeHost(): AudioHost {
  const frameCbs = new Set<(f: Frame) => void>();
  const pos: Position = { playing: true, section: 0, tick: 0, songTick: 0 };
  const host = {
    state: 'running' as const,
    sampleRate: 48000,
    error: '',
    contextState: 'running',
    context: null,
    node: null,
    analyser: null,
    async start() { record('start'); },
    async resume() { record('resume'); },
    setSong(song: Song) { record('song', song); counts.song.value++; },
    setParam(target: string, id: string, value: number) { record('param', target, id, value); counts.param.value++; },
    play(...a: unknown[]) { record('play', ...a); },
    stop() { record('stop'); },
    setLoop(i: number | null) { record('loop', i); },
    noteOn(trackId: string, pitch: number, velocity: number) { record('noteOn', trackId, pitch, velocity); counts.noteOn.value++; },
    noteOff(trackId: string, pitch: number) { record('noteOff', trackId, pitch); counts.noteOff.value++; },
    panic() { record('panic'); },
    onFrame(cb: (f: Frame) => void) { frameCbs.add(cb); return () => frameCbs.delete(cb); },
    onEnded() { return () => undefined; },
    onState() { return () => undefined; },
    position: () => pos,
    positionNow: () => pos,
    vizFrame: () => ({}) as VizFrame,
    outputStream: () => new MediaStream(),
    renderWav: async () => new Blob(),
    diagnostics: () => ({ frames: counts.frames.peek(), lastFrameAt: 0, audibleTime: 0, contextTime: 0 }),
    async dispose() { frameCbs.clear(); },
  };

  // Made-up frames: a 120 bpm groove, the drum track's kick, snare and hats as note-ons.
  const env = new Float64Array(8);
  let tick = 0;
  let last = performance.now();
  setInterval(() => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!framesOn.peek()) return;
    const song = store.song.peek();
    const prevStep = Math.floor(tick / 6);
    tick += dt * 2 * 24; // 120 bpm: 2 beats a second, 24 ticks a beat
    const step = Math.floor(tick / 6);
    const noteOns: [number, number, number][] = [];
    const drumIndex = song.tracks.findIndex((t) => t.kind === 'drums');
    for (let s = prevStep + 1; s <= step; s++) {
      const q = s % 16;
      if (q % 4 === 0) { env[0] = 1; if (drumIndex >= 0) noteOns.push([drumIndex, 0, 1]); }
      if (q === 4 || q === 12) { env[0] = Math.max(env[0]!, 0.8); if (drumIndex >= 0) noteOns.push([drumIndex, 1, 0.9]); }
      if (q % 2 === 0 && drumIndex >= 0) noteOns.push([drumIndex, 4, 0.6]);
      if (q % 4 === 0) env[1] = 0.85;
      if (q % 8 === 0) env[2] = 0.7;
      env[3] = 0.6;
      env[4] = 0.55 + 0.3 * ((q * 7) % 5) / 5;
    }
    const decay = [9, 5, 1.6, 10, 2.5, 3, 6, 1.2];
    for (let i = 0; i < 8; i++) env[i] = env[i]! * Math.exp(-decay[i]! * dt);
    const anySolo = song.tracks.some((t) => t.mix.solo);
    const peaks = song.tracks.map((t, i) => {
      const silent = t.mix.mute || (anySolo && !t.mix.solo);
      return silent ? 0 : env[i % 8]! * 10 ** ((t.mix.gain + 6) / 20) * (0.92 + Math.random() * 0.08);
    });
    const sum = Math.sqrt(peaks.reduce((a, p) => a + p * p, 0));
    const masterGain = 10 ** ((song.fx['master.gain'] ?? 0) / 20);
    const frame: Frame = {
      type: 'frame',
      pos: { playing: true, section: 0, tick: tick % 384, songTick: tick },
      peaks,
      master: [Math.min(1.2, sum * 0.7 * masterGain), Math.min(1.2, sum * 0.66 * masterGain)],
      reduction: -Math.min(9, sum * 4),
      duck: 1 - env[0]! * 0.8,
      noteOns,
    };
    counts.frames.value++;
    for (const cb of frameCbs) cb(frame);
  }, 1000 / 47);
  return host as unknown as AudioHost;
}

// ---------------------------------------------------------------------------------------------
// The page.

const store: Store = createStore({ storage: createStorage(new MemoryStorage()), initial: demoSong() });
const host = fakeHost();
store.attachHost(host);
const app = { store, host };

const params = new URLSearchParams(location.search);
const only = params.get('only');
const trackIndex = Number(params.get('track') ?? '');
if (Number.isInteger(trackIndex) && store.song.peek().tracks[trackIndex]) store.select({ trackId: store.song.peek().tracks[trackIndex]!.id });

declare global {
  interface Window { __panels: { store: Store; calls: Call[]; framesOn: typeof framesOn; instrumentShown: typeof instrumentShown; tables: Record<string, string[]> } }
}
const tables = {
  drums: REGISTRY.instruments.drums.params.map((s) => s.id),
  sub: REGISTRY.instruments.sub.params.map((s) => s.id),
  fm: REGISTRY.instruments.fm.params.map((s) => s.id),
  fx: [...REGISTRY.fx.params, ...ENGINE_FX_PARAMS].map((s) => s.id),
};
window.__panels = { store, calls, framesOn, instrumentShown, tables };

function Page() {
  const show = (name: string) => !only || only === name;
  return (
    <>
      <header class="pg-top">
        <h1>Panels</h1>
        <Button size="sm" icon="undo" disabled={!store.canUndo.value} onClick={() => store.undo()}>Undo</Button>
        <Button size="sm" icon="redo" disabled={!store.canRedo.value} onClick={() => store.redo()}>Redo</Button>
        <Toggle size="sm" label="Key lock" checked={store.song.value.keyLock} onChange={(on) => store.edit('Key lock', (s) => setKeyLock(s, on))} />
        <Toggle size="sm" label="Meters" checked={framesOn.value} onChange={(on) => (framesOn.value = on)} />
        <Toggle size="sm" label="Instrument" checked={instrumentShown.value} onChange={(on) => (instrumentShown.value = on)} />
        <span class="pg-stats ag-num">
          param <span data-testid="param-count">{counts.param.value}</span> · song <span data-testid="song-count">{counts.song.value}</span> ·
          on <span data-testid="noteon-count">{counts.noteOn.value}</span> · off <span data-testid="noteoff-count">{counts.noteOff.value}</span>
        </span>
      </header>
      <main class="pg">
        {show('instrument') && instrumentShown.value && (
          <section class="pg-section" data-testid="instrument">
            <h2>Instrument</h2>
            <InstrumentPanel app={app} />
          </section>
        )}
        {show('mixer') && (
          <section class="pg-section" data-testid="mixer">
            <h2>Mixer</h2>
            <MixerPanel app={app} />
          </section>
        )}
        {show('fx') && (
          <section class="pg-section" data-testid="fx">
            <h2>Effects</h2>
            <FxPanel app={app} />
          </section>
        )}
      </main>
      <ToastHost />
    </>
  );
}

render(<Page />, document.getElementById('app')!);
