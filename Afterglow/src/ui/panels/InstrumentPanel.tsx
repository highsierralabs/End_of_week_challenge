// InstrumentPanel: the selected track's instrument (architecture section 7, plan T16). A header
// in the track's role colour (track, instrument kind, preset browser), then the instrument drawn
// from its ParamSpec table: the analog synth as groups in signal order with live drawings, the
// drum machine one lane at a time behind twelve lane pads, the FM synth around its routing
// diagram one operator at a time. Synths get the arpeggiator and a keyboard strip; the computer
// keys A W S E D F T G Y H U J K play while the panel has focus.
//
// Before changing it: a control moving calls store.nudgeParam (sound only) and its release one
// store.edit, so a drag is one undo step. Changing the kind asks first when it would lose the
// track's own sound or notes. Live notes started here must all be released: on key up, pointer
// up, focus leaving the panel, a track change and unmount.

import { type TargetedFocusEvent, type TargetedKeyboardEvent } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  DRUM_LANES,
  DRUM_LANE_LABELS,
  INSTRUMENT_KINDS,
  type ArpSettings,
  type InstrumentKind,
  type ParamSpec,
  type Song,
  type Track,
} from '../../contracts';
import { REGISTRY } from '../../dsp/registry';
import { setArp, setTrackKind, setTrackParam, setTrackParams } from '../../state';
import { Button, Dialog, Segmented, Select, groupParams } from '../kit';
import { ArpGroup } from './ArpGroup';
import { FmDiagram } from './FmDiagram';
import { Group } from './Group';
import {
  CHROMATIC_KEYS,
  KIND_LABELS,
  KIND_NAMES,
  auditionPhrase,
  baseOctave,
  computerKeyNote,
  differsFromPreset,
  kindChangeLosses,
  laneOf,
  laneSpecs,
  operatorNumbers,
  operatorOf,
  operatorSpecs,
} from './helpers';
import { useWidth, windowWidth } from './hooks';
import { KeyStrip } from './KeyStrip';
import { LanePads, flashPad } from './LanePads';
import { PresetBar } from './PresetBar';
import { type Preset, presetsFor } from './presetSource';
import { type PanelProps } from './types';
import './panels.css';

/** Below this width the panel takes its phone shape. */
export const NARROW = 700;

export function InstrumentPanel({ app }: PanelProps) {
  const song = app.store.song.value;
  const trackId = app.store.selection.value.trackId;
  const track = song.tracks.find((t) => t.id === trackId) ?? song.tracks[0];
  if (!track) return null;
  // Keyed by track: lane, operator and folds start fresh, and held notes are released.
  return <Instrument key={track.id} app={app} song={song} track={track} />;
}

function coarse(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
}

