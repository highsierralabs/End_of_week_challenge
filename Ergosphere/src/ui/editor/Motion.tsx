// Where a body is and how it moves (plan T15): position and velocity as vectors, in the scene's
// frame or relative to another body, or as the six elements of its orbit about a chosen body;
// and the quick actions: circularize, set escape speed, stop.
//
// The one thing to know before changing anything: these fields are the only ones in the panel
// whose values change every frame while time runs, so each is handed its own `Readable` and
// redraws alone. An edit of one orbital element is worked out from the body's elements at the
// moment of the edit (actions.ts), not from what the other five fields showed when the visitor
// began typing: on a body in motion the phase has moved on since, and using a stale one would
// throw the body back along its orbit.
import { useMemo, useState } from 'preact/hooks';
import { type Vec3 } from '../../contracts/math';
import { type Readable } from '../../contracts/ui';
import { orbitalPeriod } from '../../physics/orbits/kepler';
import { type ChoiceOption, type UnitReference, Button, DataList, DataRow, Quantity, Segmented, Select, Vector3, useReadable } from '../kit';
import { type EditorContext } from './context';
import { type EditorUnits, Fine, NoteLink, lengthFor } from './fields';
import { showQuantity } from './format';
import { derive, sameRecord, sameVec3 } from './live';
import { type ElementForm, type ElementKey, ECCENTRICITY_MAX, bodiesOf, bodyOf, elementForm, primaryOf, relativeTo } from './model';

type MotionForm = 'vectors' | 'orbit';

const FORMS: readonly ChoiceOption<MotionForm>[] = [
  { value: 'vectors', label: 'Position and velocity' },
  { value: 'orbit', label: 'Orbit' },
];

const ZERO: Vec3 = [0, 0, 0];
const DEGREE = Math.PI / 180;
/** Angles smaller than this are rounding, not tilt: a millionth of a degree and less. */
const ANGLE_NOISE = 1e-8;
/** The least size an orbit field accepts, in sim lengths: about a millimetre. Zero would put the body on its centre. */
const ORBIT_SIZE_MIN = 1e-6;

export interface MotionProps {
  readonly ctx: EditorContext;
  readonly id: string;
  readonly units: EditorUnits;
}

export function Motion({ ctx, id, units }: MotionProps) {
  const { app, actions } = ctx;
  const items = useReadable(ctx.items);
  const [form, setForm] = useState<MotionForm>('vectors');
  const [chosenRef, setChosenRef] = useState('');
  const others = items.filter((o) => o.id !== id);
  // A reference that has since been deleted falls back to the scene.
  const ref = others.find((o) => o.id === chosenRef) ?? null;
  const refId = ref?.id ?? null;

  // The body that pulls hardest on this one: what an orbit and the quick actions are about
  // unless the visitor chose a body themselves. It changes rarely, so the panel may redraw on it.
  const primaryId = useReadable(useMemo(() => derive(app.snapshot, (snap) => {
    const b = bodyOf(snap, id);
    return b ? primaryOf(b, bodiesOf(snap))?.id ?? null : null;
  }), [app, id]));
  const centre = (ref && ref.mass > 0 ? ref : null) ?? others.find((o) => o.id === primaryId) ?? null;
  // Positions are measured from the scene or from `ref`: gravitational radii are offered when
  // that is a hole (in the scene's frame, the hole lengths are measured against everywhere).
  const positionUnits = lengthFor(units, ref ? (ref.kind === 'blackhole' ? { mass: ref.mass, name: ref.name } : null) : units.length.reference);

  const pos = useMemo(() => derive(app.snapshot, (snap): Vec3 => {
    const b = bodyOf(snap, id);
    return b ? relativeTo(b, refId === null ? null : bodyOf(snap, refId)).pos : ZERO;
  }, sameVec3), [app, id, refId]);
  const vel = useMemo(() => derive(app.snapshot, (snap): Vec3 => {
    const b = bodyOf(snap, id);
    return b ? relativeTo(b, refId === null ? null : bodyOf(snap, refId)).vel : ZERO;
  }, sameVec3), [app, id, refId]);

  const refOptions: ChoiceOption<string>[] = [{ value: '', label: 'The scene' }, ...others.map((o) => ({ value: o.id, label: o.name }))];
  const suffix = ref ? `, relative to ${ref.name}` : '';

  return (
    <div class="ed-motion">
      {others.length > 0 && <Select label="Relative to" value={refId ?? ''} options={refOptions} onChange={setChosenRef} />}
      <Segmented label="Motion shown as" value={form} onChange={setForm} options={FORMS} class="ed-motion__form" />
      {form === 'vectors' ? (
        <>
          <Vector3
            label={`Position${suffix}`}
            value={pos}
            dimension="length"
            {...positionUnits}
            onChange={(v) => ctx.run(actions.setPosition(id, v, refId))}
            onEditing={ctx.onEditing}
          />
          <Vector3
            label={`Velocity${suffix}`}
            value={vel}
            dimension="speed"
            {...units.speed}
            onChange={(v) => ctx.run(actions.setVelocity(id, v, refId))}
            onEditing={ctx.onEditing}
          />
        </>
      ) : centre ? (
        <OrbitFields ctx={ctx} id={id} centreId={centre.id} centreName={centre.name} units={units} reference={centre.kind === 'blackhole' ? { mass: centre.mass, name: centre.name } : null} />
      ) : (
        <Fine>There is nothing here with mass to orbit. Add a black hole or a star first.</Fine>
      )}
      <div class="ed-actions" role="group" aria-label="Quick actions">
        {centre && (
          <>
            <Button label={`Circularize about ${centre.name}`} onClick={() => ctx.run(actions.circularize(id, centre.id))}>Circularize</Button>
            <Button label={`Set escape speed from ${centre.name}`} onClick={() => ctx.run(actions.setEscapeSpeed(id, centre.id))}>Escape speed</Button>
          </>
        )}
        <Button label={ref ? `Stop relative to ${ref.name}` : 'Stop in the scene'} onClick={() => ctx.run(actions.stop(id, refId))}>Stop</Button>
      </div>
      {centre && <Fine>Circularize and escape speed are worked out about {centre.name}. Stop sets the speed to zero{ref ? ` relative to ${ref.name}` : ''}.</Fine>}
    </div>
  );
}

