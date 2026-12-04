// SongView: the arrangement as a grid, one row per track and one column per section. Each cell is
// the clip that track plays in that section, drawn as a lit slot with a tiny preview of its notes.
// Row headers carry the track's name, instrument, meter, mute, solo and menu; column headers the
// section's name, chords, length and menu. A playhead line crosses the playing section.
//
// Before changing it: the playhead and the beat pulse are written straight to the DOM from the
// app's one animation loop (app.ticker); nothing here writes a signal per frame, and the only
// transport value read in render is the playing section, through a computed that changes a few
// times a minute. The grid is one tab stop (the selected cell); arrows move, Enter opens the
// clip choice, Delete silences.

import { useComputed } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { MAX_SECTION_BARS, MAX_SECTIONS, MAX_TRACKS, TICKS_PER_BAR, type Section, type Song, type Track } from '../../contracts';
import {
  addSection, assignClip, duplicateSection, moveSection, moveTrack, removeSection, removeTrack, renameSection,
  renameTrack, setMix, setSectionBars,
} from '../../state';
import { Icon, Menu, type MenuItem, Meter, Panel, Stepper, Toggle, roleStyle, toast } from '../kit';
import { type App } from '../../app/app';
import { beatIndex } from '../../app/format';
import { useGestureKey } from '../shell/gesture';
import { NameInput } from '../shell/NameInput';
import { ClipChooser, TrackDialog } from './dialogs';
import { addedId, duplicateTrack } from './edits';
import { KIND_SHORT, chordLine, moveCell } from './grid';
import { ClipPreview } from './preview';
import './SongView.css';

export interface SongViewProps {
  app: App;
  /** The visitor asked to edit a cell's notes: a phone switches to the Notes view. */
  onEditNotes?: () => void;
}

type Renaming = { kind: 'track' | 'section'; id: string } | null;

