// "Write this part" and "Vary this part": the composer in the clip editor's toolbar, for visitors
// who do not write music. Write opens a small panel (a popover beside the button on a wide screen,
// a sheet on a phone) with the style and how busy; its button writes the part, and pressing it
// again gives another idea. Vary is a menu: change a little or a lot. Every press is one
// store.edit, so one Undo restores what was there.
//
// Before changing it: what an action does to the song lives in logic.ts (tested in Node); this
// file only holds the choices, the counters and the panel. The counters live in this module so a
// remount (the editor's toolbar switching between its wide and narrow shapes) keeps counting, and
// they start at 0 each visit, so a visit is repeatable from the same state.

import { type ComponentChildren, createPortal } from 'preact';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { NOTE_NAMES, SCALE_LABELS, type Song } from '../../contracts';
import { STYLES, type StyleId } from '../../composer';
import { type Store } from '../../state';
import { Button, Icon, IconButton, Menu, Segmented, Select, Sheet, focusables, toast, type MenuItem } from '../kit';
import {
  DEFAULT_ENERGY, ENERGIES, ENERGY_PREF, STYLE_IDS, defaultStyle, ideaKey, isEnergy, isStyle, listWords, partName,
  previewWrite, styleHint, stylePrefKey, varyNotes, writePart, type Energy, type VaryAmount, type WritePreview,
} from './logic';
import { playFromPanel } from './play';
import { type AppLike } from './types';
import './PartActions.css';

export interface PartActionsProps {
  app: AppLike;
}

/** The style chosen for a song during this visit, by song id. */
const visitStyles = new Map<string, StyleId>();
/** The next idea's counter for each clip, by "song id|clip id", for Write and for Vary. */
const writeCounters = new Map<string, number>();
const varyCounters = new Map<string, number>();
/** The ideas written for each clip this visit (ideaKey), newest last, so Write can offer one not heard yet. */
const writtenIdeas = new Map<string, string[]>();
const IDEAS_KEPT = 8;
/** Dismisses the last message these buttons showed, so it never sits over the panel when it opens. */
let dismissLast: (() => void) | null = null;

function say(message: string, tone: 'ok' | 'warn', ms = 6500) {
  dismissLast?.();
  dismissLast = toast(message, { tone, ms });
}

function styleFor(store: Store, song: Song): StyleId {
  const visit = visitStyles.get(song.id);
  if (visit) return visit;
  const saved = store.storage.getPref<unknown>(stylePrefKey(song.id), null);
  return isStyle(saved) ? saved : defaultStyle(song.bpm);
}

function energyFor(store: Store): Energy {
  const saved = store.storage.getPref<unknown>(ENERGY_PREF, null);
  return isEnergy(saved) ? saved : DEFAULT_ENERGY;
}

