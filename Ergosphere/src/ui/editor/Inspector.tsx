// The inspector (plan T15): everything about the selected body, each quantity a number with a
// unit menu, and beside the controls the read-outs they move: a hole's horizon, photon orbit
// and innermost stable orbit, its disk's light, a star's tidal radius.
//
// The one thing to know before changing anything: the inspector redraws from the body's steady
// values (mass, spin, radius, disk), never from its position, so a body in orbit does not
// redraw this sixty times a second; the position and velocity fields in Motion.tsx subscribe by
// themselves. A control never edits the scene: it calls one of the actions (actions.ts), which
// sends exactly one undoable edit, and `ctx.run` tells the visitor if it was refused or changed.
import { type ComponentChildren } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { type Vec3 } from '../../contracts/math';
import { SPIN_MAX, type DiskSpec } from '../../contracts/physics';
import { type BodyKind } from '../../contracts/scene';
import { type Readable } from '../../contracts/ui';
import { AU_M, R_SUN_M, SIM_LENGTH_M } from '../../contracts/units';
import { STAR_TYPES } from '../../data/stars';
import { inSimUnits } from '../../data/types';
import {
  type ChoiceOption,
  type IconName,
  Button,
  DataList,
  DataRow,
  Disclosure,
  Icon,
  IconButton,
  OverlaySwatch,
  Quantity,
  Select,
  Toggle,
  useReadable,
  wrapTurn,
} from '../kit';
import { LABELS } from './actions';
import { type EditorContext, type HoleItem, type StarItem, type SteadyBody } from './context';
import { SHADOW_MIN_DISTANCE_RG, diskReadouts, holeReadouts, shadowAngle, tidalReadout } from './derived';
import { type EditorUnits, EDDINGTON, Fine, KELVIN, NameField, NoteLink, lengthFor, useUnits } from './fields';
import { inGravitationalRadii, physicalLength, showAngle, showKelvin, showNumber, showPercent, showQuantity } from './format';
import { derive } from './live';
import { MASS_MAX, MASS_MIN, holeParamsOf, spinPolar, starTypeMatching } from './model';
import { Motion } from './Motion';

export const KIND_ICON: Readonly<Record<BodyKind, IconName>> = { blackhole: 'hole', star: 'star', planet: 'planet', probe: 'probe', cloud: 'layers' };
export const KIND_LABEL: Readonly<Record<BodyKind, string>> = { blackhole: 'Black hole', star: 'Star', planet: 'Planet', probe: 'Probe', cloud: 'Gas cloud' };

const SOLAR_RADIUS = R_SUN_M / SIM_LENGTH_M;
const KM = 1e3 / SIM_LENGTH_M;
/** The sky's own temperature, the cosmic microwave background: 2.725 K (Fixsen 2009, ApJ 707, 916). */
const SKY_KELVIN = 2.725;

/** Which sections are open, by title, for the session: choosing another body keeps the layout. */
const openSections = new Map<string, boolean>();

/** A section that folds away and remembers whether it was open. */
function Fold({ title, defaultOpen = false, aside, children }: { readonly title: string; readonly defaultOpen?: boolean; readonly aside?: ComponentChildren; readonly children?: ComponentChildren }) {
  const [open, setOpen] = useState(openSections.get(title) ?? defaultOpen);
  return (
    <Disclosure title={title} open={open} aside={aside} onToggle={(next) => { openSections.set(title, next); setOpen(next); }} class="ed-fold">
      {children}
    </Disclosure>
  );
}

export interface InspectorProps {
  readonly ctx: EditorContext;
  readonly id: string;
  /** Back to the list: the narrow layout's first step. */
  readonly onBack: () => void;
  /** Told after the body was deleted or copied, with the id now selected (null after a delete). */
  readonly onChanged: (selected: string | null) => void;
}

