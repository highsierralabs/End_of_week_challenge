// TopBar: the studio's transport and song controls. Play/stop and loop, the position (bar.beat
// and section, written from the app's animation loop), tempo with tap tempo, swing, key, scale
// and key lock, undo and redo, the song title, and the song menu. On a phone it keeps play,
// position, tempo, Undo and the menu; everything else is in the menu (and its Song settings sheet).
// Undo is on the phone's bar because the composer's notices say "Undo brings the old one back".
//
// Before changing it: controls hidden by width are hidden by CSS classes (tb-wide, tb-xl), so the
// menu must offer what they do whenever they can be hidden. A finished gesture is its own undo
// step: holding a stepper button, or one run of taps, coalesces into one; two presses or two
// controls never do (gesture.ts).

import { useComputed } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { BPM_MAX, BPM_MIN, SWING_MAX } from '../../contracts';
import { setBpm, setKey, setKeyLock, setSwing, setTitle } from '../../state';
import { Button, IconButton, Menu, type MenuItem, Select, Stepper, Toggle, toast } from '../kit';
import { type App } from '../../app/app';
import { KEY_ROOTS, SCALE_OPTIONS, formatBarBeat, pushTap, tapTempo } from '../../app/format';
import { useGestureKey } from './gesture';
import { NameInput } from './NameInput';
import './TopBar.css';

export type SongCommand = 'new' | 'demos' | 'save' | 'open' | 'settings' | 'export' | 'play' | 'help' | 'tour' | 'undo' | 'redo' | 'loop';

export interface TopBarProps {
  app: App;
  /** The phone layout: the bar is reduced to play, position, tempo and the menu. */
  narrow: boolean;
  /** The studio is past the start overlay (sound may still be off). */
  started: boolean;
  onCommand: (cmd: SongCommand) => void;
}

/** Start the sound if it is not running (inside the visitor's gesture); report a failure. */
export function ensureSound(app: App): void {
  const { host } = app;
  if (host.state === 'running' || host.state === 'starting') return;
  void host.start().then(() => {
    if (host.state === 'failed') toast(host.error || 'Sound could not start.', { tone: 'danger', ms: 6000 });
  });
}

/** Play or stop, starting the sound first when needed. */
export function togglePlay(app: App): void {
  ensureSound(app);
  app.store.togglePlay();
}

