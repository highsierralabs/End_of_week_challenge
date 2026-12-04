// The composer's dev page (plan T19). A real store (createStore with createStorage) holds a song
// with drums, bass, chords, arp, lead and pad; "Verse" (4 bars) has chords the composer wrote,
// "Chorus" (8 bars) has none. Each track has a clip in each; the bass clip is shared by both
// sections. The clip editor from src/ui/editors shows the selected clip with PartActions in its
// toolbar slot, and under it a dump of the clip's notes as names per bar. A select loads a demo
// song instead, to try the buttons on real material. Dev only: vite serves dev/*.html, never
// builds them.
//
// Before changing it: the browser checks in shots/ read `window.__compose` (store, dump) and find
// the track and section buttons by their names ("Edit bass", "Section Chorus"); keep both stable.

import { render } from 'preact';
import { signal } from '@preact/signals';
import {
  DRUM_LANE_LABELS, DRUM_LANES, TICKS_PER_BAR, TICKS_PER_STEP, pitchName, secondsPerTick,
  type FromEngine, type Position, type Song, type VizFrame,
} from '../src/contracts';
import type { AudioHost } from '../src/audio';
import { composeProgression } from '../src/composer';
import { DEMOS } from '../src/demos';
import {
  addClip, addSection, addTrack, assignClip, createStorage, createStore, emptySong, findClip, findTrack,
  renameSection, setChords, setSectionBars, type Store,
} from '../src/state';
import { installShortcuts } from '../src/app/shortcuts';
import { Button, Select, ToastHost } from '../src/ui/kit';
import { ClipEditor } from '../src/ui/editors';
import { PartActions } from '../src/ui/compose';
import { chordName } from '../src/ui/compose/logic';
import '../src/ui/kit/theme.css';

function buildSong(): Song {
  let song = emptySong('Composer test');
  song = { ...song, seed: 1986 };
  for (const role of ['chords', 'arp', 'lead', 'pad'] as const) song = addTrack(song, role);
  const verse = song.sections[0]!;
  song = renameSection(song, verse.id, 'Verse');
  for (const t of song.tracks) song = assignClip(song, verse.id, t.id, t.clips[0]!.id);
  song = setChords(song, verse.id, composeProgression({ seed: 1986, style: 'outrun', key: song.key, bars: 4 }));
  song = addSection(song);
  const chorus = song.sections[1]!;
  song = renameSection(song, chorus.id, 'Chorus');
  song = setSectionBars(song, chorus.id, 8);
  for (const t of song.tracks) {
    if (t.role === 'bass') {
      song = assignClip(song, chorus.id, t.id, t.clips[0]!.id);
      continue;
    }
    song = addClip(song, t.id, 1);
    const made = findTrack(song, t.id)!.clips.at(-1)!;
    song = assignClip(song, chorus.id, t.id, made.id);
  }
  return song;
}

/** The selected clip's notes as names per bar: "step:name" at each onset, a chord joined by "+". */
function dump(store: Store): string {
  const song = store.song.value;
  const sel = store.selection.value;
  const track = findTrack(song, sel.trackId);
  const clip = track ? findClip(song, track.id, sel.clipId) : undefined;
  if (!track || !clip) return 'No clip selected.';
  const section = song.sections.find((s) => s.id === sel.sectionId);
  const drums = track.kind === 'drums';
  const lines = [
    `${track.name} (${track.role}) / ${clip.name}: ${clip.bars} bars, ${clip.notes.length} notes; arp ${track.arp.on ? `${track.arp.mode} every ${track.arp.rate} ticks` : 'off'}`,
    `${section?.name ?? '?'} chords: ${section?.chords.map((c) => `${c.at}:${chordName(c)}`).join(' ') || 'none'}`,
  ];
  for (let bar = 0; bar < clip.bars; bar++) {
    const inBar = clip.notes.filter((n) => Math.floor(n.t / TICKS_PER_BAR) === bar);
    if (drums) {
      lines.push(`bar ${bar + 1}`);
      for (let lane = 0; lane < DRUM_LANES.length; lane++) {
        const hits = inBar.filter((n) => n.p === lane);
        if (!hits.length) continue;
        const row = Array.from({ length: 16 }, (_, step) => {
          const h = hits.find((n) => Math.floor((n.t % TICKS_PER_BAR) / TICKS_PER_STEP) === step);
          return h ? (h.v >= 110 ? 'X' : 'x') : '.';
        }).join('');
        lines.push(`  ${DRUM_LANE_LABELS[DRUM_LANES[lane]!].padEnd(11)} ${row}`);
      }
      continue;
    }
    const onsets = new Map<number, string[]>();
    for (const n of inBar) {
      const step = (n.t % TICKS_PER_BAR) / TICKS_PER_STEP;
      const list = onsets.get(step) ?? [];
      list.push(`${pitchName(n.p)}${n.d >= TICKS_PER_BAR ? '~' : ''}`);
      onsets.set(step, list);
    }
    lines.push(`bar ${bar + 1}: ${[...onsets].map(([s, names]) => `${s}:${names.join('+')}`).join('  ')}`);
  }
  return lines.join('\n');
}