export function Inspector({ ctx, id, onBack, onChanged }: InspectorProps) {
  const b = useReadable(ctx.steady(id));
  const units = useUnits(ctx);
  if (!b) return null;
  const { app, actions } = ctx;

  const copy = (): void => {
    const done = ctx.run(actions.duplicate(id));
    if (done.ok && done.id) {
      app.select(done.id);
      app.caption(`Copied ${b.name}.`);
      onChanged(done.id);
    }
  };
  const remove = (): void => {
    if (ctx.run(actions.remove(id)).ok) {
      app.select(null);
      app.caption(`Deleted ${b.name}. Undo brings it back.`);
      onChanged(null);
    }
  };

  return (
    <div class="ed-inspector" data-kind={b.kind}>
      <div class="ed-head">
        <Button class="ed-back" variant="quiet" icon="chevron" label="Back to the list of bodies" onClick={onBack}>Bodies</Button>
        <span class="ed-head__kind"><Icon name={KIND_ICON[b.kind]} />{KIND_LABEL[b.kind]}</span>
        <span class="ed-head__actions">
          <IconButton icon="target" label={`Point the camera at ${b.name}`} onClick={() => app.camera.focus(id)} />
          <IconButton icon="copy" label={`Copy ${b.name}`} onClick={copy} />
          <IconButton icon="trash" label={`Delete ${b.name}`} onClick={remove} />
        </span>
      </div>
      <NameField label="Name" value={b.name} onCommit={(name) => ctx.run(actions.rename(id, name))} onEditing={ctx.onEditing} />

      {b.kind === 'blackhole' && <HoleForm ctx={ctx} b={b} units={units} />}
      {b.kind === 'star' && <StarForm ctx={ctx} b={b} units={units} />}
      {b.kind === 'planet' && <PlanetForm ctx={ctx} b={b} units={units} />}
      {b.kind === 'probe' && <ProbeForm ctx={ctx} b={b} units={units} />}
      {b.kind === 'cloud' && <CloudForm ctx={ctx} b={b} units={units} />}

      <Fold title="Position and velocity" defaultOpen={b.kind !== 'blackhole'}>
        <Motion ctx={ctx} id={id} units={units} />
      </Fold>
    </div>
  );
}

interface FormProps {
  readonly ctx: EditorContext;
  readonly b: SteadyBody;
  readonly units: EditorUnits;
}

// ---------------------------------------------------------------------------------------------
// Black hole.

function HoleForm({ ctx, b, units }: FormProps) {
  const { actions } = ctx;
  return (
    <>
      {/* QA rev: a hole's mass stays in solar masses unless the visitor picks a unit (an automatic
          unit turned a tiny hole's mass into kilograms without a word). Rev 5: the field has the
          model's range like every other field, so the kit refuses zero, a negative number and
          text that is not a number, and holds a mass past either end there with its note. */}
      <Quantity
        label="Mass"
        value={b.mass}
        dimension="mass"
        {...units.mass}
        unit={units.mass.unit === 'auto' ? 'msun' : units.mass.unit}
        min={MASS_MIN}
        max={MASS_MAX}
        slider={{ min: 1, max: 1e11, scale: 'log' }}
        hint={`From ${showNumber(MASS_MIN)} to ${showNumber(MASS_MAX)} solar masses.`}
        onChange={(mass) => ctx.run(actions.setMass(b.id, mass))}
        onEditing={ctx.onEditing}
      />
      <SpinFields ctx={ctx} id={b.id} chi={b.chi} />
      <HoleSizes ctx={ctx} b={b} units={units} />
      <Fold title="Accretion disk" aside={b.disk ? 'On' : 'Off'}>
        <DiskFields ctx={ctx} b={b} units={units} />
      </Fold>
    </>
  );
}

