// Small pieces the editor's sections share (plan T15): a name field, the unit wiring every
// Quantity gets, a link to a physics note, and a line of plain explanation.
//
// The one thing to know before changing anything: units are the visitor's, not a field's. Every
// length field shows the one length unit chosen in the app's preferences and, when the visitor
// picks another from any field's menu (or types "3 au"), changes that preference, so all
// lengths and every read-out follow. A name is the kit's `TextField` (plan T12, Rev 2); what
// this file adds to it is only when the typed text is applied.
import { type ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { type UnitPrefs } from '../../contracts/ui';
import { type Dimension } from '../../contracts/units';
import { type QuantityUnit, type UnitReference, IconButton, TextField, cx, useReadable } from '../kit';
import { type EditorContext, referenceHole } from './context';

export interface NameFieldProps {
  label: string;
  value: string;
  /** Called with the trimmed text on Enter or on leaving the field, when it differs from `value`. */
  onCommit: (text: string) => void;
  maxLength?: number;
  onEditing?: (editing: boolean) => void;
  class?: string;
}

/**
 * A name: the kit's text field, holding what is typed until it is applied. Enter or leaving the
 * field applies it, Escape puts the old text back. The kit's field reports every keystroke and
 * has no notion of leaving, so the draft and the focus are kept by the box around it (focus
 * events of the input bubble to it).
 */
export function NameField({ label, value, onCommit, maxLength = 80, onEditing, class: cls }: NameFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (text: string): void => {
    const next = text.trim();
    setDraft(null);
    if (next && next !== value) onCommit(next);
  };
  return (
    <div
      class={cx('ed-name', cls)}
      onFocusIn={() => onEditing?.(true)}
      onFocusOut={() => {
        onEditing?.(false);
        if (draft !== null) commit(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && draft !== null) {
          // Escape first gives the typed text up; only a second press reaches whatever is around.
          e.stopPropagation();
          setDraft(null);
        }
      }}
    >
      <TextField label={label} value={draft ?? value} maxLength={maxLength} onChange={setDraft} onCommit={commit} />
    </div>
  );
}

export interface UnitWiring {
  readonly unit: string;
  readonly onUnit: (id: string) => void;
}

export interface EditorUnits {
  readonly prefs: UnitPrefs;
  readonly length: UnitWiring & { readonly reference: UnitReference | null };
  readonly mass: UnitWiring;
  readonly speed: UnitWiring;
  readonly time: UnitWiring;
}

/** The props that tie a Quantity or a Vector3 to the app's unit preferences, per dimension. Redraws its caller when a preference changes. */
export function useUnits(ctx: EditorContext): EditorUnits {
  const prefs = useReadable(ctx.app.units);
  const items = useReadable(ctx.items);
  const wire = (dimension: Dimension): UnitWiring => ({ unit: prefs[dimension], onUnit: (id) => ctx.app.setUnits({ [dimension]: id }) });
  return { prefs, length: { ...wire('length'), reference: referenceHole(items, prefs) }, mass: wire('mass'), speed: wire('speed'), time: wire('time') };
}

/**
 * The wiring for one length field, measured against `reference` (a hole) or against nothing.
 * Gravitational radii only mean something beside a hole: a star's radius or an orbit about a
 * star is never offered in them, and where they are the visitor's unit such a field shows a
 * unit that suits its value instead.
 */
export function lengthFor(units: EditorUnits, reference: UnitReference | null): UnitWiring & { readonly reference: UnitReference | null } {
  return { unit: units.prefs.length === 'rg' && !reference ? 'auto' : units.length.unit, onUnit: units.length.onUnit, reference };
}

/** Temperatures are in kelvin and nothing else. */
export const KELVIN: readonly QuantityUnit[] = [{ id: 'K', label: 'K', sim: 1 }];
/** Accretion rates are in units of the Eddington rate. */
export const EDDINGTON: readonly QuantityUnit[] = [{ id: 'edd', label: 'Eddington', sim: 1, menuLabel: 'of the Eddington rate' }];

/**
 * Notes of a later plan that say the same as one of the editor's own, and say more: where the
 * build has the later one, a link goes to it. (Plan T21's notes on the tide, once it is in.)
 */
const BETTER_NOTE: Readonly<Record<string, string>> = { 'editor-tidal-radius': 'tidal-radius' };

/** A small button that opens a physics note, drawn only when the build has that note. */
export function NoteLink({ ctx, note, about }: { readonly ctx: EditorContext; readonly note: string | undefined; readonly about: string }) {
  if (!note) return null;
  const better = BETTER_NOTE[note];
  const id = better !== undefined && ctx.noteIds.has(better) ? better : note;
  if (!ctx.noteIds.has(id)) return null;
  return <IconButton icon="info" label={`About ${about}`} onClick={() => ctx.app.openNote(id)} class="ed-notelink" />;
}

/** A line of explanation under a group of controls. */
export function Fine({ children, tone }: { readonly children?: ComponentChildren; readonly tone?: 'warn' }) {
  return <p class={cx('ed-fine', tone === 'warn' && 'ed-fine--warn')}>{children}</p>;
}
