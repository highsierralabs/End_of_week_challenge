/** Verifies undo snapshots and the view-facing store with controlled time and a host that emits real frame shapes. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { type AudioHostApi, type FromEngine, type Position } from '../../src/contracts';
import { emptySong } from '../../src/state/factory';
import { createHistory } from '../../src/state/history';
import { addClip, assignClip, duplicateSection, moveSection, removeClip, removeSection, removeTrack, setTitle, setTrackParam } from '../../src/state/ops';
import { createStore } from '../../src/state/store';
import { createStorage } from '../../src/state/storage';

type Frame = Extract<FromEngine, { type: 'frame' }>;
function fakeHost() {
  let callback: ((frame: Frame) => void) | undefined;
  const initial: Position = { playing: false, section: 0, tick: 0, songTick: 0 };
  const host = {
    state: 'running' as const, sampleRate: 48000, start: vi.fn(async () => {}),
    setSong: vi.fn(), setParam: vi.fn(), play: vi.fn(), stop: vi.fn(), setLoop: vi.fn(),
    noteOn: vi.fn(), noteOff: vi.fn(), panic: vi.fn(),
    position: () => initial, positionNow: () => initial, onEnded: () => () => {},
    onFrame(fn: (frame: Frame) => void) { callback = fn; return () => { callback = undefined; }; },
    vizFrame() { throw new Error('Unused in store'); }, outputStream() { throw new Error('Unused in store'); },
    renderWav: vi.fn(async () => new Blob()),
  } satisfies AudioHostApi;
  return {
    host,
    emit(pos: Position) { callback?.({ type: 'frame', pos, peaks: [], master: [0, 0], reduction: 0, duck: 1, noteOns: [] }); },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('localStorage', undefined);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('walks history in both directions and bounds the stack', () => {
  const h = createHistory(2);
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(title => emptySong(title));
  h.push(a!, 'Change'); h.push(b!, 'Change'); h.push(c!, 'Change');
  expect(h.undo(d!)).toBe(c);
  expect(h.undo(c!)).toBe(b);
  expect(h.undo(b!)).toBeNull();
  expect(h.redo(b!)).toBe(c);
  expect(h.redo(c!)).toBe(d);
  expect(h.redo(d!)).toBeNull();
  expect(h.undo(d!)).toBe(c);
  h.push(c!, 'Branch');
  expect(h.canRedo).toBe(false);
  expect(h.canUndo).toBe(true);
  h.clear();
  expect(h.canUndo || h.canRedo).toBe(false);
});

it('coalesces only adjacent edits of the same gesture within the time window', () => {
  const h = createHistory();
  const [a, b, c, d, e] = ['a', 'b', 'c', 'd', 'e'].map(title => emptySong(title));
  vi.setSystemTime(10);
  h.push(a!, 'Turn', 'tone');
  vi.setSystemTime(810);
  h.push(b!, 'Turn', 'tone');
  vi.setSystemTime(1611);
  h.push(c!, 'Turn', 'tone');
  h.push(d!, 'Turn', 'volume');
  expect(h.undo(e!)).toBe(d);
  expect(h.undo(d!)).toBe(c);
  expect(h.undo(c!)).toBe(a);
  expect(h.redo(a!)).toBe(c);
  h.push(c!, 'New gesture', 'tone');
  expect(h.undo(e!)).toBe(c);
});

it('sends committed snapshots to the host and saves the latest after 500 ms of inactivity', () => {
  const storage = createStorage();
  const save = vi.spyOn(storage, 'saveCurrent');
  const initial = emptySong();
  const store = createStore({ storage, initial });
  const { host } = fakeHost();
  store.attachHost(host);
  expect(host.setSong).toHaveBeenCalledExactlyOnceWith(initial);
  const id = initial.tracks[1]!.id;
  store.nudgeParam(id, 'tone', 0.4);
  expect(host.setParam).toHaveBeenCalledExactlyOnceWith(id, 'tone', 0.4);
  expect(store.canUndo.value || store.dirty.value).toBe(false);
  expect(store.song.value).toBe(initial);
  store.edit('No change', s => s);
  expect(host.setSong).toHaveBeenCalledTimes(1);
  store.edit('Tone', s => setTrackParam(s, id, 'tone', 0.4), { coalesce: 'tone' });
  vi.advanceTimersByTime(450);
  store.edit('Tone', s => setTrackParam(s, id, 'tone', 0.8), { coalesce: 'tone' });
  const edited = store.song.value;
  expect(host.setSong).toHaveBeenLastCalledWith(edited);
  expect(store.dirty.value && store.canUndo.value).toBe(true);
  vi.advanceTimersByTime(499);
  expect(save).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(save).toHaveBeenCalledExactlyOnceWith(edited);
  expect(store.dirty.value).toBe(false);
  store.undo();
  expect(store.song.value).toBe(initial);
  expect(host.setSong).toHaveBeenLastCalledWith(initial);
  expect(store.canRedo.value && !store.canUndo.value).toBe(true);
  store.redo();
  expect(store.song.value).toBe(edited);
  expect(host.setSong).toHaveBeenLastCalledWith(edited);
  store.dispose();
  expect(storage.loadCurrent()).toStrictEqual(edited);
});

it('maintains selection and the host loop index as clips, tracks, and sections change', () => {
  const initial = emptySong();
  const store = createStore({ storage: createStorage(), initial });
  const { host } = fakeHost();
  store.attachHost(host);
  const t = initial.tracks[1]!;
  const section = initial.sections[0]!.id;
  store.edit('Add clip', s => addClip(s, t.id));
  const second = store.song.value.tracks[1]!.clips[1]!.id;
  store.edit('Duplicate section', s => duplicateSection(s, section));
  const other = store.song.value.sections[1]!.id;
  store.edit('Assign', s => assignClip(s, other, t.id, second));
  store.select({ sectionId: other, trackId: t.id });
  expect(store.selection.value).toEqual({ sectionId: other, trackId: t.id, clipId: second });
  store.toggleLoop();
  expect(host.setLoop).toHaveBeenLastCalledWith(1);
  store.edit('Reorder', s => moveSection(s, other, 0));
  expect(host.setLoop).toHaveBeenLastCalledWith(0);
  store.edit('Drop clip', s => removeClip(s, t.id, second));
  expect(store.selection.value.clipId).toBe(t.clips[0]!.id);
  store.edit('Drop track', s => removeTrack(s, t.id));
  expect(store.selection.value.trackId).toBe(initial.tracks[0]!.id);
  expect(store.selection.value.clipId).toBe(initial.tracks[0]!.clips[0]!.id);
  store.edit('Drop section', s => removeSection(s, other));
  expect(store.selection.value.sectionId).toBe(section);
  store.toggleLoop();
  expect(host.setLoop).toHaveBeenLastCalledWith(null);
  store.dispose();
});

it('loads saved work, distinguishes undoable loads and resets history on an ordinary load', () => {
  const storage = createStorage();
  const initial = emptySong();
  storage.saveCurrent(initial);
  const store = createStore({ storage });
  expect(store.song.value).toStrictEqual(initial);
  const replacement = emptySong('Demo');
  store.load(replacement, { keepHistory: true });
  expect(store.song.value).toBe(replacement);
  store.undo();
  expect(store.song.value).toStrictEqual(initial);
  store.load(replacement);
  expect(store.canUndo.value || store.canRedo.value).toBe(false);
  store.dispose();
  expect(storage.loadCurrent()).toStrictEqual(replacement);
});

it('forwards transport, audition and frames only for the attached host', () => {
  const store = createStore({ storage: createStorage() });
  store.play(); store.stop(); store.togglePlay(); store.toggleLoop();
  store.audition('t', 64, 0.9); store.release('t', 64); store.nudgeParam('t', 'tone', 0.2);
  expect(store.loopSection.value).toBe(false);
  expect(store.audioState.value).toBe('idle');
  const a = fakeHost(), b = fakeHost();
  store.attachHost(a.host);
  expect(store.audioState.value).toBe('running');
  store.togglePlay();
  expect(a.host.play).toHaveBeenCalledExactlyOnceWith(0);
  const pos = { playing: true, section: 0, tick: 15, songTick: 15 };
  a.emit(pos);
  expect(store.transport.value).toStrictEqual(pos);
  store.togglePlay();
  expect(a.host.stop).toHaveBeenCalledOnce();
  store.audition('t', 60, 0.75); store.release('t', 60);
  expect(a.host.noteOn).toHaveBeenCalledExactlyOnceWith('t', 60, 0.75);
  expect(a.host.noteOff).toHaveBeenCalledExactlyOnceWith('t', 60);
  store.attachHost(b.host);
  a.emit(pos);
  expect(store.transport.value.playing).toBe(false);
  b.emit(pos);
  expect(store.transport.value).toStrictEqual(pos);
  store.edit('Title', s => setTitle(s, 'Changed'));
  expect(a.host.setSong).toHaveBeenCalledTimes(1);
  expect(b.host.setSong).toHaveBeenCalledTimes(2);
  store.dispose();
});