function SpinFields({ ctx, id, chi }: { readonly ctx: EditorContext; readonly id: string; readonly chi: Vec3 }) {
  const [, redraw] = useState(0);
  const items = useReadable(ctx.items);
  const polar = spinPolar(chi, ctx.spinAxes.get(id));
  // With spin the scene holds the axis; remember it for when the spin is taken to zero.
  if (polar.size > 0) ctx.spinAxes.set(id, { tilt: polar.tilt, turn: polar.turn });
  const axis = { tilt: polar.tilt, turn: polar.turn };
  const setAxis = (tilt: number, turn: number): void => {
    ctx.spinAxes.set(id, { tilt, turn });
    ctx.run(ctx.actions.setSpinAxis(id, tilt, turn));
    redraw((n) => n + 1);
  };
  const others: ChoiceOption<string>[] = [{ value: '', label: 'Choose a body' }, ...items.filter((o) => o.id !== id).map((o) => ({ value: o.id, label: `the orbit of ${o.name}` }))];
  const align = (otherId: string): void => {
    if (!otherId) return;
    const done = ctx.run(ctx.actions.alignSpin(id, otherId));
    if (done.ok && done.axis) {
      const p = spinPolar(done.axis);
      ctx.spinAxes.set(id, { tilt: p.tilt, turn: p.turn });
      ctx.app.caption('The spin axis now lines up with that orbit.');
      redraw((n) => n + 1);
    }
  };
  return (
    <>
      {/* Rev 5: the range of a spin, 0 to SPIN_MAX, on the field, as on every editor field. */}
      <Quantity
        label="Spin"
        value={polar.size}
        min={0}
        max={SPIN_MAX}
        digits={3}
        stepFloor={0.01}
        slider={{ min: 0, max: SPIN_MAX }}
        hint={`From 0, no spin, to ${SPIN_MAX}, the most a hole fed by a disk can reach.`}
        onChange={(size) => ctx.run(ctx.actions.setSpinSize(id, size, axis))}
        onEditing={ctx.onEditing}
      />
      <Fold title="Spin axis">
        <Quantity
          label="Tilt from z"
          name="Spin axis, tilt from the z axis"
          dimension="angle"
          unit="deg"
          unitDisplay="text"
          value={polar.tilt}
          min={0}
          max={Math.PI}
          stepFloor={Math.PI / 180}
          slider={{ min: 0, max: Math.PI }}
          onChange={(tilt) => setAxis(tilt, polar.turn)}
          onEditing={ctx.onEditing}
        />
        {/* No min or max: a turn is an angle round a circle, and any number of degrees is wrapped
            onto it (wrapTurn), so 400 degrees means 40, not 360. */}
        <Quantity
          label="Turn about z"
          name="Spin axis, turn about the z axis"
          dimension="angle"
          unit="deg"
          unitDisplay="text"
          value={polar.turn}
          stepFloor={Math.PI / 180}
          slider={{ min: 0, max: 2 * Math.PI }}
          onChange={(turn) => setAxis(polar.tilt, wrapTurn(turn))}
          onEditing={ctx.onEditing}
        />
        {others.length > 1 && <Select label="Line up with" value="" options={others} onChange={align} />}
        {polar.size === 0 && <Fine>With no spin the axis changes nothing yet. It is kept for when you add spin.</Fine>}
      </Fold>
    </>
  );
}

/** Half a second: how often a read-out that depends on the camera is worked out again. */
const CAMERA_TICK_MS = 500;

/**
 * About how wide the hole's shadow looks from where the camera is. The camera is not a live
 * value (it moves without the snapshot changing), so this is worked out again on a slow tick.
 * Null when there is no camera to ask.
 */
function useShadowText(ctx: EditorContext, id: string): string | null {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), CAMERA_TICK_MS);
    return () => clearInterval(timer);
  }, []);
  const body = ctx.body(id).peek();
  let cameraPos: Vec3 | null = null;
  try {
    cameraPos = ctx.app.camera.state()?.pos ?? null;
  } catch {
    cameraPos = null;
  }
  if (!body || !cameraPos) return null;
  const angle = shadowAngle(holeParamsOf(body), cameraPos);
  return angle === null ? `closer than ${SHADOW_MIN_DISTANCE_RG} rg: no simple figure` : `about ${showAngle(angle)}`;
}

function HoleSizes({ ctx, b, units }: FormProps) {
  const r = holeReadouts(b.mass, b.chi);
  const spinning = r.photonPrograde !== r.photonRetrograde;
  const shadow = useShadowText(ctx, b.id);
  const row = (label: string, value: number, overlay: 'horizon' | 'ergosphere' | 'photonOrbit' | 'isco', extra?: string) => (
    <DataRow
      label={label}
      adornment={<OverlaySwatch overlay={overlay} />}
      value={physicalLength(value, units.prefs)}
      note={extra ? `${inGravitationalRadii(value, r.rg)}, ${extra}` : inGravitationalRadii(value, r.rg)}
    />
  );
  return (
    <div class="ed-group">
      <div class="ed-group__head">
        <h4 class="ed-group__title">Sizes</h4>
        <NoteLink ctx={ctx} note="kerr-horizon-ergosphere" about="the horizon and the ergosphere" />
      </div>
      <DataList label={`${b.name}, sizes`}>
        {row('Event horizon', r.horizon, 'horizon')}
        {row('Ergosphere', r.ergosphere, 'ergosphere', 'at the equator')}
        {spinning ? row('Photon orbit', r.photonPrograde, 'photonOrbit', 'with the spin') : row('Photon orbit', r.photonPrograde, 'photonOrbit')}
        {spinning && row('Photon orbit', r.photonRetrograde, 'photonOrbit', 'against the spin')}
        {spinning ? row('Innermost stable orbit', r.iscoPrograde, 'isco', 'with the spin') : row('Innermost stable orbit', r.iscoPrograde, 'isco')}
        {spinning && row('Innermost stable orbit', r.iscoRetrograde, 'isco', 'against the spin')}
        <DataRow label="Light crosses it in" value={showQuantity(r.lightCrossing, 'time', units.prefs)} note="horizon to horizon" />
        <DataRow
          label="Hawking temperature"
          value={showKelvin(r.hawkingKelvin)}
          note={r.hawkingKelvin < SKY_KELVIN ? `colder than the ${SKY_KELVIN} K sky` : `hotter than the ${SKY_KELVIN} K sky`}
        />
        {shadow !== null && <DataRow label="Shadow from here" value={shadow} />}
      </DataList>
      <TidalForHole ctx={ctx} hole={b} units={units} />
    </div>
  );
}

