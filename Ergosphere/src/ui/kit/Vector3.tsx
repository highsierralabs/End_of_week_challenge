// Vector3: a position or a velocity as three Quantity fields that share one unit, or as a size
// and a direction (plan T12).
//
// The one thing to know before changing anything: the three fields show one unit, chosen from
// the vector's length and not from each component, or x would read in astronomical units
// beside y in kilometres. In the size-and-direction form the direction is remembered here
// while the size is zero (vector.ts says why). Components step with a floor of one hundredth
// of the vector's length, so an arrow key can carry a coordinate through zero.
import { useId, useRef, useState } from 'preact/hooks';
import { type Vec3 } from '../../contracts/math';
import { type Readable } from '../../contracts/ui';
import { Segmented } from './Choice';
import { AUTO_UNIT, Quantity, UnitSelect } from './Quantity';
import { type QuantityDimension, type QuantityUnit, type UnitReference, NO_UNIT, autoUnit, unitsFor } from './quantity-core';
import { cx, useReadable } from './util';
import { type Polar, DEFAULT_DIRECTION, fromPolar, toPolar, wrapTurn } from './vector';
import './quantity.css';

export type VectorForm = 'components' | 'polar';

export interface Vector3Props {
  /** Visible label and the group's accessible name ("Position"). */
  label: string;
  /** The vector in sim units, or a `Readable` of it. */
  value: Vec3 | Readable<Vec3>;
  /** Called with the whole new vector. Leave out for a vector that only shows. */
  onChange?: (value: Vec3) => void;
  dimension?: QuantityDimension;
  /** The unit all three fields show: an id or 'auto'. Leave out and the control keeps its own choice. */
  unit?: string;
  onUnit?: (id: string) => void;
  reference?: UnitReference | null;
  digits?: number;
  /** Which form to show. Leave out and the control keeps its own choice, starting with components. */
  form?: VectorForm;
  onForm?: (form: VectorForm) => void;
  disabled?: boolean;
  onEditing?: (editing: boolean) => void;
  class?: string;
}

const AXES = ['x', 'y', 'z'] as const;
const FORMS = [
  { value: 'components', label: 'x, y, z' },
  { value: 'polar', label: 'Size and direction' },
] as const;

export function Vector3({ label, value, onChange, dimension = 'none', unit, onUnit, reference, digits, form, onForm, disabled, onEditing, class: cls }: Vector3Props) {
  const id = useId();
  const v = useReadable(value);
  const [ownUnit, setOwnUnit] = useState(AUTO_UNIT);
  const [ownForm, setOwnForm] = useState<VectorForm>('components');
  const direction = useRef(DEFAULT_DIRECTION);

  const units = unitsFor(dimension, reference);
  const wanted = unit ?? ownUnit;
  const canAuto = dimension !== 'none' && dimension !== 'angle';
  const length = Math.hypot(v[0], v[1], v[2]);
  const auto: QuantityUnit = canAuto ? autoUnit(length, dimension, reference) : units[0] ?? NO_UNIT;
  const shownUnit = wanted === AUTO_UNIT ? auto : units.find((u) => u.id === wanted) ?? units[0] ?? NO_UNIT;
  const chooseUnit = (unitChosen: string) => {
    if (unit === undefined) setOwnUnit(unitChosen);
    onUnit?.(unitChosen);
  };
  const shownForm = form ?? ownForm;
  const chooseForm = (next: VectorForm) => {
    if (form === undefined) setOwnForm(next);
    onForm?.(next);
  };

  const polar = toPolar(v, direction.current);
  direction.current = { tilt: polar.tilt, turn: polar.turn };
  const setPolar = (patch: Partial<Polar>) => {
    const next = { ...polar, ...patch };
    // Rev 5: a vector that is not finite in every component never leaves; the last valid one stands.
    const out = fromPolar(next);
    if (!out.every(Number.isFinite)) return;
    direction.current = { tilt: Math.min(Math.PI, Math.max(0, next.tilt)), turn: wrapTurn(next.turn) };
    onChange?.(out);
  };
  const setAxis = (i: number, sim: number) => {
    if (!Number.isFinite(sim)) return;
    const next: [number, number, number] = [v[0], v[1], v[2]];
    next[i] = sim;
    onChange?.(next);
  };

  const common = { dimension, unit: shownUnit.id, onUnit: chooseUnit, reference, digits, disabled, onEditing, unitDisplay: 'none' } as const;
  // One hundredth of the length; for a vector of no length, one of the shown unit.
  const stepFloor = length > 0 ? length * 0.01 : shownUnit.sim;

  return (
    <div role="group" aria-labelledby={`${id}-l`} class={cx('ek-vec', cls)} data-form={shownForm}>
      <div class="ek-vec__head">
        <span id={`${id}-l`} class="ek-vec__label">{label}</span>
        {units.length > 1
          ? <UnitSelect value={wanted === AUTO_UNIT && canAuto ? AUTO_UNIT : shownUnit.id} onChange={chooseUnit} units={units} label={`Unit of ${label}`} auto={canAuto ? auto : null} disabled={disabled} />
          : shownUnit.label && <span class="ek-q__unitlabel">{shownUnit.menuLabel ?? shownUnit.label}</span>}
      </div>
      <Segmented class="ek-vec__form" label={`${label}, shown as`} value={shownForm} onChange={chooseForm} options={FORMS} disabled={disabled} />
      {shownForm === 'components' ? (
        <div class="ek-vec__axes">
          {AXES.map((axis, i) => (
            <Quantity
              key={axis}
              {...common}
              layout="bare"
              label={axis}
              name={`${label} ${axis}`}
              value={v[i]!}
              stepFloor={stepFloor}
              onChange={onChange ? (sim) => setAxis(i, sim) : undefined}
            />
          ))}
        </div>
      ) : (
        <div class="ek-vec__polar">
          <Quantity {...common} label="Size" name={`${label}, size`} value={polar.size} min={0} onChange={onChange ? (sim) => setPolar({ size: sim }) : undefined} />
          <Quantity
            label="Tilt from z"
            name={`${label}, tilt from the z axis`}
            dimension="angle"
            unit="deg"
            unitDisplay="text"
            digits={digits}
            disabled={disabled}
            onEditing={onEditing}
            value={polar.tilt}
            min={0}
            max={Math.PI}
            stepFloor={Math.PI / 180}
            onChange={onChange ? (sim) => setPolar({ tilt: sim }) : undefined}
          />
          <Quantity
            label="Turn about z"
            name={`${label}, turn about the z axis`}
            dimension="angle"
            unit="deg"
            unitDisplay="text"
            digits={digits}
            disabled={disabled}
            onEditing={onEditing}
            value={polar.turn}
            stepFloor={Math.PI / 180}
            onChange={onChange ? (sim) => setPolar({ turn: sim }) : undefined}
          />
        </div>
      )}
    </div>
  );
}