/** A host that records calls and runs a pretend transport from the page clock. */
function fakeHost(store: () => Store | null) {
  const calls: { type: string; args: unknown[] }[] = [];
  const rec = (type: string, ...args: unknown[]) => calls.push({ type, args });
  let started = 0;
  let playing = false;
  let section = 0;
  const pos = (): Position => {
    if (!playing) return { playing: false, section, tick: 0, songTick: 0 };
    const s = store()?.song.peek();
    const len = (s?.sections[section]?.bars ?? 4) * TICKS_PER_BAR;
    const ticks = (performance.now() - started) / 1000 / secondsPerTick(s?.bpm ?? 120);
    return { playing: true, section, tick: ticks % len, songTick: ticks };
  };
  const host = {
    state: 'running' as const, sampleRate: 48000, error: '', contextState: 'running', context: null, node: null, analyser: null,
    start: async () => rec('start'),
    resume: async () => rec('resume'),
    onState: () => () => {},
    setSong: (song: Song) => rec('setSong', song.id),
    setParam: (...a: unknown[]) => rec('setParam', ...a),
    play(sec = 0) { rec('play', sec); section = sec; started = performance.now(); playing = true; },
    stop() { rec('stop'); playing = false; },
    setLoop: (s: number | null) => rec('setLoop', s),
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
  return { host: host as unknown as AudioHost, calls, isPlaying: () => playing };
}

let storeRef: Store | null = null;
const fake = fakeHost(() => storeRef);
const store = createStore({ storage: createStorage(), initial: buildSong() });
storeRef = store;
store.attachHost(fake.host);
store.view.value = 'clip';
const playing = signal(false);
const app = { store, host: fake.host };

declare global {
  interface Window {
    __compose: { store: Store; dump: () => string; calls: typeof fake.calls; loadDemo: (i: number) => void };
  }
}
function loadDemo(i: number) {
  const demo = DEMOS[i];
  store.load(demo ? demo.song : buildSong());
}
window.__compose = { store, dump: () => dump(store), calls: fake.calls, loadDemo };

// The studio's own shortcuts: Space plays unless a control has keyboard focus, Ctrl+Z undoes.
installShortcuts((action) => {
  if (action.type === 'undo') store.undo();
  else if (action.type === 'redo') store.redo();
  else if (action.type === 'play') {
    if (fake.isPlaying()) fake.host.stop();
    else fake.host.play(0);
    playing.value = fake.isPlaying();
  }
});

const demoChoice = signal(-1);

function Page() {
  const song = store.song.value;
  const sel = store.selection.value;
  return (
    <>
      <header class="cp-top">
        <h1>Composer</h1>
        <div class="cp-group" role="group" aria-label="Tracks">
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
        <div class="cp-group" role="group" aria-label="Sections">
          {song.sections.map((s) => (
            <Button
              key={s.id}
              size="sm"
              variant={s.id === sel.sectionId ? 'lit' : 'ghost'}
              aria-label={`Section ${s.name}`}
              pressed={s.id === sel.sectionId}
              onClick={() => store.select({ sectionId: s.id })}
            >
              {s.name}
            </Button>
          ))}
        </div>
        <div class="cp-group">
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
          <Select
            size="sm"
            label="Song"
            hideLabel
            options={[{ value: -1, label: 'Test song' }, ...DEMOS.map((d, i) => ({ value: i, label: d.title }))]}
            value={demoChoice.value}
            onChange={(v) => { demoChoice.value = v; loadDemo(v); }}
          />
        </div>
      </header>
      <main class="cp-main">
        <div class="cp-editor">
          <ClipEditor app={app} toolbarExtra={<PartActions app={app} />} />
        </div>
        <pre class="cp-dump" aria-label="Notes of the selected clip" tabIndex={0}>{dump(store)}</pre>
      </main>
      <ToastHost />
    </>
  );
}

render(<Page />, document.getElementById('compose')!);
