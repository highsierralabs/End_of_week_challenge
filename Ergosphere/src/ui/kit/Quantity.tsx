// Quantity: a number with a unit menu, the control the editor is made of (plan T12). It shows a
// sim-unit value in a unit of the visitor's choice; typing takes plain and scientific notation
// and a unit's name ("3 au"); the menu converts what is shown without changing the value; arrow
// keys and dragging the label step it by its own magnitude; an optional slider sits under it.
//
// The one thing to know before changing anything: all the behaviour is `reduceQuantity` in
// quantity-core.ts, which is pure and tested; this file only draws its state and turns events into
// its actions. The state lives in a ref and is brought up to date during render (a new value
// from the owner, a new unit), so there is never a frame that shows the old value in the new
// unit. While the field has focus its text belongs to the visitor: a live value does not
// rewrite it, and the owner's value is read again when they leave.
import { type TargetedKeyboardEvent, type TargetedPointerEvent } from 'preact';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { type Readable } from '../../contracts/ui';
import { Icon } from './icons';
import {
  type QuantityAction,
  type QuantityConfig,
  type QuantityDimension,
  type QuantityState,
  type QuantityUnit,
  type UnitReference,
  NO_UNIT,
  autoUnit,
  formatQuantity,
  initQuantity,
  reduceQuantity,
  shownValue,
  unitsFor,
} from './quantity-core';
import { type SliderScale } from './scale';
import { Slider } from './Slider';
import { cx, useReadable } from './util';
import './quantity.css';

/** The id that means "choose a unit that suits the value". */
export const AUTO_UNIT = 'auto';

export interface UnitSelectProps {
  /** The chosen unit's id, or 'auto'. */
  value: string;
  onChange: (id: string) => void;
  units: readonly QuantityUnit[];
  /** Accessible name ("Unit of mass"). */
  label: string;
  /** When given, "auto" is offered, and this is the unit it resolves to now. */
  auto?: QuantityUnit | null;
  disabled?: boolean;
  class?: string;
}

/** What the closed menu shows for a unit: its label, or its name where the label is only a sign. */
const faceOf = (u: QuantityUnit): string => (u.tight ? u.menuLabel ?? u.label : u.label);

/**
 * The unit menu of a Quantity, also used by Vector3 for the unit its three fields share. It is
 * the browser's own <select>, invisible, laid over words this component draws: so the closed
 * menu is exactly as wide as the chosen unit's label and can say "auto" quietly, while the
 * open menu, the keyboard and a phone's picker are the browser's.
 */
export function UnitSelect({ value, onChange, units, label, auto, disabled, class: cls }: UnitSelectProps) {
  const isAuto = value === AUTO_UNIT && !!auto;
  const shown = isAuto ? auto : units.find((u) => u.id === value) ?? units[0];
  return (
    <span class={cx('ek-q__unit', cls)} data-disabled={disabled ? 'true' : undefined}>
      <select aria-label={label} value={value} disabled={disabled} onChange={(e) => onChange((e.currentTarget as HTMLSelectElement).value)}>
        {auto && <option value={AUTO_UNIT}>{`auto (${auto.menuLabel ?? auto.label})`}</option>}
        {units.map((u) => <option key={u.id} value={u.id}>{u.menuLabel ?? u.label}</option>)}
      </select>
      <span class="ek-q__unitface" aria-hidden="true">
        {isAuto && <span class="ek-q__auto">auto</span>}
        <span class="ek-q__unitname">{shown ? faceOf(shown) : ''}</span>
        <Icon name="chevron" class="ek-q__chevron" />
      </span>
    </span>
  );
}

export interface QuantitySlider {
  /** Ends of the track, in sim units. */
  readonly min: number;
  readonly max: number;
  /** 'log' for a range of several decades. */
  readonly scale?: SliderScale;
}

