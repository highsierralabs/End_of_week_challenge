// The song menu's dialogs: new song, demo songs, the library, song settings (everything the
// phone's top bar has no room for) and help. Each is a kit Dialog or Sheet; opening a song is
// `app.open`, which keeps one undo step back to the song that was there.
//
// Before changing it: demo songs and the new-song styles come from app.content only (see
// src/app/content.ts), so these dialogs work, plainly, before T13's demos exist. A library song
// deleted in the dialog stays recoverable (Undo in its row) until the dialog closes; only then is
// it removed from storage. The style choice is a group of native radios, so the arrow keys move
// through it and Tab enters it once.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { BPM_MAX, BPM_MIN, SWING_MAX } from '../../contracts';
import { setBpm, setKey, setKeyLock, setSwing, setTitle } from '../../state';
import { Button, Dialog, IconButton, Select, Sheet, Stepper, TextField, Toggle, toast } from '../kit';
import { type App } from '../../app/app';
import { withDefaultSounds } from '../../app/content';
import { KEY_ROOTS, SCALE_OPTIONS, pushTap, tapTempo } from '../../app/format';
import { useGestureKey } from './gesture';

interface DialogBaseProps {
  app: App;
  onClose: () => void;
}

export function NewSongDialog({ app, onClose }: DialogBaseProps) {
  const styles = app.content.styles();
  const [style, setStyle] = useState<string | null>(styles[0]?.id ?? null);
  const make = () => {
    const seed = Math.floor(Math.random() * 0x100000000) >>> 0;
    // Idempotent: a track that already has a sound keeps it.
    app.open(withDefaultSounds(app.content.newSong({ seed, style })));
    toast(style ? 'A new song is ready' : 'An empty song is ready');
    onClose();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title="New song"
      size={styles.length ? 'lg' : 'sm'}
      actions={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="lit" icon="sparkle" onClick={make}>
            {style ? 'Write it' : 'Start an empty song'}
          </Button>
        </>
      }
    >
      {styles.length > 0 ? (
        <fieldset class="sh-styles">
          <legend class="ag-visually-hidden">Style</legend>
          {[...styles, { id: null, label: 'Empty', blurb: 'Two tracks and one section, ready for your own notes.' }].map((s) => (
            <label key={s.id ?? 'empty'} class="sh-style" data-checked={style === s.id ? '' : undefined}>
              <input
                type="radio"
                name="ag-new-style"
                class="sh-style__input"
                value={s.id ?? ''}
                checked={style === s.id}
                onChange={() => setStyle(s.id)}
              />
              <span class="sh-style__name">{s.label}</span>
              <span class="sh-style__blurb">{s.blurb}</span>
            </label>
          ))}
        </fieldset>
      ) : (
        <p>An empty song has a drum track, a bass track and one section, ready for your own notes.</p>
      )}
      <p class="sh-note">The song on screen is replaced. Undo brings it back.</p>
    </Sheet>
  );
}