interface OrbitFieldsProps {
  readonly ctx: EditorContext;
  readonly id: string;
  readonly centreId: string;
  readonly centreName: string;
  readonly units: EditorUnits;
  /** The centre as a measure of length, when it is a hole. */
  readonly reference: UnitReference | null;
}

/** The numbers under the six fields: how long one round takes and how near and far the body gets. */
interface OrbitSummary {
  readonly period: number;
  readonly nearest: number;
  readonly farthest: number;
}

function OrbitFields({ ctx, id, centreId, centreName, units, reference }: OrbitFieldsProps) {
  const { app, actions } = ctx;
  const lengths = lengthFor(units, reference);
  const live = useMemo(() => {
    const form: Readable<ElementForm | null> = derive(app.snapshot, (snap) => {
      const b = bodyOf(snap, id);
      const c = bodyOf(snap, centreId);
      return b && c ? elementForm(b, c) : null;
    }, sameRecord);
    const field = (key: ElementKey): Readable<number> => derive(form, (f) => {
      const v = f ? f[key] : 0;
      if (!Number.isFinite(v)) return 0;
      // An angle that is zero but for rounding (1e-16, or a hair under a full turn) reads as zero.
      const isAngle = key === 'inc' || key === 'node' || key === 'argp' || key === 'nu';
      return isAngle && (Math.abs(v) < ANGLE_NOISE || Math.abs(v - 2 * Math.PI) < ANGLE_NOISE) ? 0 : v;
    });
    const summary: Readable<OrbitSummary | null> = derive(app.snapshot, (snap) => {
      const b = bodyOf(snap, id);
      const c = bodyOf(snap, centreId);
      const f = b && c ? elementForm(b, c) : null;
      if (!b || !c || !f) return null;
      return { period: f.bound ? orbitalPeriod(f.a, b.mass + c.mass) : Infinity, nearest: f.q, farthest: f.bound ? f.a * (1 + f.e) : Infinity };
    }, sameRecord);
    return {
      shape: derive(form, (f) => (f === null ? 'none' : f.bound ? 'closed' : 'open')),
      a: field('a'), q: field('q'), e: field('e'), inc: field('inc'), node: field('node'), argp: field('argp'), nu: field('nu'),
      summary,
    };
  }, [app, id, centreId]);
  const shape = useReadable(live.shape);
  const summary = useReadable(live.summary);

  if (shape === 'none') {
    return <Fine>This body has no orbit about {centreName} yet: it is at rest, at its centre, or moving straight along the line between them. Circularize gives it one.</Fine>;
  }
  const set = (key: ElementKey) => (value: number): void => { ctx.run(actions.setElement(id, centreId, key, value)); };
  const angle = (label: string, name: string, key: ElementKey, value: Readable<number>, max?: number) => (
    <Quantity
      label={label}
      name={name}
      value={value}
      dimension="angle"
      unit="deg"
      unitDisplay="text"
      min={max === undefined ? undefined : 0}
      max={max}
      stepFloor={DEGREE}
      onChange={set(key)}
      onEditing={ctx.onEditing}
    />
  );
  return (
    <div class="ed-orbit">
      <div class="ed-group__head">
        <h4 class="ed-group__title">Orbit about {centreName}</h4>
        <NoteLink ctx={ctx} note="editor-orbit-form" about="the orbit fields" />
      </div>
      {shape === 'closed'
        ? <Quantity label="Semi-major axis" value={live.a} dimension="length" {...lengths} min={ORBIT_SIZE_MIN} onChange={set('a')} onEditing={ctx.onEditing} />
        : <Quantity label="Closest approach" value={live.q} dimension="length" {...lengths} min={ORBIT_SIZE_MIN} onChange={set('q')} onEditing={ctx.onEditing} />}
      <Quantity
        label="Eccentricity"
        value={live.e}
        min={0}
        max={ECCENTRICITY_MAX}
        stepFloor={0.01}
        hint="0 is a circle. Below 1 the orbit closes; at 1 and above the body does not come back."
        onChange={set('e')}
        onEditing={ctx.onEditing}
      />
      {angle('Inclination', 'Inclination to the scene’s x-y plane', 'inc', live.inc, Math.PI)}
      {angle('Ascending node', 'Ascending node, turn about z', 'node', live.node)}
      {angle('Periapsis angle', 'Argument of periapsis, from the node', 'argp', live.argp)}
      {angle('Phase', 'Phase, the angle from closest approach', 'nu', live.nu)}
      {summary && (
        <DataList label={`Orbit about ${centreName}, summary`}>
          {shape === 'closed' && <DataRow label="One round takes" value={showQuantity(summary.period, 'time', units.prefs)} note="by Kepler’s law" />}
          <DataRow label="Closest" value={showQuantity(summary.nearest, 'length', units.prefs, reference)} />
          {shape === 'closed' && <DataRow label="Farthest" value={showQuantity(summary.farthest, 'length', units.prefs, reference)} />}
        </DataList>
      )}
      {shape === 'open' && <Fine>This path is open: the body passes {centreName} once and leaves. Set an eccentricity below 1 to close it.</Fine>}
    </div>
  );
}
