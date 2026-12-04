// The clip editors' dev page (plan T15). A real store (createStore with createStorage) holds a
// song with a drum clip, a bass clip, a two-bar lead and an empty chords clip; a fake audio host
// records every call and runs a fake transport whose position moves with the clock, so the
// playhead can be watched and checked. Dev only: vite serves dev/*.html, never builds them.
//
// Before changing it: the browser checks in shots/ read `window.__editors` (store, host, calls)
// and find the track buttons by their names ("Edit drums"); keep both stable.

import { render } from 'preact';
import { signal } from '@preact/signals';
import { TICKS_PER_BAR, secondsPerTick, type FromEngine, type Note, type Position, type Song, type VizFrame } from '../src/contracts';
import type { AudioHost } from '../src/audio';
import { addTrack, assignClip, createStorage, createStore, emptySong, setChords, setClipBars, setClipNotes, type Store } from '../src/state';
import { Button, Toggle, ToastHost } from '../src/ui/kit';
import { ClipEditor } from '../src/ui/editors';
import '../src/ui/kit/theme.css';

function buildSong(): Song {
  let song = emptySong('Editor test');
  song = addTrack(song, 'lead');
  song = addTrack(song, 'chords');
  const [drums, bass, lead, chords] = song.tracks;
  const section = song.sections[0]!;
  const hit = (p: number, step: number, v = 100): Note => ({ t: step * 6, d: 6, p, v });
  const drumNotes: Note[] = [
    hit(0, 0, 120), hit(0, 6), hit(0, 8), hit(1, 4), hit(1, 12, 120),
    ...[0, 2, 4, 6, 8, 10, 12, 14].map((s) => hit(4, s, s % 4 === 0 ? 100 : 60)),
  ];
  song = setClipNotes(song, drums!.id, drums!.clips[0]!.id, drumNotes);
  const bassNotes: Note[] = [[0, 45], [12, 45], [24, 48], [36, 45], [48, 41], [60, 41], [72, 43], [84, 43]].map(([t, p]) => ({ t: t!, d: 9, p: p!, v: 100 }));
  song = setClipNotes(song, bass!.id, bass!.clips[0]!.id, bassNotes);
  song = setClipBars(song, lead!.id, lead!.clips[0]!.id, 2);
  const melody = [[0, 69, 12], [12, 72, 12], [24, 76, 24], [48, 74, 12], [60, 72, 6], [66, 71, 6], [72, 69, 24],
    [96, 67, 12], [108, 69, 12], [120, 72, 24], [144, 71, 24], [168, 69, 24]];
  song = setClipNotes(song, lead!.id, lead!.clips[0]!.id, melody.map(([t, p, d], i) => ({ t: t!, p: p!, d: d!, v: i % 4 === 0 ? 112 : 90 })));
  song = assignClip(song, section.id, lead!.id, lead!.clips[0]!.id);
  song = assignClip(song, section.id, chords!.id, chords!.clips[0]!.id);
  song = setChords(song, section.id, [
    { at: 0, len: 8, root: 9, quality: 'min' },
    { at: 8, len: 8, root: 5, quality: 'maj' },
    { at: 16, len: 8, root: 0, quality: 'maj' },
    { at: 24, len: 8, root: 7, quality: 'maj' },
    { at: 32, len: 16, root: 9, quality: 'min' },
    { at: 48, len: 16, root: 7, quality: 'maj' },
  ]);
  return song;
}

export interface Call {
  type: string;
  args: unknown[];
}