/** The tidal radius of a chosen star about this hole: a star of the scene, or one of the star types. */
function TidalForHole({ ctx, hole, units }: { readonly ctx: EditorContext; readonly hole: SteadyBody; readonly units: EditorUnits }) {
  const stars = useReadable(ctx.stars);
  const [chosen, setChosen] = useState<string>('');
  const options: ChoiceOption<string>[] = [
    ...stars.map((s) => ({ value: `body:${s.id}`, label: s.name })),
    ...STAR_TYPES.map((t) => ({ value: `type:${t.id}`, label: `${t.name}, as a type` })),
  ];
  const value = options.some((o) => o.value === chosen) ? chosen : options[0]?.value ?? '';
  let star: { readonly name: string; readonly mass: number; readonly radius: number } | null = null;
  if (value.startsWith('body:')) star = stars.find((s) => `body:${s.id}` === value) ?? null;
  else {
    const type = STAR_TYPES.find((t) => `type:${t.id}` === value);
    if (type) star = { name: type.name, mass: inSimUnits(type.mass), radius: inSimUnits(type.radius) };
  }
  if (!star) return null;
  return (
    <div class="ed-tidal">
      <div class="ed-group__head">
        <Select label="Tidal radius for" value={value} options={options} onChange={setChosen} class="ed-group__grow" />
        <NoteLink ctx={ctx} note="editor-tidal-radius" about="the tidal radius" />
      </div>
      <TidalRows hole={hole} star={star} units={units} />
    </div>
  );
}

function TidalRows({ hole, star, units }: {
  readonly hole: Pick<HoleItem, 'name' | 'mass' | 'chi'>;
  readonly star: Pick<StarItem, 'name' | 'mass' | 'radius'>;
  readonly units: EditorUnits;
}) {
  const t = tidalReadout(hole, star);
  return (
    <>
      <DataList label={`Tidal radius of ${star.name} about ${hole.name}`}>
        <DataRow
          label="Tidal radius"
          adornment={<OverlaySwatch overlay={t.swallowedWhole ? 'alert' : 'tidalRadius'} />}
          value={`about ${physicalLength(t.radius, units.prefs, 3)}`}
          note={inGravitationalRadii(t.radius, hole.mass, 3)}
        />
      </DataList>
      {t.swallowedWhole
        ? <Fine tone="warn">That is inside the horizon. {hole.name} would swallow {star.name} whole, with no flare.</Fine>
        : <Fine>Inside this distance the tide of {hole.name} pulls {star.name} apart.</Fine>}
    </>
  );
}