export interface QuantityProps {
  /** Visible label; also the accessible name unless `name` is given. */
  label: string;
  /** The value in sim units, or a `Readable` of it for a value that moves by itself. */
  value: number | Readable<number>;
  /** Called with the new sim-unit value. Leave out for a field that only shows. */
  onChange?: (sim: number) => void;
  dimension?: QuantityDimension;
  /** Offer exactly these units instead of the dimension's. */
  units?: readonly QuantityUnit[];
  /** The unit to show: an id, or 'auto'. Leave out and the field keeps its own choice, starting at 'auto'. */
  unit?: string;
  /** Told when the visitor chooses a unit, from the menu or by typing its name. */
  onUnit?: (id: string) => void;
  /** A hole whose gravitational radius lengths may be measured in. */
  reference?: UnitReference | null;
  /** Least and greatest value, in sim units. A value outside is clamped, with a notice. */
  min?: number;
  max?: number;
  /** Significant figures shown. */
  digits?: number;
  /** Least step of an arrow key or a scrub, in sim units (see `nudgeValue`). */
  stepFloor?: number;
  slider?: QuantitySlider;
  /** 'menu' (the default) offers the units; 'text' only names the unit; 'none' shows no unit (a group names it). */
  unitDisplay?: 'menu' | 'text' | 'none';
  /** Accessible name when the visible label is too short to stand alone ("Position x" for "x"). */
  name?: string;
  hideLabel?: boolean;
  /** One line under the field. */
  hint?: string;
  disabled?: boolean;
  /** 'row': label beside the field. 'stack': label above. 'bare': a short label inside the field's edge. */
  layout?: 'row' | 'stack' | 'bare';
  /** Told when the visitor starts and stops changing the value (focus, scrub, slider drag). */
  onEditing?: (editing: boolean) => void;
  class?: string;
}

/** CSS pixels of drag for one step, and before a press on the label counts as a drag. */
const SCRUB_PX = 5;
const SCRUB_START_PX = 3;
/** Milliseconds after an edit before the owner's value is read back (see `settleSoon`). */
const SETTLE_MS = 400;

