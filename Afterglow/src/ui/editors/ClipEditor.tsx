// The clip editor: the clip selected in the store, shown as a step grid when its track is a drum
// machine and as a piano roll otherwise, under a toolbar for the clip (which clip, its name and
// length, clear, transpose, key lock, loop, preview) with a slot at the right for other views'
// buttons.
//
// Before changing it: every change goes through store.edit with an op from src/state, one undo
// step each. The toolbar folds into a menu when the editor is narrow (a phone), measured on the
// editor itself rather than the window, because the app may give it any width.

import { type ComponentChildren } from 'preact';
import { useMemo, useRef, useState } from 'preact/hooks';
import { CLIP_BARS, SCALE_LABELS, NOTE_NAMES, type Clip, type Track } from '../../contracts';
import {
  addClip, assignClip, clearClip, duplicateClip, findSection, findTrack, renameClip, setClipBars, setClipNotes, setKeyLock,
} from '../../state';
import { Button, Dialog, IconButton, Menu, ROLE_LABELS, Segmented, Select, TextField, Toggle, Toolbar, ToolbarDivider, toast, type MenuItem } from '../kit';
import { PianoRoll, type RollTool } from './PianoRoll';
import { StepGrid, useWidth } from './StepGrid';
import { transposeAll } from './roll';
import { DEFAULT_SNAP, SNAP_OPTIONS, isSnap, shortenNotice, type SnapTicks } from './time';
import { type AppLike } from './types';
import './editors.css';

export interface ClipEditorProps {
  app: AppLike;
  /** Buttons other views add at the right of the toolbar (the composer's "write this part"). */
  toolbarExtra?: ComponentChildren;
}

const PREF_PREVIEW = 'editors.preview';
const PREF_SNAP = 'editors.snap';