/** A host that records calls and runs a pretend transport from the page clock. */
function fakeHost(store: () => Store | null) {
  const calls: Call[] = [];
  const rec = (type: string, ...args: unknown[]) => calls.push({ type, args });
  let started = 0;
  let playing = false;
  let section = 0;
  let loop: number | null = null;
  const pos = (): Position => {
    if (!playing) return { playing: false, section, tick: 0, songTick: 0 };
    const s = store()?.song.peek();
    const bpm = s?.bpm ?? 120;
    const len = (s?.sections[section]?.bars ?? 4) * TICKS_PER_BAR;
    const ticks = (performance.now() - started) / 1000 / secondsPerTick(bpm);
    return { playing: true, section, tick: ticks % len, songTick: ticks };
  };
  const host = {
    state: 'running' as const,
    sampleRate: 48000,
    error: '',
    contextState: 'running',
    context: null,
    node: null,
    analyser: null,
    start: async () => rec('start'),
    resume: async () => rec('resume'),
    onState: () => () => {},
    setSong: (song: Song) => rec('setSong', song.id),
    setParam: (...a: unknown[]) => rec('setParam', ...a),
    play(sec = 0) {
      rec('play', sec);
      section = sec;
      started = performance.now();
      playing = true;
    },
    stop() {
      rec('stop');
      playing = false;
    },
    setLoop: (s: number | null) => {
      loop = s;
      rec('setLoop', s);
    },
    noteOn: (trackId: string, pitch: number, velocity: number) => rec('noteOn', trackId, pitch, velocity),
    noteOff: (trackId: string, pitch: number) => rec('noteOff', trackId, pitch),
    panic: () => rec('panic'),
    onFrame: (_cb: (f: Extract<FromEngine, { type: 'frame' }>) => void) => () => {},
    onEnded: () => () => {},
    position: pos,
    positionNow: pos,
    vizFrame: () => ({}) as VizFrame,
    outputStream: () => new MediaStream(),
    renderWav: async () => new Blob(),
    diagnostics: () => ({ frames: 0, lastFrameAt: 0, audibleTime: 0, contextTime: 0 }),
  };
  return { host: host as unknown as AudioHost, calls, isPlaying: () => playing, loop: () => loop };
}

let storeRef: Store | null = null;
const fake = fakeHost(() => storeRef);
const store = createStore({ storage: createStorage(), initial: buildSong() });
storeRef = store;
store.attachHost(fake.host);
store.view.value = 'clip';
const playing = signal(false);
const extra = signal(false);
// Unmounting the editor stands in for leaving the Notes tab (the hold-timer checks use it).
const shown = signal(true);

declare global {
  interface Window {
    __editors: { store: Store; calls: Call[]; host: AudioHost; fake: typeof fake; setShown(v: boolean): void };
  }
}
window.__editors = { store, calls: fake.calls, host: fake.host, fake, setShown: (v: boolean) => (shown.value = v) };

window.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (!mod) return;
  if (e.key === 'z' || e.key === 'Z') {
    e.preventDefault();
    if (e.shiftKey) store.redo();
    else store.undo();
  } else if (e.key === 'y') {
    e.preventDefault();
    store.redo();
  }
});

function Page() {
  const song = store.song.value;
  const sel = store.selection.value;
  return (
    <>
      <header class="ed-top">
        <h1>Clip editors</h1>
        <div class="ed-tracks" role="group" aria-label="Tracks">
          {song.tracks.map((t) => (
            <Button
              key={t.id}
              size="sm"
              variant={t.id === sel.trackId ? 'lit' : 'solid'}
              tone={t.role}
              aria-label={`Edit ${t.name.toLowerCase()}`}
              pressed={t.id === sel.trackId}
              onClick={() => store.select({ trackId: t.id })}
            >
              {t.name}
            </Button>
          ))}
        </div>
        <div class="ed-transport">
          <Button
            size="sm"
            icon={playing.value ? 'stop' : 'play'}
            variant={playing.value ? 'lit' : 'solid'}
            aria-label={playing.value ? 'Stop' : 'Play'}
            onClick={() => {
              if (fake.isPlaying()) fake.host.stop();
              else fake.host.play(Math.max(0, song.sections.findIndex((s) => s.id === sel.sectionId)));
              playing.value = fake.isPlaying();
            }}
          />
          <Button size="sm" icon="undo" aria-label="Undo" disabled={!store.canUndo.value} onClick={() => store.undo()} />
          <Button size="sm" icon="redo" aria-label="Redo" disabled={!store.canRedo.value} onClick={() => store.redo()} />
          <Toggle size="sm" checked={extra.value} onChange={(v) => (extra.value = v)} label="Extra slot" />
          <Toggle size="sm" checked={shown.value} onChange={(v) => (shown.value = v)} label="Editor" ariaLabel="Show the editor" />
        </div>
      </header>
      <main class="ed-main">
        {shown.value && (
          <ClipEditor
            app={{ store, host: fake.host }}
            toolbarExtra={extra.value ? <Button size="sm" variant="solid" icon="sparkle">Write this part</Button> : undefined}
          />
        )}
      </main>
      <ToastHost />
    </>
  );
}

render(<Page />, document.getElementById('editors')!);