export function TopBar({ app, narrow, started, onCommand }: TopBarProps) {
  const { store } = app;
  const song = store.song.value;
  const playing = useComputed(() => store.transport.value.playing).value;
  const loop = store.loopSection.value;
  const audio = store.audioState.value;
  const [editingTitle, setEditingTitle] = useState(false);
  const barBeat = useRef<HTMLSpanElement>(null);
  const sectionName = useRef<HTMLSpanElement>(null);
  const taps = useRef<number[]>([]);
  const tempoGesture = useGestureKey('bpm-bar');
  const swingGesture = useGestureKey('swing-bar');
  const tapGesture = useGestureKey('tap-bar');

  // The position readout follows the playhead at screen rate without rendering.
  useEffect(() => {
    let lastBB = '';
    let lastSec = '';
    return app.ticker.add((pos) => {
      const bb = formatBarBeat(pos.tick);
      if (bb !== lastBB && barBeat.current) barBeat.current.textContent = lastBB = bb;
      const name = store.song.peek().sections[pos.section]?.name ?? '';
      if (name !== lastSec && sectionName.current) sectionName.current.textContent = lastSec = name;
    });
  }, []);

  const tap = () => {
    taps.current = pushTap(taps.current, performance.now());
    // A new count is a new gesture; the taps of one count are one undo step.
    if (taps.current.length === 1) tapGesture.begin();
    const bpm = tapTempo(taps.current);
    if (bpm !== null) store.edit('Tap tempo', (s) => setBpm(s, bpm), { coalesce: tapGesture.key() });
  };

  const menuItems: MenuItem[] = [
    { id: 'new', label: 'New song', icon: 'sparkle' },
    { id: 'demos', label: 'Demo songs', icon: 'song', disabled: app.content.demos().length === 0 },
    { id: 'save', label: 'Save a copy to the library', icon: 'download' },
    { id: 'open', label: 'Open from the library', icon: 'grid' },
    { id: 'settings', label: 'Song settings', icon: 'settings' },
    ...(narrow
      ? [
          { id: 'undo', label: 'Undo', icon: 'undo', disabled: !store.canUndo.value } as MenuItem,
          { id: 'redo', label: 'Redo', icon: 'redo', disabled: !store.canRedo.value } as MenuItem,
          { id: 'loop', label: 'Loop the section', checked: loop } as MenuItem,
        ]
      : []),
    { id: 'export', label: 'Export and share', icon: 'share' },
    { id: 'play', label: 'Play mode', icon: 'expand' },
    { id: 'help', label: 'Help and shortcuts', icon: 'help', hint: '?' },
    { id: 'tour', label: 'Take the tour', icon: 'sparkle' },
  ];

  const soundOff = started && audio !== 'running' && audio !== 'starting';

  return (
    <header class="tb">
      <div class="tb-brand tb-wide" role="img" aria-label="Afterglow">
        <span class="tb-sun" aria-hidden="true" />
        <span class="tb-word" aria-hidden="true">
          After<b>glow</b>
        </span>
      </div>

      <div class="tb-group tb-transport" role="group" aria-label="Transport">
        <Button
          variant={playing ? 'lit' : 'solid'}
          tone={playing ? 'ok' : 'accent'}
          icon={playing ? 'stop' : 'play'}
          class="tb-play ag-btn--icon"
          aria-label={playing ? 'Stop' : 'Play'}
          title={playing ? 'Stop (Space)' : 'Play (Space)'}
          onClick={() => togglePlay(app)}
        />
        <IconButton
          icon="loop"
          label="Loop the section"
          title="Loop the selected section (L)"
          variant={loop ? 'lit' : 'ghost'}
          tone="accent"
          pressed={loop}
          class="tb-wide"
          onClick={() => {
            ensureSound(app);
            store.toggleLoop();
          }}
        />
        <div class="tb-pos" role="group" aria-label="Position">
          <span ref={barBeat} class="tb-pos__bb ag-num">1.1</span>
          <span ref={sectionName} class="tb-pos__sec">{song.sections[0]?.name ?? ''}</span>
        </div>
      </div>

      <div class="tb-group tb-tempo">
        <span class="tb-gesture" {...tempoGesture.bind}>
          <Stepper
            value={song.bpm}
            min={BPM_MIN}
            max={BPM_MAX}
            label="Tempo"
            hideLabel
            unit="bpm"
            onChange={(v) => store.edit('Tempo', (s) => setBpm(s, v), { coalesce: tempoGesture.key() })}
          />
        </span>
        <Button size="sm" variant="ghost" class="tb-xl tb-tap" onClick={tap} title="Tap the beat to set the tempo">
          Tap
        </Button>
        <span class="tb-xl tb-cap ag-caps" aria-hidden="true">
          Swing
        </span>
        <span class="tb-gesture" {...swingGesture.bind}>
          <Stepper
            class="tb-xl tb-swing"
            value={Math.round(song.swing * 100)}
            min={0}
            max={Math.round(SWING_MAX * 100)}
            label="Swing"
            hideLabel
            unit="%"
            onChange={(v) => store.edit('Swing', (s) => setSwing(s, v / 100), { coalesce: swingGesture.key() })}
          />
        </span>
      </div>

      <div class="tb-group tb-key tb-wide">
        <Select
          label="Key"
          hideLabel
          size="sm"
          options={KEY_ROOTS}
          value={song.key.root}
          onChange={(r) => store.edit('Key', (s) => setKey(s, r, s.key.scale))}
        />
        <Select
          label="Scale"
          hideLabel
          size="sm"
          options={SCALE_OPTIONS}
          value={song.key.scale}
          onChange={(sc) => store.edit('Scale', (s) => setKey(s, s.key.root, sc))}
        />
        <Toggle
          size="sm"
          icon={song.keyLock ? 'lock' : 'unlock'}
          ariaLabel="Key lock"
          title="Key lock: the piano roll offers only notes in the key"
          tone="accent"
          checked={song.keyLock}
          onChange={(v) => store.edit(v ? 'Key lock on' : 'Key lock off', (s) => setKeyLock(s, v))}
        />
      </div>

      <div class="tb-group tb-undo tb-wide">
        <IconButton icon="undo" label="Undo" title="Undo (Ctrl+Z)" variant="ghost" size="sm" disabled={!store.canUndo.value} onClick={() => store.undo()} />
        <IconButton icon="redo" label="Redo" title="Redo (Shift+Ctrl+Z)" variant="ghost" size="sm" disabled={!store.canRedo.value} onClick={() => store.redo()} />
      </div>

      <div class="tb-title tb-wide">
        {editingTitle ? (
          <NameInput
            value={song.title}
            label="Song title"
            maxLength={80}
            onDone={(v) => {
              setEditingTitle(false);
              if (v) store.edit('Rename song', (s) => setTitle(s, v));
            }}
          />
        ) : (
          <button type="button" class="tb-title__btn" aria-label={`Song title, ${song.title}`} title="Rename the song" onClick={() => setEditingTitle(true)}>
            {song.title}
          </button>
        )}
      </div>

      {soundOff && (
        <Button size="sm" variant="ghost" tone="warn" icon="mute" class="tb-soundoff" onClick={() => ensureSound(app)} title="Sound is off. Press to start it.">
          <span class="tb-wide">Sound off</span>
        </Button>
      )}

      {narrow && (
        <IconButton
          icon="undo"
          label="Undo"
          title="Undo (Ctrl+Z)"
          variant="ghost"
          class="tb-phone-undo"
          disabled={!store.canUndo.value}
          onClick={() => store.undo()}
        />
      )}

      <div class="tb-menu">
        <Menu label="Song menu" icon="menu" iconOnly={narrow} align="end" items={menuItems} onSelect={(id) => onCommand(id as SongCommand)} />
      </div>
    </header>
  );
}