export function SongView({ app, onEditNotes }: SongViewProps) {
  const { store } = app;
  const song = store.song.value;
  const sel = store.selection.value;
  const playingSection = useComputed(() => {
    const t = store.transport.value;
    return t.playing ? t.section : -1;
  }).value;
  const [renaming, setRenaming] = useState<Renaming>(null);
  const [chooser, setChooser] = useState<{ trackId: string; sectionId: string } | null>(null);
  const [trackDialog, setTrackDialog] = useState<{ trackId: string | null } | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const playhead = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<string | null>(null);
  const layoutDirty = useRef(true);

  const selRow = Math.max(0, song.tracks.findIndex((t) => t.id === sel.trackId));
  const selCol = Math.max(0, song.sections.findIndex((s) => s.id === sel.sectionId));
  const editNotes = onEditNotes ?? (() => undefined);

  // The playhead and the beat pulse: one subscriber to the app's animation loop.
  useEffect(() => {
    const g = grid.current;
    const ph = playhead.current;
    if (!g || !ph) return undefined;
    let geo: { section: number; left: number; width: number; top: number } | null = null;
    let shown = false;
    let beat = -1;
    const measure = (section: number) => {
      const first = g.querySelector<HTMLElement>(`[data-cell="0:${section}"]`);
      const rows = g.querySelectorAll<HTMLElement>(`[data-cell$=":${section}"]`);
      const last = rows[rows.length - 1];
      if (!first || !last) return null;
      ph.style.height = `${last.offsetTop + last.offsetHeight - first.offsetTop}px`;
      return { section, left: first.offsetLeft, width: first.offsetWidth, top: first.offsetTop };
    };
    const ro = new ResizeObserver(() => {
      layoutDirty.current = true;
    });
    ro.observe(g);
    const off = app.ticker.add((pos) => {
      if (!pos.playing) {
        if (shown) {
          ph.removeAttribute('data-on');
          g.removeAttribute('data-beat');
          shown = false;
          beat = -1;
        }
        return;
      }
      if (layoutDirty.current || !geo || geo.section !== pos.section) {
        geo = measure(pos.section);
        layoutDirty.current = false;
      }
      if (!geo) return;
      const bars = store.song.peek().sections[pos.section]?.bars ?? 1;
      const frac = Math.min(1, Math.max(0, pos.tick / (bars * TICKS_PER_BAR)));
      ph.style.transform = `translate3d(${(geo.left + frac * geo.width).toFixed(1)}px, ${geo.top}px, 0)`;
      if (!shown) {
        ph.setAttribute('data-on', '');
        shown = true;
      }
      const b = beatIndex(pos.tick);
      if (b !== beat) {
        beat = b;
        // Two identical animations under two names: switching restarts the pulse on every beat.
        g.setAttribute('data-beat', b % 2 ? 'odd' : 'even');
      }
    });
    return () => {
      off();
      ro.disconnect();
    };
  }, []);

  useEffect(() => {
    layoutDirty.current = true;
  }, [song.tracks.length, song.sections.length]);

  // A selection made anywhere (a key, another view, a new track) is brought into view.
  useEffect(() => {
    grid.current?.querySelector(`[data-cell="${selRow}:${selCol}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selRow, selCol]);

  // Keyboard moves the selection; focus follows it once the new selection has rendered.
  useLayoutEffect(() => {
    const key = pendingFocus.current;
    if (!key) return;
    pendingFocus.current = null;
    const el = grid.current?.querySelector<HTMLButtonElement>(`[data-cell="${key}"] .sg-cell`);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });

  const selectCell = (row: number, col: number, focus: boolean) => {
    const t = song.tracks[row];
    const s = song.sections[col];
    if (!t || !s) return;
    store.select({ trackId: t.id, sectionId: s.id });
    if (focus) pendingFocus.current = `${row}:${col}`;
  };

  const clearCell = (t: Track, s: Section) => {
    if (s.clips[t.id] === undefined) return;
    store.edit('Silence', (x) => assignClip(x, s.id, t.id, null));
  };

  const onGridKey = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement;
    if (!target.classList.contains('sg-cell')) return;
    const at = target.closest<HTMLElement>('[data-cell]')?.dataset.cell?.split(':').map(Number);
    if (!at || at.length !== 2) return;
    const [row, col] = at as [number, number];
    const t = song.tracks[row];
    const s = song.sections[col];
    if (!t || !s) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      selectCell(row, col, false);
      setChooser({ trackId: t.id, sectionId: s.id });
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      clearCell(t, s);
      return;
    }
    const to = moveCell({ row, col }, e.key, song.tracks.length, song.sections.length, e.ctrlKey || e.metaKey);
    if (to) {
      e.preventDefault();
      selectCell(to.row, to.col, true);
    }
  };

  const selectSection = (s: Section) => {
    store.select({ sectionId: s.id });
    // While playing, a chosen section is heard at once (rather than at the next bar).
    if (store.transport.peek().playing) store.play();
  };

  const addSectionAtEnd = () => {
    let made: string | undefined;
    store.edit('Add section', (x) => {
      const next = addSection(x);
      made = addedId(x.sections, next.sections);
      return next;
    });
    if (made) {
      store.select({ sectionId: made });
      requestAnimationFrame(() => grid.current?.querySelector('.sg-addcol')?.scrollIntoView({ inline: 'nearest', block: 'nearest' }));
    }
  };

  const cols = song.sections.length;
  const rows = song.tracks.length;

  return (
    <Panel
      title="Song"
      class="sg-panel"
      actions={
        <span class="sg-panel__meta ag-num" aria-label={`${rows} tracks, ${cols} sections, ${songBars(song)} bars`}>
          {rows} {rows === 1 ? 'track' : 'tracks'} <span aria-hidden="true">/</span> {cols} {cols === 1 ? 'section' : 'sections'} <span aria-hidden="true">/</span> {songBars(song)} bars
        </span>
      }
    >
      <div class="sg-scroll">
        <div
          ref={grid}
          class="sg-grid"
          role="grid"
          aria-label="Song arrangement: tracks by sections"
          aria-rowcount={rows + 1}
          aria-colcount={cols + 1}
          style={{ '--sg-cols': String(cols), '--sg-rows': String(rows) }}
          onKeyDown={onGridKey}
        >
          <div role="row" class="sg-row sg-row--head">
            <div role="columnheader" class="sg-corner">
              <span class="ag-caps">Tracks</span>
              <Icon name="chevronRight" size={14} class="sg-corner__arrow" />
              <span class="ag-caps sg-corner__sections">Sections</span>
            </div>
            {song.sections.map((s, i) => (
              <ColumnHead
                key={s.id}
                app={app}
                song={song}
                section={s}
                index={i}
                selected={i === selCol}
                playing={i === playingSection}
                renaming={renaming?.kind === 'section' && renaming.id === s.id}
                setRenaming={setRenaming}
                onSelect={() => selectSection(s)}
              />
            ))}
            <div role="columnheader" class="sg-addcol" style={{ gridRow: `1 / span ${rows + 1}` }}>
              <button type="button" class="sg-add sg-add--col" disabled={cols >= MAX_SECTIONS} onClick={addSectionAtEnd}>
                <Icon name="plus" size={16} />
                <span>{cols >= MAX_SECTIONS ? 'Sections full' : 'Add section'}</span>
              </button>
            </div>
          </div>

          {song.tracks.map((t, r) => (
            <div role="row" class="sg-row" data-role={t.role} key={t.id} aria-rowindex={r + 2}>
              <RowHead
                app={app}
                song={song}
                track={t}
                index={r}
                selected={r === selRow}
                renaming={renaming?.kind === 'track' && renaming.id === t.id}
                setRenaming={setRenaming}
                onEditRole={() => setTrackDialog({ trackId: t.id })}
              />
              {song.sections.map((s, c) => {
                const clipId = s.clips[t.id];
                const clip = clipId === undefined ? undefined : t.clips.find((x) => x.id === clipId);
                const selected = r === selRow && c === selCol;
                const playing = c === playingSection;
                return (
                  <div role="gridcell" class="sg-cellwrap" data-cell={`${r}:${c}`} key={s.id} aria-selected={selected}>
                    <button
                      type="button"
                      class="sg-cell"
                      tabIndex={selected ? 0 : -1}
                      data-on={clip ? '' : undefined}
                      data-selected={selected ? '' : undefined}
                      data-playing={playing ? '' : undefined}
                      aria-label={`${t.name} in ${s.name}: ${clip ? clip.name : 'silent'}`}
                      title={selected ? 'Press again to choose what plays here' : undefined}
                      onClick={() => {
                        if (selected) setChooser({ trackId: t.id, sectionId: s.id });
                        else selectCell(r, c, false);
                      }}
                    >
                      {clip ? (
                        <>
                          <ClipPreview clip={clip} kind={t.kind} bars={s.bars} class="sg-cell__preview" />
                          <span class="sg-cell__name">{clip.name}</span>
                        </>
                      ) : (
                        <span class="sg-cell__rest" aria-hidden="true">{selected ? 'Silent' : ''}</span>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          ))}

          <div role="row" class="sg-row sg-row--add">
            <div role="rowheader" class="sg-addrow">
              <button type="button" class="sg-add sg-add--row" disabled={rows >= MAX_TRACKS} onClick={() => setTrackDialog({ trackId: null })}>
                <Icon name="plus" size={16} />
                <span>{rows >= MAX_TRACKS ? `${MAX_TRACKS} of ${MAX_TRACKS} tracks` : 'Add track'}</span>
              </button>
            </div>
          </div>

          <div ref={playhead} class="sg-playhead" aria-hidden="true" />
        </div>
        {!song.tracks.some((t) => t.clips.some((c) => c.notes.length > 0)) && (
          <p class="sg-hint">
            <b>An empty song.</b> Select a cell and write notes in it, or press a cell again to choose another clip. Add tracks and
            sections as the song grows.
          </p>
        )}
      </div>

      {chooser && (
        <ClipChooser app={app} trackId={chooser.trackId} sectionId={chooser.sectionId} onClose={() => setChooser(null)} onEditNotes={editNotes} />
      )}
      {trackDialog && <TrackDialog app={app} trackId={trackDialog.trackId} onClose={() => setTrackDialog(null)} />}
    </Panel>
  );
}

function songBars(song: Song): number {
  let n = 0;
  for (const s of song.sections) n += s.bars;
  return n;
}

interface ColumnHeadProps {
  app: App;
  song: Song;
  section: Section;
  index: number;
  selected: boolean;
  playing: boolean;
  renaming: boolean;
  setRenaming: (r: Renaming) => void;
  onSelect: () => void;
}

function ColumnHead({ app, song, section: s, index, selected, playing, renaming, setRenaming, onSelect }: ColumnHeadProps) {
  const { store } = app;
  const count = song.sections.length;
  const chords = chordLine(s.chords);
  const barsGesture = useGestureKey(`bars:${s.id}`);
  const items: MenuItem[] = [
    { id: 'rename', label: 'Rename' },
    { id: 'duplicate', label: 'Duplicate section', icon: 'copy', disabled: count >= MAX_SECTIONS },
    { id: 'left', label: 'Move left', icon: 'chevronLeft', disabled: index === 0 },
    { id: 'right', label: 'Move right', icon: 'chevronRight', disabled: index === count - 1 },
    { id: 'remove', label: 'Remove section', icon: 'trash', danger: true, disabled: count <= 1 },
  ];
  const onMenu = (id: string) => {
    switch (id) {
      case 'rename':
        store.select({ sectionId: s.id });
        setRenaming({ kind: 'section', id: s.id });
        break;
      case 'duplicate': {
        let made: string | undefined;
        store.edit('Duplicate section', (x) => {
          const next = duplicateSection(x, s.id);
          made = addedId(x.sections, next.sections);
          return next;
        });
        if (made) store.select({ sectionId: made });
        break;
      }
      case 'left':
        store.edit('Move section', (x) => moveSection(x, s.id, index - 1));
        break;
      case 'right':
        store.edit('Move section', (x) => moveSection(x, s.id, index + 1));
        break;
      case 'remove':
        store.edit('Remove section', (x) => removeSection(x, s.id));
        toast(`Removed ${s.name}. Undo brings it back.`);
        break;
    }
  };
  return (
    <div
      role="columnheader"
      class="sg-colhead"
      data-col-head={index}
      data-selected={selected ? '' : undefined}
      data-playing={playing ? '' : undefined}
      aria-colindex={index + 2}
    >
      <div class="sg-colhead__top">
        {renaming ? (
          <NameInput
            value={s.name}
            label="Section name"
            onDone={(v) => {
              setRenaming(null);
              if (v) store.edit('Rename section', (x) => renameSection(x, s.id, v));
            }}
          />
        ) : (
          <button
            type="button"
            class="sg-colname"
            aria-label={`Section ${index + 1}, ${s.name}`}
            aria-pressed={selected}
            title={selected ? 'Press again to rename' : 'Select this section'}
            onClick={() => (selected ? setRenaming({ kind: 'section', id: s.id }) : onSelect())}
          >
            <span class="sg-colname__num ag-num" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
            <span class="sg-colname__text">{s.name}</span>
          </button>
        )}
        <Menu label={`${s.name} options`} iconOnly icon="more" size="sm" align="end" items={items} onSelect={onMenu} />
      </div>
      <div class="sg-colhead__chords" title={chords ? `Chords: ${chords}` : undefined}>
        {chords ? <span class="ag-num">{chords}</span> : <span class="sg-faint">No chords</span>}
      </div>
      <div class="sg-colhead__bars">
        {selected ? (
          <span class="sg-gesture" {...barsGesture.bind}>
            <Stepper
              value={s.bars}
              min={1}
              max={MAX_SECTION_BARS}
              label={`Bars in ${s.name}`}
              hideLabel
              unit={s.bars === 1 ? 'bar' : 'bars'}
              onChange={(v) => store.edit('Section length', (x) => setSectionBars(x, s.id, v), { coalesce: barsGesture.key() })}
            />
          </span>
        ) : (
          <span class="sg-colhead__len ag-num">
            {s.bars} {s.bars === 1 ? 'bar' : 'bars'}
          </span>
        )}
      </div>
    </div>
  );
}

interface RowHeadProps {
  app: App;
  song: Song;
  track: Track;
  index: number;
  selected: boolean;
  renaming: boolean;
  setRenaming: (r: Renaming) => void;
  onEditRole: () => void;
}

function RowHead({ app, song, track: t, index, selected, renaming, setRenaming, onEditRole }: RowHeadProps) {
  const { store } = app;
  const count = song.tracks.length;
  const items: MenuItem[] = [
    { id: 'rename', label: 'Rename' },
    { id: 'role', label: 'Role and instrument', icon: 'sliders' },
    { id: 'duplicate', label: 'Duplicate track', icon: 'copy', disabled: count >= MAX_TRACKS },
    { id: 'up', label: 'Move up', icon: 'chevronUp', disabled: index === 0 },
    { id: 'down', label: 'Move down', icon: 'chevronDown', disabled: index === count - 1 },
    { id: 'remove', label: 'Remove track', icon: 'trash', danger: true, disabled: count <= 1 },
  ];
  const onMenu = (id: string) => {
    switch (id) {
      case 'rename':
        store.select({ trackId: t.id });
        setRenaming({ kind: 'track', id: t.id });
        break;
      case 'role':
        onEditRole();
        break;
      case 'duplicate': {
        let made: string | undefined;
        store.edit('Duplicate track', (x) => {
          const next = duplicateTrack(x, t.id);
          made = addedId(x.tracks, next.tracks);
          return next;
        });
        if (made) store.select({ trackId: made });
        break;
      }
      case 'up':
        store.edit('Move track', (x) => moveTrack(x, t.id, index - 1));
        break;
      case 'down':
        store.edit('Move track', (x) => moveTrack(x, t.id, index + 1));
        break;
      case 'remove':
        store.edit('Remove track', (x) => removeTrack(x, t.id));
        toast(`Removed ${t.name}. Undo brings it back.`);
        break;
    }
  };
  const level = app.levels[index];
  return (
    <div role="rowheader" class="sg-rowhead" data-row-head={index} data-selected={selected ? '' : undefined} style={roleStyle(t.role)}>
      <div class="sg-rowhead__name">
        {renaming ? (
          <NameInput
            value={t.name}
            label="Track name"
            onDone={(v) => {
              setRenaming(null);
              if (v) store.edit('Rename track', (x) => renameTrack(x, t.id, v));
            }}
          />
        ) : (
          <button
            type="button"
            class="sg-trackname"
            aria-label={`${t.name}, ${KIND_SHORT[t.kind]}`}
            aria-pressed={selected}
            title={selected ? 'Press again to rename' : 'Select this track'}
            onClick={() => (selected ? setRenaming({ kind: 'track', id: t.id }) : store.select({ trackId: t.id }))}
          >
            <span class="sg-trackname__text">{t.name}</span>
            <span class="sg-trackname__kind">{KIND_SHORT[t.kind]}</span>
          </button>
        )}
        <Menu label={`${t.name} options`} iconOnly icon="more" size="sm" align="start" items={items} onSelect={onMenu} />
      </div>
      <div class="sg-rowhead__ctl">
        {level && <Meter level={level} class="sg-meter" />}
        <Toggle
          size="sm"
          led={false}
          label="M"
          ariaLabel={`Mute ${t.name}`}
          title="Mute"
          tone="warn"
          checked={t.mix.mute}
          onChange={(v) => store.edit(v ? 'Mute' : 'Unmute', (x) => setMix(x, t.id, { mute: v }))}
        />
        <Toggle
          size="sm"
          led={false}
          label="S"
          ariaLabel={`Solo ${t.name}`}
          title="Solo"
          tone="ok"
          checked={t.mix.solo}
          onChange={(v) => store.edit(v ? 'Solo' : 'Unsolo', (x) => setMix(x, t.id, { solo: v }))}
        />
      </div>
    </div>
  );
}