export function DemosDialog({ app, onClose }: DialogBaseProps) {
  const demos = app.content.demos();
  return (
    <Sheet open onClose={onClose} title="Demo songs" size="md">
      {demos.length === 0 ? (
        <p>No demo songs are installed.</p>
      ) : (
        <ul class="sh-list">
          {demos.map((d) => (
            <li key={d.id} class="sh-list__row">
              <div class="sh-list__text">
                <span class="sh-list__title">{d.title}</span>
                <span class="sh-list__sub">{d.blurb}</span>
              </div>
              <Button
                variant="solid"
                icon="play"
                aria-label={`Open ${d.title}`}
                onClick={() => {
                  app.open(d.song);
                  toast(`Opened ${d.title}`);
                  onClose();
                }}
              >
                Open
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p class="sh-note">Opening a demo replaces the song on screen. Undo brings it back.</p>
    </Sheet>
  );
}

export function LibraryDialog({ app, onClose }: DialogBaseProps) {
  const [version, setVersion] = useState(0);
  const entries = useMemo(() => app.storage.list(), [version]);
  // Songs marked deleted in this dialog: removed from storage only when it closes.
  const deleted = useRef<Set<string>>(new Set());
  useEffect(
    () => () => {
      for (const id of deleted.current) app.storage.remove(id);
      deleted.current.clear();
    },
    [],
  );
  const mark = (id: string, gone: boolean) => {
    if (gone) deleted.current.add(id);
    else deleted.current.delete(id);
    setVersion((v) => v + 1);
  };
  const when = (t: number) => (t > 0 ? new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '');
  return (
    <Sheet open onClose={onClose} title="Your library" size="md">
      {entries.length === 0 ? (
        <p>Nothing saved yet. Choose "Save a copy to the library" in the song menu to keep a song here.</p>
      ) : (
        <ul class="sh-list">
          {entries.map((e) =>
            deleted.current.has(e.id) ? (
              <li key={e.id} class="sh-list__row sh-list__row--gone">
                <div class="sh-list__text">
                  <span class="sh-list__title">{e.title}</span>
                  <span class="sh-list__sub">Deleted when you close the library</span>
                </div>
                <Button icon="undo" aria-label={`Undo deleting ${e.title}`} onClick={() => mark(e.id, false)}>
                  Undo
                </Button>
              </li>
            ) : (
            <li key={e.id} class="sh-list__row">
              <div class="sh-list__text">
                <span class="sh-list__title">{e.title}</span>
                <span class="sh-list__sub ag-num">{when(e.savedAt)}</span>
              </div>
              <Button
                icon="song"
                aria-label={`Open ${e.title}`}
                onClick={() => {
                  const song = app.storage.load(e.id);
                  if (!song) {
                    toast('That song could not be read.', { tone: 'danger' });
                    return;
                  }
                  app.open(song);
                  toast(`Opened ${song.title}`);
                  onClose();
                }}
              >
                Open
              </Button>
              <IconButton
                icon="trash"
                label={`Delete ${e.title} from the library`}
                variant="ghost"
                tone="danger"
                onClick={() => mark(e.id, true)}
              />
            </li>
            ),
          )}
        </ul>
      )}
      {!app.storage.persistent && <p class="sh-note">This browser is not keeping saved songs: they last until the page closes.</p>}
    </Sheet>
  );
}

export function SettingsDialog({ app, onClose }: DialogBaseProps) {
  const { store } = app;
  const song = store.song.value;
  const [title, setTitleText] = useState(song.title);
  const [taps, setTaps] = useState<number[]>([]);
  const tempoGesture = useGestureKey('bpm-settings');
  const swingGesture = useGestureKey('swing-settings');
  const tapGesture = useGestureKey('tap-settings');
  return (
    <Sheet open onClose={onClose} title="Song settings" size="sm" actions={<Button variant="lit" onClick={onClose}>Done</Button>}>
      <div class="sh-form">
        <TextField
          label="Title"
          value={title}
          maxLength={80}
          onInput={setTitleText}
          onCommit={(v) => store.edit('Rename song', (s) => setTitle(s, v))}
        />
        <div class="sh-form__row">
          <span class="sh-gesture" {...tempoGesture.bind}>
            <Stepper
              label="Tempo"
              unit="bpm"
              value={song.bpm}
              min={BPM_MIN}
              max={BPM_MAX}
              onChange={(v) => store.edit('Tempo', (s) => setBpm(s, v), { coalesce: tempoGesture.key() })}
            />
          </span>
          <Button
            class="sh-form__tap"
            onClick={() => {
              const next = pushTap(taps, performance.now());
              setTaps(next);
              // A new count is a new gesture; the taps of one count are one undo step.
              if (next.length === 1) tapGesture.begin();
              const bpm = tapTempo(next);
              if (bpm !== null) store.edit('Tap tempo', (s) => setBpm(s, bpm), { coalesce: tapGesture.key() });
            }}
          >
            Tap tempo
          </Button>
        </div>
        <span class="sh-gesture" {...swingGesture.bind}>
          <Stepper
            label="Swing"
            unit="%"
            value={Math.round(song.swing * 100)}
            min={0}
            max={Math.round(SWING_MAX * 100)}
            onChange={(v) => store.edit('Swing', (s) => setSwing(s, v / 100), { coalesce: swingGesture.key() })}
          />
        </span>
        <div class="sh-form__row">
          <Select label="Key" options={KEY_ROOTS} value={song.key.root} onChange={(r) => store.edit('Key', (s) => setKey(s, r, s.key.scale))} />
          <Select label="Scale" options={SCALE_OPTIONS} value={song.key.scale} onChange={(sc) => store.edit('Scale', (s) => setKey(s, s.key.root, sc))} />
        </div>
        <Toggle
          label="Key lock: offer only notes in the key"
          icon={song.keyLock ? 'lock' : 'unlock'}
          checked={song.keyLock}
          tone="accent"
          onChange={(v) => store.edit(v ? 'Key lock on' : 'Key lock off', (s) => setKeyLock(s, v))}
        />
      </div>
    </Sheet>
  );
}

const SHORTCUTS: readonly [string, string][] = [
  ['Space', 'Play or stop'],
  ['L', 'Loop the selected section'],
  ['Ctrl+Z', 'Undo'],
  ['Shift+Ctrl+Z or Ctrl+Y', 'Redo'],
  ['1 to 5', 'Song, notes, sound, mix, scene'],
  ['Arrow keys', 'Move through the song grid'],
  ['Enter', 'Choose what plays in a cell'],
  ['Delete', 'Silence a cell'],
  ['?', 'This help'],
];

export function HelpDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog open onClose={onClose} title="Help" size="lg">
      <div class="sh-help">
        <section>
          <h3 class="ag-caps">How this works</h3>
          <p>
            A song is a grid. Each row is a track: drums, bass, chords and so on, each with its own instrument. Each column is a
            section of the song, played left to right. A cell says which clip, a short looping pattern of notes, that track plays in
            that section.
          </p>
          <p>
            Select a cell to edit its notes. Press it again to choose another clip, make a new one, or silence it. Shape each track's
            sound, balance them in the mixer, and add chorus, delay and reverb. Everything you change is saved on this device, and
            every change can be undone.
          </p>
          <p>When you like it, export it as a WAV file, a link anyone can open, or a video of the scene.</p>
        </section>
        <section>
          <h3 class="ag-caps">Keyboard</h3>
          <dl class="sh-keys">
            {SHORTCUTS.map(([k, what]) => (
              <div key={k} class="sh-keys__row">
                <dt>
                  <kbd>{k}</kbd>
                </dt>
                <dd>{what}</dd>
              </div>
            ))}
          </dl>
          <p class="sh-note">On a Mac, Cmd works wherever Ctrl is written.</p>
        </section>
      </div>
    </Dialog>
  );
}