export function ClipEditor({ app, toolbarExtra }: ClipEditorProps) {
  const { store, host } = app;
  const song = store.song.value;
  const sel = store.selection.value;
  const track = findTrack(song, sel.trackId);
  const clip = track?.clips.find((c) => c.id === sel.clipId);
  const section = findSection(song, sel.sectionId);
  const root = useRef<HTMLDivElement>(null);
  const width = useWidth(root);
  const narrow = width > 0 && width < 720;
  const [preview, setPreviewState] = useState(() => store.storage.getPref(PREF_PREVIEW, true));
  const [snap, setSnapState] = useState<SnapTicks>(() => {
    const v = store.storage.getPref<number>(PREF_SNAP, DEFAULT_SNAP);
    return isSnap(v) ? v : DEFAULT_SNAP;
  });
  const [tool, setTool] = useState<RollTool>('draw');
  const [renameOpen, setRenameOpen] = useState(false);
  const [draftName, setDraftName] = useState<{ id: string; text: string } | null>(null);
  const positionNow = useMemo(() => (host ? () => host.positionNow() : undefined), [host]);

  if (!track || !clip) {
    return (
      <div class="ag-editor" ref={root}>
        <div class="ag-ed__empty"><b>Pick a clip in the song to edit it</b></div>
      </div>
    );
  }

  const drums = track.kind === 'drums';
  const setPreview = (v: boolean) => {
    setPreviewState(v);
    store.storage.setPref(PREF_PREVIEW, v);
  };
  const setSnap = (v: SnapTicks) => {
    setSnapState(v);
    store.storage.setPref(PREF_SNAP, v);
  };

  const t = track;
  const c = clip;
  const actions = {
    newClip() {
      store.edit('New clip', (s) => addClip(s, t.id, c.bars));
      const made = findTrack(store.song.peek(), t.id)?.clips.at(-1);
      if (made && made.id !== c.id) store.select({ clipId: made.id });
    },
    duplicate() {
      const before = new Set(t.clips.map((x) => x.id));
      store.edit('Duplicate clip', (s) => duplicateClip(s, t.id, c.id));
      const made = findTrack(store.song.peek(), t.id)?.clips.find((x) => !before.has(x.id));
      if (made) store.select({ clipId: made.id });
    },
    clear() {
      if (!c.notes.length) return;
      store.edit('Clear clip', (s) => clearClip(s, t.id, c.id));
      toast('Clip cleared. Undo brings it back.');
    },
    rename(v: string) {
      store.edit('Rename clip', (s) => renameClip(s, t.id, c.id, v));
    },
    bars(b: number) {
      store.edit('Clip length', (s) => setClipBars(s, t.id, c.id, b));
      // A shorter clip drops the notes past its new end: say so, or they vanish without a sign.
      const after = findTrack(store.song.peek(), t.id)?.clips.find((x) => x.id === c.id);
      if (after && after.bars < c.bars) {
        const msg = shortenNotice(after.bars, c.notes.length - after.notes.length, drums);
        if (msg) toast(msg);
      }
    },
    transpose(steps: number, octave: boolean) {
      // Octaves are 12 semitones; a step is a scale degree of the song's key, locked or not.
      const notes = octave ? transposeAll(c.notes, steps * 12, song.key, false) : transposeAll(c.notes, steps, song.key, true);
      if (!notes) {
        toast('That would go off the keyboard', { tone: 'warn' });
        return;
      }
      store.edit(octave ? 'Transpose by octave' : 'Transpose by step', (s) => setClipNotes(s, t.id, c.id, notes));
    },
    keyLock(v: boolean) {
      store.edit(v ? 'Key lock on' : 'Key lock off', (s) => setKeyLock(s, v));
    },
    useHere() {
      if (section) store.edit('Use clip here', (s) => assignClip(s, section.id, t.id, c.id));
    },
  };

  const nameNow = draftName && draftName.id === clip.id ? draftName.text : clip.name;
  const keyName = `${NOTE_NAMES[song.key.root]} ${SCALE_LABELS[song.key.scale].toLowerCase()}`;
  const notUsed = section && section.clips[track.id] !== clip.id;
  const clipOptions = track.clips.map((x) => ({ value: x.id, label: x.name + (x.notes.length ? '' : ' (empty)') }));
  const lengthSeg = (
    <Segmented
      options={CLIP_BARS.map((b) => ({ value: b, label: String(b) }))}
      value={clip.bars}
      onChange={actions.bars}
      label="Bars"
      ariaLabel="Clip length in bars"
      caption={!narrow}
      size="sm"
    />
  );

  const moreItems: MenuItem[] = [
    { id: 'new', label: 'New clip', icon: 'plus' },
    { id: 'dup', label: 'Duplicate clip', icon: 'copy' },
    { id: 'rename', label: 'Rename clip' },
    ...(drums ? [] : [
      { id: 'up', label: 'Up a scale step', icon: 'chevronUp' as const },
      { id: 'down', label: 'Down a scale step', icon: 'chevronDown' as const },
      { id: 'octUp', label: 'Up an octave' },
      { id: 'octDown', label: 'Down an octave' },
    ]),
    { id: 'loop', label: 'Loop this section', checked: store.loopSection.value },
    { id: 'preview', label: 'Play notes as you place them', checked: preview },
    { id: 'clear', label: 'Clear clip', icon: 'trash', danger: true, disabled: !clip.notes.length },
  ];
  const onMore = (id: string) => {
    if (id === 'new') actions.newClip();
    else if (id === 'dup') actions.duplicate();
    else if (id === 'rename') {
      setDraftName({ id: clip.id, text: clip.name });
      setRenameOpen(true);
    } else if (id === 'up') actions.transpose(1, false);
    else if (id === 'down') actions.transpose(-1, false);
    else if (id === 'octUp') actions.transpose(1, true);
    else if (id === 'octDown') actions.transpose(-1, true);
    else if (id === 'preview') setPreview(!preview);
    else if (id === 'loop') store.toggleLoop();
    else if (id === 'clear') actions.clear();
  };

  const keyLockToggle = drums ? null : (
    <Toggle
      size="sm"
      icon={song.keyLock ? 'lock' : 'unlock'}
      checked={song.keyLock}
      onChange={actions.keyLock}
      label={narrow ? 'Key' : 'Key lock'}
      ariaLabel={`Key lock, ${keyName}`}
      title={`Offer only the notes of ${keyName}`}
    />
  );
  const rollTools = drums ? null : (
    <>
      <Select
        options={SNAP_OPTIONS.map((o) => ({ value: o.ticks, label: o.label }))}
        value={snap}
        onChange={(v) => isSnap(v) && setSnap(v)}
        label="Grid"
        ariaLabel="Grid snap"
        hideLabel={narrow}
        size="sm"
      />
      <Segmented
        options={[{ value: 'draw', label: 'Draw' }, { value: 'select', label: 'Select' }]}
        value={tool}
        onChange={setTool}
        label="Tool"
        ariaLabel="What a drag on empty space does"
        size="sm"
      />
    </>
  );
  const loopToggle = (
    <Toggle size="sm" icon="loop" checked={store.loopSection.value} onChange={() => store.toggleLoop()} label="Loop section" ariaLabel="Loop this section" />
  );

  return (
    <div class="ag-editor" ref={root} data-role={track.role}>
      <div class="ag-editor__head">
        <span class="ag-editor__dot" aria-hidden="true" />
        <h3 class="ag-editor__track">
          {track.name}
          <span aria-hidden="true"> / </span>
          <b>{clip.name}</b>
          <span class="ag-visually-hidden">, {ROLE_LABELS[track.role]}, {drums ? 'step grid' : 'piano roll'}</span>
        </h3>
        {notUsed && section && (
          <span class="ag-editor__note">
            {narrow ? 'Not in this section' : `Not played in ${section.name}`}
            <Button size="sm" variant="solid" onClick={actions.useHere}>Use here</Button>
          </span>
        )}
      </div>
      {narrow ? (
        <Toolbar label="Clip" class="ag-editor__bar">
          <Select options={clipOptions} value={clip.id} onChange={(id) => store.select({ clipId: id })} label="Clip" hideLabel size="sm" class="ag-editor__clipsel" />
          {lengthSeg}
          <Menu label="More clip actions" items={moreItems} onSelect={onMore} icon="more" iconOnly size="sm" align="end" />
          {rollTools}
          {keyLockToggle}
          {toolbarExtra !== undefined && <span class="ag-editor__extra">{toolbarExtra}</span>}
        </Toolbar>
      ) : (
        <Toolbar label="Clip" class="ag-editor__bar">
          <span class="ag-editor__group">
            <Select options={clipOptions} value={clip.id} onChange={(id) => store.select({ clipId: id })} label="Clip" size="sm" class="ag-editor__clipsel" />
            <IconButton icon="plus" label="New clip" size="sm" variant="ghost" onClick={actions.newClip} />
            <IconButton icon="copy" label="Duplicate clip" size="sm" variant="ghost" onClick={actions.duplicate} />
          </span>
          <TextField
            value={nameNow}
            onInput={(v) => setDraftName({ id: clip.id, text: v })}
            onCommit={(v) => { setDraftName(null); actions.rename(v); }}
            label="Clip name"
            hideLabel
            maxLength={40}
            size="sm"
            class="ag-editor__name"
          />
          {lengthSeg}
          <ToolbarDivider />
          {rollTools}
          {!drums && (
            <span class="ag-editor__group" role="group" aria-label="Transpose">
              <Button size="sm" variant="ghost" onClick={() => actions.transpose(-1, true)} aria-label="Down an octave" title="Down an octave">Oct -</Button>
              <IconButton icon="chevronDown" label="Down a scale step" size="sm" variant="ghost" onClick={() => actions.transpose(-1, false)} />
              <IconButton icon="chevronUp" label="Up a scale step" size="sm" variant="ghost" onClick={() => actions.transpose(1, false)} />
              <Button size="sm" variant="ghost" onClick={() => actions.transpose(1, true)} aria-label="Up an octave" title="Up an octave">Oct +</Button>
            </span>
          )}
          {keyLockToggle}
          {!drums && <span class="ag-editor__key" aria-hidden="true">{keyName}</span>}
          <ToolbarDivider />
          {loopToggle}
          <Toggle size="sm" checked={preview} onChange={setPreview} label="Preview" ariaLabel="Play notes as you place them" />
          <Button size="sm" variant="ghost" icon="trash" onClick={actions.clear} disabled={!clip.notes.length}>Clear</Button>
          {toolbarExtra !== undefined && <span class="ag-editor__extra">{toolbarExtra}</span>}
        </Toolbar>
      )}
      <div class="ag-editor__main">
        <EditorBody
          app={app}
          track={track}
          clip={clip}
          sectionId={sel.sectionId}
          preview={preview}
          positionNow={positionNow}
          snap={snap}
          tool={tool}
        />
      </div>
      <Dialog
        open={renameOpen && narrow}
        onClose={() => setRenameOpen(false)}
        title="Rename clip"
        variant="sheet"
        size="sm"
        actions={(
          <>
            <Button variant="ghost" onClick={() => setRenameOpen(false)}>Cancel</Button>
            <Button variant="lit" onClick={() => { actions.rename(nameNow); setRenameOpen(false); setDraftName(null); }}>Rename</Button>
          </>
        )}
      >
        <TextField value={nameNow} onInput={(v) => setDraftName({ id: clip.id, text: v })} label="Clip name" maxLength={40} />
      </Dialog>
    </div>
  );
}

function EditorBody(props: {
  app: AppLike;
  track: Track;
  clip: Clip;
  sectionId: string;
  preview: boolean;
  positionNow?: () => ReturnType<AppLike['host']['positionNow']>;
  snap: SnapTicks;
  tool: RollTool;
}) {
  const { app, track, clip } = props;
  const song = app.store.song.value;
  const common = { store: app.store, song, track, clip, sectionId: props.sectionId, preview: props.preview, positionNow: props.positionNow };
  return track.kind === 'drums'
    ? <StepGrid key={track.id} {...common} />
    : <PianoRoll key={track.id} {...common} snap={props.snap} tool={props.tool} />;
}
