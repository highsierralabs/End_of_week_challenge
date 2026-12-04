// Small pieces the editor's sections share (plan T15): a text field for names, the unit
// wiring every Quantity gets, a link to a physics note, and a line of plain explanation.
//
// The one thing to know before changing anything: units are the visitor's, not a field's. Every
// length field shows the one length unit chosen in the app's preferences and, when the visitor
// picks another from any field's menu (or types "3 au"), changes that preference, so all
// lengths and every read-out follow. The kit has no text field of its own, so the one here
// keeps to the kit's tokens and its look of a well with a foot rule.
import { type ComponentChildren } from 'preact';
import { useId, useRef, useState } from 'preact/hooks';
import { type UnitPrefs } from '../../contracts/ui';
import { type Dimension } from '../../contracts/units';
import { type QuantityUnit, type UnitReference, IconButton, cx, useReadable } from '../kit';
import { type EditorContext, referenceHole } from './context';

export interface TextFieldProps {
  label: string;
  value: string;
  /** Called with the trimmed text on Enter or on leaving the field, when it differs from `value`. */
  onCommit: (text: string) => void;
  maxLength?: number;
  hideLabel?: boolean;
  onEditing?: (editing: boolean) => void;
  class?: string;
}

/** One line of text with a label. Enter applies it, Escape puts the old text back. */
export function TextField({ label, value, onCommit, maxLength = 80, hideLabel, onEditing, class: cls }: TextFieldProps) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const skipBlur = useRef(false);
  const commit = (text: string): void => {
    const next = text.trim();
    setDraft(null);
    if (next && next !== value) onCommit(next);
  };
  return (
    <div class={cx('ed-text', hideLabel && 'ed-text--bare', cls)}>
      <label for={id} class={hideLabel ? 'ek-sr' : 'ed-text__label'}>{label}</label>
      <input
        id={id}
        class="ed-text__input"
        type="text"
        autocomplete="off"
        spellcheck={false}
        maxLength={maxLength}
        value={draft ?? value}
        onInput={(e) => setDraft(e.currentTarget.value)}
        onFocus={() => onEditing?.(true)}
        onBlur={(e) => {
          onEditing?.(false);
          if (skipBlur.current) { skipBlur.current = false; return; }
          if (draft !== null) commit(e.currentTarget.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit(e.currentTarget.value);
          else if (e.key === 'Escape' && draft !== null) {
            // Escape first gives the typed text up; only a second press reaches whatever is around.
            e.stopPropagation();
            setDraft(null);
          }
        }}
      />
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