/** The phone and narrow-window layout of the studio (architecture §7: below 900 px). */
const NARROW = '(max-width: 899px)';
function useNarrow(): boolean {
  const query = () => typeof matchMedia === 'function' && matchMedia(NARROW).matches;
  const [narrow, setNarrow] = useState(query);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return undefined;
    const mq = matchMedia(NARROW);
    const on = () => setNarrow(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return narrow;
}

interface Said {
  text: string;
  tone: 'ok' | 'warn';
}

export function PartActions({ app }: PartActionsProps) {
  const { store } = app;
  const song = store.song.value;
  const sel = store.selection.value;
  const preview = previewWrite(song, sel);
  const narrow = useNarrow();
  const anchor = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [style, setStyleState] = useState<StyleId>(() => styleFor(store, song));
  const [energy, setEnergyState] = useState<Energy>(() => energyFor(store));
  const [said, setSaid] = useState<Said | null>(null);
  // The song as our last action left it: Undo in the panel is offered only while nothing else has changed it.
  const [after, setAfter] = useState<Song | null>(null);
  const reasonId = useId();
  // Whether the panel was reached by keyboard (then Space presses its buttons; else Space plays),
  // and whether the keyup of a Space that played is still to be stopped.
  const spaceState = useRef({ keyboard: false, swallowUp: false });

  // Another song loaded: its own style, from this visit or the preferences.
  const songId = song.id;
  useEffect(() => {
    setStyleState(styleFor(store, store.song.peek()));
  }, [songId]);
  // A different clip: the panel's last message was about the other one.
  useEffect(() => {
    setSaid(null);
    setAfter(null);
  }, [sel.clipId, sel.trackId]);

  if (!preview) return null;

  const counterKey = `${song.id}|${sel.clipId}`;
  const setStyle = (v: StyleId) => {
    setStyleState(v);
    visitStyles.set(song.id, v);
    store.storage.setPref(stylePrefKey(song.id), v);
  };
  const setEnergy = (v: Energy) => {
    setEnergyState(v);
    store.storage.setPref(ENERGY_PREF, v);
  };

  const write = () => {
    const counter = writeCounters.get(counterKey) ?? 0;
    let outcome: ReturnType<typeof writePart> | null = null;
    store.edit('Write this part', (s) => {
      outcome = writePart(s, store.selection.peek(), { style, energy, counter, avoid: writtenIdeas.get(counterKey) });
      return outcome.song;
    });
    const out = outcome as ReturnType<typeof writePart> | null;
    if (!out) return;
    writeCounters.set(counterKey, out.used + 1);
    if (out.ok) {
      const key = ideaKey(store.song.peek(), store.selection.peek());
      writtenIdeas.set(counterKey, [...(writtenIdeas.get(counterKey) ?? []), key].slice(-IDEAS_KEPT));
    }
    setSaid({ text: out.message, tone: out.ok ? 'ok' : 'warn' });
    setAfter(out.ok ? store.song.peek() : null);
    if (narrow && out.ok) {
      // On a phone the sheet hides the editor: close it so the new part shows, and say what happened.
      setOpen(false);
      say(out.message, 'ok');
    }
  };

  const undo = () => {
    if (store.song.peek() !== after) return;
    store.undo();
    setAfter(null);
    setSaid({ text: 'Back to what was there before.', tone: 'ok' });
    // Undo is now unavailable; keep focus in the panel, on the button that writes.
    const panel = document.activeElement?.closest('.ag-pa-pop, .ag-modal');
    panel?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
  };

  const vary = (amount: VaryAmount) => {
    const key = `${song.id}|${sel.clipId}`;
    const counter = varyCounters.get(key) ?? 0;
    let outcome: ReturnType<typeof varyNotes> | null = null;
    store.edit(amount === 'little' ? 'Vary this part a little' : 'Vary this part a lot', (s) => {
      outcome = varyNotes(s, store.selection.peek(), { style, energy, amount, counter });
      return outcome.song;
    });
    const out = outcome as ReturnType<typeof varyNotes> | null;
    if (!out) return;
    varyCounters.set(key, out.used + 1);
    say(out.message, out.ok ? 'ok' : 'warn');
  };

  const close = () => setOpen(false);
  const keys = spaceRule(app, spaceState.current);
  const canUndo = after !== null && song === after;
  const wroteOnce = after !== null || (said !== null && said.tone === 'ok');

  const body = (
    <WriteBody
      preview={preview}
      song={song}
      style={style}
      energy={energy}
      onStyle={setStyle}
      onEnergy={setEnergy}
      said={said}
    />
  );
  const writeButton = (
    <Button variant="lit" icon="sparkle" onClick={write} data-autofocus="">
      {wroteOnce ? 'Write another' : 'Write it'}
    </Button>
  );
  // On a phone the sheet closes after a write, so Undo lives in the studio's own bar there.
  const actions = narrow ? (
    <span class="ag-pa__acts" data-role={preview.role} {...keys}>{writeButton}</span>
  ) : (
    <>
      <Button variant="ghost" icon="undo" disabled={!canUndo} onClick={undo}>Undo</Button>
      {writeButton}
    </>
  );

  const varyItems: MenuItem[] = [
    { id: 'little', label: 'Change a few notes' },
    { id: 'lot', label: 'Change many notes' },
  ];
  const emptyReason = 'This clip has no notes to vary yet. Write a part first.';

  return (
    <span class="ag-pa" ref={anchor} data-role={preview.role}>
      <Button
        size="sm"
        variant={open ? 'lit' : 'solid'}
        icon="sparkle"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={(e) => {
          // A click with no pointer behind it (detail 0) came from Enter or Space on the button.
          spaceState.current.keyboard = e.detail === 0;
          if (!open) {
            dismissLast?.();
            dismissLast = null;
          }
          setOpen(!open);
        }}
      >
        Write this part
      </Button>
      {preview.empty ? (
        <>
          <Button
            size="sm"
            variant="solid"
            icon="dice"
            class="ag-pa__off"
            aria-disabled="true"
            aria-describedby={reasonId}
            title={emptyReason}
            onClick={() => say(emptyReason, 'warn', 4000)}
          >
            Vary this part
          </Button>
          <span id={reasonId} class="ag-visually-hidden">{emptyReason}</span>
        </>
      ) : (
        <Menu
          label="Vary this part"
          icon="dice"
          variant="solid"
          size="sm"
          align="end"
          items={varyItems}
          onSelect={(id) => vary(id === 'lot' ? 'lot' : 'little')}
        />
      )}
      {narrow ? (
        <Sheet open={open} onClose={close} title="Write this part" size="sm" actions={actions}>
          <div class="ag-pa__sheet" data-role={preview.role} {...keys}>{body}</div>
        </Sheet>
      ) : (
        <Popover open={open} onClose={close} anchor={anchor} role={preview.role} title="Write this part" actions={actions} keys={keys}>
          {body}
        </Popover>
      )}
    </span>
  );
}

/**
 * The studio's Space rule inside the panel (src/app/shortcuts.ts leaves every dialog's keys alone):
 * Space plays or stops the song unless the panel was reached by keyboard, in which case it presses
 * the focused control as a keyboard user expects. Tab or an arrow key counts as keyboard use; a
 * pointer press in the panel does not. Both halves of the key are stopped, because a button
 * presses itself on Space's keyup in Chromium's mobile mode.
 */
function spaceRule(app: AppLike, state: { keyboard: boolean; swallowUp: boolean }) {
  const isSpace = (e: KeyboardEvent) => e.key === ' ' || e.key === 'Spacebar';
  return {
    onPointerDown: () => { state.keyboard = false; },
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === 'Tab' || e.key.startsWith('Arrow')) state.keyboard = true;
      if (!isSpace(e) || state.keyboard || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'SELECT' || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      e.preventDefault();
      state.swallowUp = true;
      // As the studio's play button: start the sound first when an engine fault stopped it.
      if (!e.repeat) playFromPanel(app, (m) => say(m, 'warn'));
    },
    onKeyUp: (e: KeyboardEvent) => {
      if (state.swallowUp && isSpace(e)) {
        state.swallowUp = false;
        e.preventDefault();
      }
    },
  };
}

