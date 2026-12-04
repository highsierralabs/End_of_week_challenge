/** Connects immutable snapshots to signals, persistence and the audio host. Only committed edits enter history. */
import { batch, computed, effect, signal, untracked } from '@preact/signals';
import { type AudioHostApi, type Position, type Song } from '../contracts';
import { emptySong } from './factory';
import { createHistory } from './history';
import { findSection, findTrack } from './ops';
import { type SongStorage } from './storage';

export interface Selection { trackId: string; sectionId: string; clipId: string }
export type View = 'song' | 'clip' | 'sound' | 'mix' | 'scene';

function validSelection(song: Song, wanted: Partial<Selection>): Selection {
  const track = findTrack(song, wanted.trackId ?? '') ?? song.tracks[0]!;
  const section = findSection(song, wanted.sectionId ?? '') ?? song.sections[0]!;
  const clipId = track.clips.find(c => c.id === wanted.clipId)?.id ?? section.clips[track.id] ?? track.clips[0]!.id;
  return { trackId: track.id, sectionId: section.id, clipId };
}

export function createStore(opts: { storage: SongStorage; initial?: Song }) {
  const song = signal(opts.initial ?? opts.storage.loadCurrent() ?? emptySong());
  const selection = signal(validSelection(song.value, {}));
  const view = signal<View>('song');
  const transport = signal<Position>({ playing: false, section: 0, tick: 0, songTick: 0 });
  const loopSection = signal(false);
  const history = createHistory();
  const canUndo = signal(false);
  const canRedo = signal(false);
  const dirty = signal(false);
  const audioState = signal<AudioHostApi['state']>('idle');
  const sectionIndex = computed(() => song.value.sections.findIndex(s => s.id === selection.value.sectionId));
  const loopIndex = computed(() => loopSection.value ? sectionIndex.value : null);
  let host: AudioHostApi | undefined;
  let unsubscribe: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function flush() {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    if (dirty.peek()) {
      opts.storage.saveCurrent(song.peek());
      dirty.value = false;
    }
  }

  function commit(next: Song, wanted: Partial<Selection>) {
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(flush, 500);
    batch(() => {
      song.value = next;
      selection.value = validSelection(next, wanted);
      canUndo.value = history.canUndo;
      canRedo.value = history.canRedo;
      dirty.value = true;
    });
  }

  function play() {
    host?.play(sectionIndex.peek());
    if (host) audioState.value = host.state;
  }
  function stop() {
    host?.stop();
    if (host) audioState.value = host.state;
  }

  return {
    song, selection, view, transport, loopSection, canUndo, canRedo, dirty, audioState, storage: opts.storage,
    edit(label: string, fn: (current: Song) => Song, options?: { coalesce?: string }) {
      const prev = song.peek();
      const next = fn(prev);
      if (next === prev) return;
      history.push(prev, label, options?.coalesce);
      commit(next, selection.peek());
    },
    undo() {
      const next = history.undo(song.peek());
      if (next) commit(next, selection.peek());
    },
    redo() {
      const next = history.redo(song.peek());
      if (next) commit(next, selection.peek());
    },
    load(next: Song, options?: { keepHistory?: boolean }) {
      if (!options?.keepHistory) history.clear();
      else if (song.peek() !== next) history.push(song.peek(), 'Load song');
      commit(next, {});
    },
    select(patch: Partial<Selection>) {
      const prev = selection.peek();
      const wanted = { ...prev, ...patch };
      if ((wanted.sectionId !== prev.sectionId || wanted.trackId !== prev.trackId) && patch.clipId === undefined) {
        wanted.clipId = '';
      }
      selection.value = validSelection(song.peek(), wanted);
    },
    nudgeParam(target: string, id: string, value: number) {
      if (Number.isFinite(value)) host?.setParam(target, id, value);
    },
    attachHost(next: AudioHostApi) {
      unsubscribe?.();
      host = next;
      audioState.value = next.state;
      transport.value = { ...next.position() };
      const offSong = effect(() => {
        const current = song.value;
        untracked(() => next.setSong(current));
      });
      const offLoop = effect(() => {
        const index = loopIndex.value;
        untracked(() => next.setLoop(index));
      });
      const offFrame = next.onFrame(frame => {
        batch(() => {
          transport.value = { ...frame.pos };
          audioState.value = next.state;
        });
      });
      unsubscribe = () => { offFrame(); offLoop(); offSong(); };
    },
    play, stop,
    togglePlay() { if (transport.peek().playing) stop(); else play(); },
    toggleLoop() { if (host) loopSection.value = !loopSection.peek(); },
    audition(trackId: string, pitch: number, velocity: number) { host?.noteOn(trackId, pitch, velocity); },
    release(trackId: string, pitch: number) { host?.noteOff(trackId, pitch); },
    dispose() {
      unsubscribe?.();
      unsubscribe = undefined;
      host = undefined;
      flush();
    },
  };
}

export type Store = ReturnType<typeof createStore>;