export function Quantity(props: QuantityProps) {
  const { label, onChange, dimension = 'none', reference, min, max, digits, stepFloor, slider, unitDisplay = 'menu', name, hideLabel, hint, disabled, layout = 'row', onEditing } = props;
  const id = useId();
  const live = useReadable(props.value);
  const input = useRef<HTMLInputElement>(null);
  const [, redraw] = useState(0);

  const refMass = reference?.mass;
  const refName = reference?.name;
  const units = useMemo(
    () => props.units ?? unitsFor(dimension, refMass !== undefined && refName !== undefined ? { mass: refMass, name: refName } : null),
    [props.units, dimension, refMass, refName],
  );
  const config = useMemo<QuantityConfig>(() => ({ units, min, max, digits, stepFloor }), [units, min, max, digits, stepFloor]);

  const [ownUnit, setOwnUnit] = useState(AUTO_UNIT);
  const wanted = props.unit ?? ownUnit;
  const canAuto = !props.units && dimension !== 'none' && dimension !== 'angle';
  const autoNow = (sim: number): QuantityUnit => (canAuto ? autoUnit(sim, dimension, reference) : units[0] ?? NO_UNIT);

  const state = useRef<QuantityState | null>(null);
  const seen = useRef(live);
  const latest = useRef(live);
  latest.current = live;
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busy = useRef(false);
  const scrub = useRef<{ x: number; applied: number; moved: boolean; pointer: number } | null>(null);

  // Bring the state up to date with the owner during render: first use, a new value, a new unit.
  let s = state.current ?? initQuantity(live, wanted === AUTO_UNIT ? autoNow(live).id : wanted, config);
  if (!Object.is(seen.current, live)) {
    seen.current = live;
    s = reduceQuantity(s, { type: 'sync', sim: live }, config);
  }
  // An automatic unit holds still while the visitor is at work: a value that crosses from
  // kilometres to astronomical units under the cursor would be a different number mid-drag.
  const unitId = wanted === AUTO_UNIT ? (s.focused || busy.current ? s.unitId : autoNow(s.sim).id) : wanted;
  s = reduceQuantity(s, { type: 'unit', unitId }, config);
  if (!units.some((u) => u.id === s.unitId)) s = initQuantity(s.sim, units[0]?.id ?? NO_UNIT.id, config);
  state.current = s;
  const unit = units.find((u) => u.id === s.unitId) ?? NO_UNIT;

  const act = (action: QuantityAction): void => {
    const prev = state.current;
    if (!prev) return;
    const next = reduceQuantity(prev, action, config);
    if (next === prev) return;
    state.current = next;
    redraw((n) => n + 1);
    if (next.unitId !== prev.unitId && action.type !== 'unit') chooseUnit(next.unitId, false);
    // Rev 5: the reducer never holds a value that is not finite; this keeps one from leaving anyway.
    if (!Object.is(next.sim, prev.sim) && action.type !== 'sync' && Number.isFinite(next.sim)) onChange?.(next.sim);
  };
  const chooseUnit = (unitChosen: string, apply = true): void => {
    if (props.unit === undefined) setOwnUnit(unitChosen);
    props.onUnit?.(unitChosen);
    if (apply && unitChosen !== AUTO_UNIT) act({ type: 'unit', unitId: unitChosen });
    else redraw((n) => n + 1);
  };
  // After the visitor has finished, take the owner's word for the value in case it did not
  // accept ours. Not at once: a store that answers through the simulation worker needs a moment,
  // and the field must not flash the old value while it does.
  const settleSoon = (): void => {
    if (settle.current !== null) clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      settle.current = null;
      const cur = state.current;
      if (cur && !cur.focused && !busy.current) act({ type: 'sync', sim: latest.current });
    }, SETTLE_MS);
  };
  const setBusy = (on: boolean): void => {
    if (busy.current === on) return;
    busy.current = on;
    if (!state.current?.focused) onEditing?.(on);
    if (!on) settleSoon();
  };

  // Select the whole number on focus, after the text has grown to its full digits.
  const focused = s.focused;
  useLayoutEffect(() => {
    if (focused && input.current && document.activeElement === input.current) input.current.select();
  }, [focused]);
  // On unmount only: stop the timer, and do not leave the owner thinking an edit is going on.
  useEffect(() => () => {
    if (settle.current !== null) clearTimeout(settle.current);
    if (busy.current || state.current?.focused) onEditing?.(false);
  }, []);

  const readOnly = !onChange;
  const onKeyDown = (e: TargetedKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      act({ type: 'commit' });
      e.currentTarget.select();
    } else if (e.key === 'Escape') {
      const cur = state.current;
      if (cur && (cur.dirty || cur.error)) {
        // Escape first gives the typed text up; only a second press reaches a dialog around it.
        e.stopPropagation();
        act({ type: 'cancel' });
      }
    } else if (!readOnly && (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'PageUp' || e.key === 'PageDown')) {
      e.preventDefault();
      const up = e.key === 'ArrowUp' || e.key === 'PageUp';
      const scale = e.key.startsWith('Page') || e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
      act({ type: 'nudge', steps: up ? 1 : -1, scale });
    }
  };

  // Dragging the label scrubs the value; a plain click on it still focuses the field.
  const canScrub = !readOnly && !disabled;
  const onScrubDown = (e: TargetedPointerEvent<HTMLLabelElement>) => {
    if (!canScrub || (e.pointerType === 'mouse' && e.button !== 0)) return;
    scrub.current = { x: e.clientX, applied: 0, moved: false, pointer: e.pointerId };
  };
  const onScrubMove = (e: TargetedPointerEvent<HTMLLabelElement>) => {
    const g = scrub.current;
    if (!g || g.pointer !== e.pointerId) return;
    const dx = e.clientX - g.x;
    if (!g.moved) {
      if (Math.abs(dx) < SCRUB_START_PX) return;
      g.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      setBusy(true);
    }
    const steps = Math.trunc(dx / SCRUB_PX);
    if (steps !== g.applied) {
      act({ type: 'nudge', steps: steps - g.applied, scale: e.shiftKey ? 10 : e.altKey ? 0.1 : 1 });
      g.applied = steps;
    }
  };
  const onScrubEnd = (e: TargetedPointerEvent<HTMLLabelElement>) => {
    const g = scrub.current;
    if (!g || g.pointer !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    // Keep the gesture until the click that follows a drag has been swallowed.
    if (g.moved) { setBusy(false); setTimeout(() => { if (scrub.current === g) scrub.current = null; }, 0); } else scrub.current = null;
  };

  const message = s.error ?? s.notice;
  const shown = shownValue(s, config);
  const described = cx(message && `${id}-m`, hint && `${id}-h`) || undefined;
  const offerMenu = unitDisplay === 'menu' && units.length > 1;

  return (
    <div class={cx('ek-q', `ek-q--${layout}`, props.class)} data-invalid={s.error ? 'true' : undefined} data-noted={!s.error && s.notice ? 'true' : undefined} data-disabled={disabled ? 'true' : undefined}>
      <label
        for={`${id}-i`}
        class={hideLabel ? 'ek-sr' : cx('ek-q__label', canScrub && 'ek-q__label--scrub')}
        onPointerDown={onScrubDown}
        onPointerMove={onScrubMove}
        onPointerUp={onScrubEnd}
        onPointerCancel={onScrubEnd}
        onClick={(e) => { if (scrub.current?.moved) { e.preventDefault(); scrub.current = null; } }}
      >
        {label}
      </label>
      <div class="ek-q__main">
        <div class="ek-q__field">
          <input
            ref={input}
            id={`${id}-i`}
            class="ek-q__input ek-num"
            type="text"
            role="spinbutton"
            autocomplete="off"
            autocapitalize="off"
            spellcheck={false}
            aria-label={name}
            aria-valuenow={shown}
            aria-valuetext={formatQuantity(s.sim, unit, digits ?? 4)}
            aria-valuemin={min !== undefined ? min / unit.sim : undefined}
            aria-valuemax={max !== undefined ? max / unit.sim : undefined}
            aria-invalid={s.error ? 'true' : undefined}
            aria-describedby={described}
            aria-readonly={readOnly ? 'true' : undefined}
            readOnly={readOnly}
            disabled={disabled}
            value={s.text}
            onInput={(e) => act({ type: 'input', text: e.currentTarget.value })}
            onFocus={() => { if (!busy.current) onEditing?.(true); act({ type: 'focus' }); }}
            onBlur={() => {
              act({ type: 'blur' });
              settleSoon();
              if (!busy.current) onEditing?.(false);
            }}
            onKeyDown={onKeyDown}
          />
          {offerMenu
            ? <UnitSelect value={wanted === AUTO_UNIT && canAuto ? AUTO_UNIT : s.unitId} onChange={chooseUnit} units={units} label={`Unit of ${name ?? label}`} auto={canAuto ? autoNow(s.sim) : null} disabled={disabled} />
            : unit.label && unitDisplay !== 'none' && <span class="ek-q__unitlabel">{unit.menuLabel ?? unit.label}</span>}
        </div>
        {slider && !readOnly && (
          <Slider
            class="ek-q__slider"
            label={`${name ?? label}, slider`}
            hideLabel
            value={s.sim}
            min={slider.min}
            max={slider.max}
            scale={slider.scale ?? 'linear'}
            disabled={disabled}
            valueText={(v) => formatQuantity(v, unit, 3)}
            onChange={(v) => act({ type: 'set', sim: v })}
            onGesture={setBusy}
          />
        )}
        {/* Rev 4: an error (red, the field marked) or a note that the value was changed for the visitor (a clamp, text put back), never quiet. */}
        <div id={`${id}-m`} class={cx('ek-q__msg', s.error ? 'ek-q__msg--error' : s.notice && 'ek-q__msg--note')} role="status">
          {message && <Icon name={s.error ? 'alert' : 'info'} class="ek-q__msgicon" />}
          {message}
        </div>
        {hint && <div id={`${id}-h`} class="ek-q__hint">{hint}</div>}
      </div>
    </div>
  );
}