function keyName(song: Song): string {
  return `${NOTE_NAMES[song.key.root]} ${SCALE_LABELS[song.key.scale].toLowerCase()}`;
}

function WriteBody(props: {
  preview: WritePreview;
  song: Song;
  style: StyleId;
  energy: Energy;
  onStyle: (v: StyleId) => void;
  onEnergy: (v: Energy) => void;
  said: Said | null;
}) {
  const { preview: p, song, style, energy, said } = props;
  const drums = p.role === 'drums';
  const facts: string[] = [];
  if (p.addsChords) facts.push(`${p.sectionName} has no chords yet, so it gets some first.`);
  else if (!drums && p.chords.length) facts.push(`It follows ${listWords(p.chords)}.`);
  if (p.changesLength) facts.push(`The clip becomes ${p.bars} ${p.bars === 1 ? 'bar' : 'bars'} long, to fit ${p.sectionName}.`);
  if (p.otherSections.length) facts.push(`It also plays in ${listWords(p.otherSections)}, so it changes there too.`);
  if (!p.empty) facts.push('It replaces the notes that are there.');
  return (
    <div class="ag-pa__body">
      <p class="ag-pa__lede">
        A new {partName(p.role)} for <b>{p.sectionName}</b>{drums ? '' : <>, in {keyName(song)}</>}.
      </p>
      <div class="ag-pa__row">
        <Select
          label="Style"
          options={STYLE_IDS.map((id) => ({ value: id, label: STYLES[id].label }))}
          value={style}
          onChange={props.onStyle}
        />
        <p class="ag-pa__blurb">{styleHint(p.role, style)}</p>
      </div>
      <Segmented
        label="How busy"
        caption
        block
        options={ENERGIES.map((e) => ({ value: e.value, label: e.label }))}
        value={energy}
        onChange={(v) => isEnergy(v) && props.onEnergy(v)}
      />
      {facts.length > 0 && (
        <ul class="ag-pa__facts">
          {facts.map((f) => <li key={f}>{f}</li>)}
        </ul>
      )}
      <p class={`ag-pa__said${said ? '' : ' ag-pa__said--empty'}`} role="status" data-tone={said?.tone}>
        {said && <span class="ag-pa__led" aria-hidden="true" />}
        {said?.text}
      </p>
    </div>
  );
}