function DiskFields({ ctx, b, units }: FormProps) {
  const { actions } = ctx;
  const disk = b.disk;
  const toggle = (
    <Toggle
      label="Accretion disk"
      hint="A thin disk of glowing gas in the hole’s equatorial plane."
      checked={disk !== null}
      onChange={(on) => ctx.run(actions.setDiskOn(b.id, on))}
    />
  );
  if (!disk) return toggle;
  const hole = { mass: b.mass, chi: b.chi, pos: [0, 0, 0] as Vec3, vel: [0, 0, 0] as Vec3 };
  const out = diskReadouts(disk, hole);
  const change = (patch: Partial<DiskSpec>, label: string): void => { ctx.run(actions.patchDisk(b.id, patch, label)); };
  return (
    <>
      {toggle}
      <Quantity
        label="Accretion rate"
        value={disk.mdot}
        units={EDDINGTON}
        unitDisplay="text"
        min={1e-6}
        max={100}
        digits={3}
        slider={{ min: 1e-4, max: 1, scale: 'log' }}
        hint="1 is the Eddington rate, where the disk’s own light holds back the gas. Above it, a thin disk is no longer a good model."
        onChange={(mdot) => change({ mdot }, LABELS.diskRate)}
        onEditing={ctx.onEditing}
      />
      <Quantity
        label="Outer edge"
        value={disk.outer * b.mass}
        dimension="length"
        reference={{ mass: b.mass, name: b.name }}
        min={out.inner * 1.01}
        max={1e6 * b.mass}
        slider={{ min: out.inner * 1.01, max: 1000 * b.mass, scale: 'log' }}
        onChange={(outer) => change({ outer: outer / b.mass }, LABELS.diskSize)}
        onEditing={ctx.onEditing}
      />
      <Toggle
        label="True colour"
        hint="Show the disk at its real temperature. Off: its hottest ring is shown at the temperature below, so colours can be told apart."
        checked={disk.displayKelvin === null}
        onChange={(on) => change({ displayKelvin: on ? null : 6500 }, LABELS.diskColour)}
      />
      {disk.displayKelvin !== null && (
        <Quantity
          label="Shown at"
          name="Temperature the hottest ring is shown at"
          value={disk.displayKelvin}
          units={KELVIN}
          unitDisplay="text"
          min={500}
          max={1e5}
          slider={{ min: 1000, max: 40000, scale: 'log' }}
          onChange={(displayKelvin) => change({ displayKelvin }, LABELS.diskColour)}
          onEditing={ctx.onEditing}
        />
      )}
      <div class="ed-group__head">
        <h4 class="ed-group__title">The disk’s light</h4>
        <NoteLink ctx={ctx} note="disk-light" about="the disk’s light" />
      </div>
      <DataList label={`${b.name}, disk`}>
        <DataRow label="Light given off" value={`about ${showNumber(out.luminosityWatts)} W`} note={`${showNumber(out.luminositySolar)} Suns`} />
        <DataRow label="Share of Eddington" value={showPercent(out.eddingtonFraction)} note="of the most this hole can shine" />
        <DataRow label="Hottest ring" value={`about ${showKelvin(out.peakKelvin)}`} />
        <DataRow label="Inner edge" value={physicalLength(out.inner, units.prefs)} note={`${inGravitationalRadii(out.inner, b.mass)}, the innermost stable orbit`} />
      </DataList>
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Star, planet, probe, cloud.

function StarForm({ ctx, b, units }: FormProps) {
  const { actions } = ctx;
  const match = starTypeMatching(STAR_TYPES, b.mass, b.radius, b.temperature);
  const options: ChoiceOption<string>[] = [
    ...(match ? [] : [{ value: 'custom', label: 'Custom' }]),
    ...STAR_TYPES.map((t) => ({ value: t.id, label: `${t.name}: ${t.example}` })),
  ];
  const choose = (typeId: string): void => {
    const type = STAR_TYPES.find((t) => t.id === typeId);
    if (type) ctx.run(actions.setStarType(b.id, type));
  };
  return (
    <>
      <Select label="Star type" value={match?.id ?? 'custom'} options={options} onChange={choose} />
      <Fine>{match ? match.blurb : 'Its mass, radius or temperature was changed, so it is no longer one of the listed types.'}</Fine>
      <Quantity
        label="Mass"
        value={b.mass}
        dimension="mass"
        {...units.mass}
        min={1e-4}
        max={1000}
        slider={{ min: 0.01, max: 150, scale: 'log' }}
        onChange={(mass) => ctx.run(actions.setMass(b.id, mass))}
        onEditing={ctx.onEditing}
      />
      <Quantity
        label="Radius"
        value={b.radius}
        dimension="length"
        {...lengthFor(units, null)}
        min={KM}
        max={1e4 * SOLAR_RADIUS}
        slider={{ min: 0.005 * SOLAR_RADIUS, max: 2000 * SOLAR_RADIUS, scale: 'log' }}
        onChange={(radius) => ctx.run(actions.setRadius(b.id, radius))}
        onEditing={ctx.onEditing}
      />
      <Quantity
        label="Temperature"
        name="Surface temperature"
        value={b.temperature ?? 0}
        units={KELVIN}
        unitDisplay="text"
        min={100}
        max={1e6}
        slider={{ min: 1000, max: 50000, scale: 'log' }}
        onChange={(kelvin) => ctx.run(actions.setTemperature(b.id, kelvin))}
        onEditing={ctx.onEditing}
      />
      <TidalForStar ctx={ctx} star={b} units={units} />
    </>
  );
}

/** A star's tidal radius about a hole of the scene, and whether that hole would swallow it whole. */
function TidalForStar({ ctx, star, units }: { readonly ctx: EditorContext; readonly star: SteadyBody; readonly units: EditorUnits }) {
  const holes = useReadable(ctx.holes);
  const [chosen, setChosen] = useState<string>('');
  if (holes.length === 0) return <Fine>Add a black hole to see how close this star can come before the tide pulls it apart.</Fine>;
  const heaviest = holes.reduce((best, h) => (h.mass > best.mass ? h : best), holes[0]!);
  const hole = holes.find((h) => h.id === chosen) ?? holes.find((h) => h.id === units.prefs.rgHole) ?? heaviest;
  return (
    <div class="ed-group">
      <div class="ed-group__head">
        <h4 class="ed-group__title">Against a black hole</h4>
        <NoteLink ctx={ctx} note="editor-tidal-radius" about="the tidal radius" />
      </div>
      {holes.length > 1 && <Select label="Black hole" value={hole.id} options={holes.map((h) => ({ value: h.id, label: h.name }))} onChange={setChosen} />}
      <TidalRows hole={hole} star={star} units={units} />
    </div>
  );
}

function PlanetForm({ ctx, b, units }: FormProps) {
  const { actions } = ctx;
  return (
    <>
      <Quantity
        label="Mass"
        value={b.mass}
        dimension="mass"
        {...units.mass}
        min={MASS_MIN}
        max={1}
        slider={{ min: 1e-9, max: 0.08, scale: 'log' }}
        onChange={(mass) => ctx.run(actions.setMass(b.id, mass))}
        onEditing={ctx.onEditing}
      />
      <Quantity
        label="Radius"
        value={b.radius}
        dimension="length"
        {...lengthFor(units, null)}
        min={KM}
        max={10 * SOLAR_RADIUS}
        slider={{ min: 100 * KM, max: 2e5 * KM, scale: 'log' }}
        onChange={(radius) => ctx.run(actions.setRadius(b.id, radius))}
        onEditing={ctx.onEditing}
      />
    </>
  );
}

function ProbeForm({ ctx, b, units }: FormProps) {
  const clock: Readable<string> = useMemo(
    () => derive(ctx.body(b.id), (body) => (body ? showQuantity(body.tau, 'time', units.prefs) : '')),
    [ctx, b.id, units.prefs],
  );
  return (
    <>
      <Quantity
        label="Mass"
        value={b.mass}
        dimension="mass"
        {...units.mass}
        min={0}
        max={1}
        hint="Only a label: a probe pulls on nothing and its engine sets its acceleration directly, so this mass changes nothing in the motion."
        onChange={(mass) => ctx.run(ctx.actions.setMass(b.id, mass))}
        onEditing={ctx.onEditing}
      />
      <DataList label={`${b.name}, clock`}>
        <DataRow label="Its own clock" value={clock} note="time passed on board" />
      </DataList>
      {b.piloted && <Fine>This is the probe you fly.</Fine>}
    </>
  );
}

function CloudForm({ ctx, b, units }: FormProps) {
  const { actions } = ctx;
  return (
    <>
      <Quantity label="Mass" value={b.mass} dimension="mass" {...units.mass} min={MASS_MIN} max={MASS_MAX} onChange={(mass) => ctx.run(actions.setMass(b.id, mass))} onEditing={ctx.onEditing} />
      <Quantity
        label="Radius"
        value={b.radius}
        dimension="length"
        {...lengthFor(units, null)}
        min={KM}
        max={1e6 * (AU_M / SIM_LENGTH_M)}
        onChange={(radius) => ctx.run(actions.setRadius(b.id, radius))}
        onEditing={ctx.onEditing}
      />
      <Quantity
        label="Temperature"
        name="Gas temperature"
        value={b.temperature ?? 0}
        units={KELVIN}
        unitDisplay="text"
        min={1}
        max={1e9}
        onChange={(kelvin) => ctx.run(actions.setTemperature(b.id, kelvin))}
        onEditing={ctx.onEditing}
      />
    </>
  );
}