function Instrument({ app, song, track }: PanelProps & { song: Song; track: Track }) {
  const { store, host } = app;
  const root = useRef<HTMLElement>(null);
  const width = useWidth(root, windowWidth());
  const narrow = width < NARROW;
  const cell = coarse() ? 68 : 64;
  const fit = Math.max(2, Math.floor((width - 44) / cell));
  const specs = REGISTRY.instruments[track.kind].params;

  const [octave, setOctave] = useState(0);
  const [held, setHeld] = useState<ReadonlySet<number>>(new Set());
  const [open, setOpen] = useState<string | null>(null);
  const [lane, setLane] = useState(0);
  const [op, setOp] = useState(1);
  const [pending, setPending] = useState<InstrumentKind | null>(null);
  const keyNotes = useRef(new Map<string, number>());
  const sounding = useRef(new Set<number>());
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const phraseNotes = useRef(new Set<number>());
  const pads = useRef<HTMLDivElement | null>(null);

  const base = Math.max(0, Math.min(108, baseOctave(track.role) + 12 * octave));

  // ---- Sound: live notes and auditions.
  const press = (pitch: number, velocity: number) => {
    store.audition(track.id, pitch, velocity);
    if (track.kind === 'drums') {
      flashPad(pads.current, pitch, velocity);
      return;
    }
    sounding.current.add(pitch);
    setHeld(new Set(sounding.current));
  };
  const release = (pitch: number) => {
    if (track.kind === 'drums') return;
    store.release(track.id, pitch);
    sounding.current.delete(pitch);
    setHeld(new Set(sounding.current));
  };
  const releaseAll = () => {
    for (const p of sounding.current) store.release(track.id, p);
    sounding.current.clear();
    keyNotes.current.clear();
    setHeld(new Set());
  };
  // The audition phrase's notes that have started and not yet been released. Cancelling the
  // phrase (another preset, another instrument, another track, leaving the panel) clears its
  // timers, so a note-off still waiting would never come: these are released by hand instead.
  const stopPhrase = () => {
    for (const t of timers.current) clearTimeout(t);
    timers.current = [];
    for (const p of phraseNotes.current) store.release(track.id, p);
    phraseNotes.current.clear();
  };
  const audition = (kind: InstrumentKind) => {
    stopPhrase();
    releaseAll();
    for (const n of auditionPhrase(kind, track.role, song.key)) {
      timers.current.push(setTimeout(() => {
        store.audition(track.id, n.pitch, n.velocity);
        if (kind === 'drums') flashPad(pads.current, n.pitch, n.velocity);
        else phraseNotes.current.add(n.pitch);
      }, n.at));
      if (kind !== 'drums') {
        timers.current.push(setTimeout(() => {
          phraseNotes.current.delete(n.pitch);
          store.release(track.id, n.pitch);
        }, n.at + n.len));
      }
    }
  };
  useEffect(() => () => {
    stopPhrase();
    for (const p of sounding.current) store.release(track.id, p);
    sounding.current.clear();
  }, []);

  // Pads light when the song plays them.
  useEffect(() => {
    if (track.kind !== 'drums') return undefined;
    return host.onFrame((frame) => {
      const index = store.song.peek().tracks.findIndex((t) => t.id === track.id);
      for (const [t, lane, v] of frame.noteOns) if (t === index) flashPad(pads.current, lane, v);
    });
  }, [host, track.kind, track.id]);

  // ---- Editing.
  const nameOf = (id: string) => {
    const s = specs.find((p) => p.id === id);
    return s ? `${s.group} ${s.label.toLowerCase()}` : id;
  };
  const onInput = (id: string, v: number) => store.nudgeParam(track.id, id, v);
  const onCommit = (id: string, v: number) => store.edit(`Set ${nameOf(id)}`, (s) => setTrackParam(s, track.id, id, v));
  const onArp = (fields: Partial<ArpSettings>, label: string) => store.edit(label, (s) => setArp(s, track.id, fields));

  const presets = presetsFor(track.kind, track.role);
  const current = presets.find((p) => p.name === track.preset);
  const changed = current ? differsFromPreset(specs, track.params, current.params) : false;
  const pick = (p: Preset) => {
    store.edit(`Sound ${p.name}`, (s) => {
      let next = setTrackParams(s, track.id, p.params, p.name);
      if (p.arp && track.kind !== 'drums') next = setArp(next, track.id, p.arp);
      return next;
    });
    audition(track.kind);
  };
  const changeKind = (kind: InstrumentKind) => {
    const first = presetsFor(kind, track.role)[0];
    stopPhrase();
    releaseAll();
    store.edit(`Instrument ${KIND_NAMES[kind]}`, (s) => {
      let next = setTrackKind(s, track.id, kind);
      if (first) next = setTrackParams(next, track.id, first.params, first.name);
      if (first?.arp && kind !== 'drums') next = setArp(next, track.id, first.arp);
      return next;
    });
    setPending(null);
    audition(kind);
  };
  const askKind = (kind: InstrumentKind) => {
    if (kind === track.kind) return;
    if (kindChangeLosses(track, kind).length > 0) setPending(kind);
    else changeKind(kind);
  };

  // ---- Computer keys.
  const formField = (el: EventTarget | null) => el instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName);
  const onKeyDown = (e: TargetedKeyboardEvent<HTMLElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey || formField(e.target)) return;
    const k = e.key.toLowerCase();
    if (track.kind === 'drums') {
      const i = (CHROMATIC_KEYS as readonly string[]).indexOf(k);
      if (i < 0 || i > 11) return;
      e.preventDefault();
      if (e.repeat) return;
      setLane(i);
      press(i, 0.85);
      return;
    }
    if (k === 'z' || k === 'x') {
      e.preventDefault();
      if (!e.repeat) setOctave((o) => Math.max(-3, Math.min(3, o + (k === 'z' ? -1 : 1))));
      return;
    }
    const pitch = computerKeyNote(k, base, song.keyLock, song.key);
    if (pitch === null) return;
    e.preventDefault();
    if (e.repeat || keyNotes.current.has(k)) return;
    keyNotes.current.set(k, pitch);
    press(pitch, 0.8);
  };
  const onKeyUp = (e: TargetedKeyboardEvent<HTMLElement>) => {
    const k = e.key.toLowerCase();
    const pitch = keyNotes.current.get(k);
    if (pitch === undefined) return;
    keyNotes.current.delete(k);
    release(pitch);
  };
  const onFocusOut = (e: TargetedFocusEvent<HTMLElement>) => {
    const next = e.relatedTarget as Node | null;
    if (!next || !root.current?.contains(next)) {
      for (const [, p] of keyNotes.current) release(p);
      keyNotes.current.clear();
    }
  };

  // ---- Layout.
  const fold = (name: string, first: boolean) => ({
    collapsible: narrow,
    open: open === null ? first : open === name,
    onToggle: () => setOpen((o) => ((o === null ? first : o === name) ? '' : name)),
  });
  const group = (title: string, list: readonly ParamSpec[], opts: { first?: boolean; namePrefix?: string; foldable?: boolean; key?: string } = {}) => (
    <Group
      key={opts.key ?? title}
      title={title}
      specs={list}
      values={track.params}
      onInput={onInput}
      onCommit={onCommit}
      maxCols={narrow ? fit : 6}
      namePrefix={opts.namePrefix}
      {...(opts.foldable === false ? {} : fold(title, !!opts.first))}
    />
  );

  let body;
  if (track.kind === 'drums') {
    const laneLabel = DRUM_LANE_LABELS[DRUM_LANES[lane] ?? 'kick'];
    const rest = groupParams(specs.filter((s) => laneOf(s.id) < 0));
    body = (
      <>
        <LanePads selected={lane} onSelect={setLane} onPlay={press} padsRef={(el) => (pads.current = el)} />
        <div class="agp-flow">
          <Group
            key={`lane-${lane}`}
            title={laneLabel}
            specs={laneSpecs(specs, lane)}
            values={track.params}
            onInput={onInput}
            onCommit={onCommit}
            size={narrow ? 'md' : 'lg'}
            maxCols={narrow ? fit : 8}
            class="agp-group--lane"
          />
          {rest.map((g) => group(g.group, g.specs))}
        </div>
      </>
    );
  } else if (track.kind === 'fm') {
    const ops = operatorNumbers(specs);
    const rest = groupParams(specs.filter((s) => operatorOf(s.id) === 0));
    const algoGroup = rest.find((g) => g.specs.some((s) => s.id === 'algo'));
    const others = rest.filter((g) => g !== algoGroup);
    const value = (id: string, fallback: number) => {
      const s = specs.find((p) => p.id === id);
      return s ? (track.params[id] ?? s.def) : fallback;
    };
    const opSpecs = operatorSpecs(specs, op);
    const pick3 = (suffixes: string[]) => opSpecs.filter((s) => suffixes.includes(s.id.slice(s.id.indexOf('.') + 1)));
    const pitch = pick3(['ratio', 'hz', 'fine']);
    const env = pick3(['a', 'd', 's', 'r']);
    const level = opSpecs.filter((s) => !pitch.includes(s) && !env.includes(s));
    const ratioSpec = opSpecs.find((s) => s.id.endsWith('.ratio'));
    const fixed = ratioSpec ? Math.round(value(ratioSpec.id, 0)) === ratioSpec.max : true;
    const hzId = `op${op}.hz`;
    body = (
      <div class="agp-flow">
        {algoGroup && (
          <Group title={algoGroup.group} specs={algoGroup.specs} values={track.params} onInput={onInput} onCommit={onCommit} maxCols={narrow ? fit : 4} class="agp-group--algo">
            <FmDiagram
              algo={value('algo', 0)}
              feedback={value('feedback', 0)}
              levels={ops.map((n) => value(`op${n}.level`, 1))}
              selected={op}
              onSelect={setOp}
            />
          </Group>
        )}
        <div class="agp-op" role="group" aria-label={`Operator ${op}`}>
          <Segmented
            size="sm"
            caption
            label="Operator"
            ariaLabel="Operator shown"
            options={ops.map((n) => ({ value: n, label: String(n) }))}
            value={op}
            onChange={setOp}
            class="agp-op__pick"
          />
          <div class="agp-op__groups">
            <Group key={`p${op}`} title={`Op ${op} pitch`} namePrefix={`Operator ${op}`} specs={pitch} values={track.params} onInput={onInput} onCommit={onCommit} maxCols={narrow ? fit : 3} inactive={fixed ? [] : [hzId]} />
            <Group key={`l${op}`} title={`Op ${op} level`} namePrefix={`Operator ${op}`} specs={level} values={track.params} onInput={onInput} onCommit={onCommit} maxCols={narrow ? fit : 3} />
            <Group key={`e${op}`} title={`Op ${op} envelope`} namePrefix={`Operator ${op}`} specs={env} values={track.params} onInput={onInput} onCommit={onCommit} maxCols={narrow ? fit : 4} />
          </div>
        </div>
        {others.map((g) => group(g.group, g.specs))}
        <ArpGroup arp={track.arp} onChange={onArp} {...fold('Arpeggiator', false)} />
      </div>
    );
  } else {
    const groups = groupParams(specs);
    body = (
      <div class="agp-flow">
        {groups.map((g, i) => group(g.group, g.specs, { first: i === 0 }))}
        <ArpGroup arp={track.arp} onChange={onArp} {...fold('Arpeggiator', false)} />
      </div>
    );
  }

  const losses = pending ? kindChangeLosses(track, pending) : [];
  return (
    <section
      ref={root}
      class={`agp-inst ${narrow ? 'agp-narrow' : ''}`}
      data-role={track.role}
      data-kind={track.kind}
      aria-label="Instrument"
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      onFocusOut={onFocusOut}
    >
      <header class="agp-head">
        <div class="agp-head__track">
          <span class="agp-head__swatch" aria-hidden="true" />
          <Select
            label="Track"
            hideLabel
            options={song.tracks.map((t) => ({ value: t.id, label: t.name }))}
            value={track.id}
            onChange={(id) => store.select({ trackId: id })}
            class="agp-head__trackpick"
          />
        </div>
        <Segmented<InstrumentKind>
          size="sm"
          label="Instrument"
          options={INSTRUMENT_KINDS.map((k) => ({ value: k, label: KIND_LABELS[k] }))}
          value={track.kind}
          onChange={askKind}
          class="agp-head__kind"
        />
        <PresetBar
          presets={presets}
          current={current}
          name={track.preset}
          changed={changed}
          role={track.role}
          kindName={KIND_NAMES[track.kind]}
          onPick={pick}
          onRevert={() => current && pick(current)}
        />
      </header>
      <div class="agp-inst__body">{body}</div>
      {track.kind !== 'drums' && (
        <KeyStrip
          base={base}
          keyLock={song.keyLock}
          songKey={song.key}
          narrow={narrow}
          held={held}
          onPress={press}
          onRelease={release}
          onOctave={(d) => setOctave((o) => Math.max(-3, Math.min(3, o + d)))}
        />
      )}
      <Dialog
        open={pending !== null}
        onClose={() => setPending(null)}
        title="Change the instrument?"
        size="sm"
        actions={
          <>
            <Button variant="ghost" onClick={() => setPending(null)}>Keep the {KIND_NAMES[track.kind]}</Button>
            <Button tone="warn" onClick={() => pending && changeKind(pending)} data-autofocus>
              Change to {pending ? KIND_NAMES[pending] : ''}
            </Button>
          </>
        }
      >
        <div class="agp-confirm">
          {losses.includes('sound') && <p>This track's own sound settings are replaced by the {pending ? KIND_NAMES[pending] : ''}'s first sound.</p>}
          {losses.includes('notes') && (
            <p>{pending === 'drums' ? 'Its notes become drum hits, and notes above the twelve drum lanes all land on the last lane.' : 'Its drum hits become very low notes.'}</p>
          )}
          <p class="agp-confirm__undo">Undo brings it all back.</p>
        </div>
      </Dialog>
    </section>
  );
}