const GAP = 6;
const EDGE = 8;

/**
 * A non-modal panel under its anchor (above when there is no room), in a portal so the editor's
 * overflow never clips it. Escape, the close button or a press outside closes it and focus goes
 * back to the button; Tab past either end closes it the same way.
 */
function Popover(props: {
  open: boolean;
  onClose: () => void;
  anchor: { current: HTMLElement | null };
  role: string;
  title: string;
  actions: ComponentChildren;
  children: ComponentChildren;
  keys: { onPointerDown: () => void; onKeyDown: (e: KeyboardEvent) => void; onKeyUp: (e: KeyboardEvent) => void };
}) {
  const { open, anchor } = props;
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const close = useRef(props.onClose);
  close.current = props.onClose;

  const trigger = () => anchor.current?.querySelector<HTMLButtonElement>('button');
  const dismiss = (refocus: boolean) => {
    close.current();
    if (refocus) trigger()?.focus();
  };

  useLayoutEffect(() => {
    const el = box.current;
    const b = trigger();
    if (!open || !el || !b) return undefined;
    const place = () => {
      const r = b.getBoundingClientRect();
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const below = window.innerHeight - r.bottom;
      const left = Math.min(window.innerWidth - EDGE - w, Math.max(EDGE, r.right - w));
      el.style.left = `${left}px`;
      if (below >= h + GAP + EDGE || below >= r.top) {
        el.style.top = `${r.bottom + GAP}px`;
        el.style.bottom = '';
        el.style.maxHeight = `${below - GAP - EDGE}px`;
      } else {
        // Grow upward from above the button, so a message appearing later does not cover it.
        el.style.top = '';
        el.style.bottom = `${window.innerHeight - r.top + GAP}px`;
        el.style.maxHeight = `${r.top - GAP - EDGE}px`;
      }
    };
    place();
    const first = el.querySelector<HTMLElement>('[data-autofocus]') ?? focusables(el)[0];
    first?.focus({ preventScroll: true });
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (box.current?.contains(t) || anchor.current?.contains(t)) return;
      // A press inside a menu or a dialog opened from here is not a press outside.
      if (t instanceof Element && t.closest('.ag-menu, .ag-modal')) return;
      dismiss(false);
    };
    // Escape while focus has fallen out of the panel (its focused control was disabled or removed).
    const onDocKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const a = document.activeElement;
      if (a && a !== document.body && a !== document.documentElement) return;
      e.preventDefault();
      dismiss(true);
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', onDocKey);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', onDocKey);
    };
  }, [open]);

  if (!open) return null;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      dismiss(true);
      return;
    }
    if (e.key !== 'Tab' || !box.current) return;
    const list = focusables(box.current);
    const at = list.indexOf(document.activeElement as HTMLElement);
    if ((e.shiftKey && at === 0) || (!e.shiftKey && at === list.length - 1)) {
      e.preventDefault();
      dismiss(true);
    }
  };

  return createPortal(
    <div
      ref={box}
      role="dialog"
      aria-labelledby={titleId}
      class="ag-pa-pop"
      data-role={props.role}
      onKeyDown={(e) => {
        onKeyDown(e);
        props.keys.onKeyDown(e);
      }}
      onKeyUp={props.keys.onKeyUp}
      onPointerDown={props.keys.onPointerDown}
    >
      <header class="ag-pa-pop__head">
        <Icon name="sparkle" size={16} class="ag-pa-pop__icon" />
        <h2 class="ag-pa-pop__title" id={titleId}>{props.title}</h2>
        <IconButton icon="close" label="Close" variant="ghost" size="sm" onClick={() => dismiss(true)} />
      </header>
      <div class="ag-pa-pop__body">{props.children}</div>
      <footer class="ag-pa-pop__foot">{props.actions}</footer>
    </div>,
    document.body,
  );
}
