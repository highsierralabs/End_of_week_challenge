// The throw tool's palette (plan T20): what to throw, the working plane, the snaps, repeat and
// shower, the same throw made by numbers, and the read-out of the throw being aimed.
//
// The one thing to know before changing anything: the palette owns no state of its own. Every
// control reads and sets a signal of the app's one throw session (session.ts), which is also
// what the pointer tool reads, so the palette, the canvas and the keyboard are three ways into
// the same throw. "By numbers" is the keyboard's way to throw: it goes through the same
// `solveAim` and the same single edit as a drag.
import { type AppServices } from '../../contracts/ui';
import { SPIN_MAX } from '../../contracts/physics';
import { PLANET_TYPES } from '../../data/solarsystem';
import { STAR_TYPES } from '../../data/stars';
import { bodyOf } from '../../ui/editor/model';
import { Button, Disclosure, Quantity, Segmented, Select, Slider, Toggle, useReadable } from '../../ui/kit';
import { type PlaneMode } from '../geometry';
import { type ThrowChoice, type ThrowGroup, DEFAULT_CLOUD, HOLE_PICKS, THROW_GROUPS, choiceFromSelected, defaultChoice, describeChoice } from '../kinds';
import { WHY_MISS_NOTE } from '../notes';
import { PATH_LABEL } from '../overlay-model';
import { SHOWER_MAX, SHOWER_MIN, type ThrowSession, throwSessionFor } from '../session';
import { type Snap, SNAPS, SNAP_LABELS } from '../snaps';

const PLANES: readonly { readonly value: PlaneMode; readonly label: string }[] = [
  { value: 'orbit', label: 'Orbit plane' },
  { value: 'camera', label: 'Facing the camera' },
];

/** The "Keep throwing" switch's hint for the state it shows (Rev 6). */
export function repeatHint(on: boolean): string {
  return on ? 'On: the tool stays ready after each throw.' : 'Off: the tool stands down after one throw.';
}

const SNAP_OPTIONS = SNAPS.map((s) => ({ value: s, label: SNAP_LABELS[s] }));
const STAR_OPTIONS = STAR_TYPES.map((t) => ({ value: t.id, label: t.name }));
const PLANET_OPTIONS = PLANET_TYPES.map((t) => ({ value: t.id, label: t.name }));

function ChoiceFields({ app, session, choice }: { readonly app: AppServices; readonly session: ThrowSession; readonly choice: ThrowChoice }) {
  const selection = useReadable(app.selection);
  const set = (next: ThrowChoice): void => { session.choice.value = next; };
  if (choice.kind === 'star') return <Select label="Star type" value={choice.type} options={STAR_OPTIONS} onChange={(type) => set({ kind: 'star', type })} />;
  if (choice.kind === 'planet') return <Select label="Planet type" value={choice.type} options={PLANET_OPTIONS} onChange={(type) => set({ kind: 'planet', type })} />;
  if (choice.kind === 'blackhole') {
    const copy = choiceFromSelected(bodyOf(app.snapshot.peek(), selection));
    return (
      <>
        <div class="ix-row" role="group" aria-label="Quick picks for the hole's mass">
          {HOLE_PICKS.map((p) => (
            <Button key={p.id} label={`${p.label} hole. ${p.basis}`} pressed={choice.mass === p.mass && choice.chi === undefined} onClick={() => set({ kind: 'blackhole', mass: p.mass, spin: choice.spin })}>{p.label}</Button>
          ))}
          <Button label="Copy the mass and spin of the selected black hole" disabled={!copy} onClick={() => { if (copy) set(copy); }}>Copy of selected</Button>
        </div>
        <Quantity label="Mass" name="Mass of the hole to throw" value={choice.mass} dimension="mass" min={1e-6} max={1e12} onChange={(mass) => set({ kind: 'blackhole', mass, spin: choice.spin })} />
        <Slider label="Spin" value={choice.spin} min={0} max={SPIN_MAX} digits={3} onChange={(spin) => set({ kind: 'blackhole', mass: choice.mass, spin })} />
      </>
    );
  }
  if (choice.kind === 'cloud') {
    return (
      <>
        <Quantity label="Mass" name="Mass of the gas cloud" value={choice.mass} dimension="mass" min={1e-12} max={1e9} onChange={(mass) => set({ ...choice, mass })} />
        <Quantity label="Radius" name="Radius of the gas cloud" value={choice.radius} dimension="length" min={1} max={1e18} onChange={(radius) => set({ ...choice, radius })} />
        <Quantity label="Temperature" name="Temperature of the gas, in kelvin" value={choice.temperature} min={1} max={1e9} hint="Kelvin." onChange={(temperature) => set({ ...choice, temperature })} />
        <Button variant="quiet" label="Set the cloud back to its starting numbers" onClick={() => set({ kind: 'cloud', ...DEFAULT_CLOUD })}>Starting numbers</Button>
      </>
    );
  }
  return null;
}

function Numbers({ app, session }: { readonly app: AppServices; readonly session: ThrowSession }) {
  const form = useReadable(session.numbers);
  const open = useReadable(session.numbersOpen);
  const preview = useReadable(session.preview);
  // Until a distance is typed the form shows the one the session would use.
  const shown = form.distance ?? (preview && preview.origin === 'numbers' ? Math.hypot(preview.aim.pos[0] - preview.plane.point[0], preview.aim.pos[1] - preview.plane.point[1], preview.aim.pos[2] - preview.plane.point[2]) : 0);
  const centre = bodyOf(app.snapshot.peek(), session.plane().centreId);
  const reference = centre && centre.kind === 'blackhole' ? { mass: centre.mass, name: centre.name } : null;
  const patch = (p: Partial<typeof form>): void => { session.numbers.value = { ...session.numbers.peek(), ...p }; };
  return (
    <Disclosure title="By numbers" label="By numbers: place and throw from the keyboard" open={open} onToggle={(next) => { session.numbersOpen.value = next; }}>
      <p class="ix-hint">The same throw without a pointer. The place is measured from {centre ? centre.name : 'the middle of the scene'} in the working plane.</p>
      <Quantity label="Distance" name="Distance from the centre of the working plane" value={shown} dimension="length" reference={reference} min={0} onChange={(distance) => patch({ distance })} />
      <Quantity label="Bearing" name="Bearing round the working plane" value={form.bearing} dimension="angle" onChange={(bearing) => patch({ bearing })} />
      <Slider label="Speed" value={form.speed} min={0} max={3} digits={3} valueText={(v) => `${v.toFixed(2)} of circular speed`} onChange={(speed) => patch({ speed })} />
      <Quantity label="Heading" name="Heading: 0 along the orbit, 90 degrees outward" value={form.heading} dimension="angle" hint="0 along the orbit, 90° outward, 180° against it." onChange={(heading) => patch({ heading })} />
      <div class="ix-row">
        <Button variant="primary" label="Throw the body described by these numbers" onClick={() => { session.throwNumbers(); }}>Throw</Button>
      </div>
    </Disclosure>
  );
}

function Readout({ session }: { readonly session: ThrowSession }) {
  const preview = useReadable(session.preview);
  const notice = useReadable(session.notice);
  return (
    <>
      {preview && (
        <ul class="ix-lines" aria-label="The throw being aimed">
          {preview.lines.map((line) => <li key={line}>{line}</li>)}
          {preview.prediction && preview.prediction.refId && <li>{PATH_LABEL}.</li>}
        </ul>
      )}
      {/* Rev 4: shown, not spoken. Every notice also goes to the app's caption, which is the live
          region; with both, each throw was announced twice (accessibility audit). */}
      <p class="ix-status">{notice}</p>
    </>
  );
}

/** The palette shown while the throw tool is active. */
export function ThrowPalette({ app }: { readonly app: AppServices }) {
  const session = throwSessionFor(app);
  const choice = useReadable(session.choice);
  const plane = useReadable(session.planeMode);
  const snap = useReadable(session.snap);
  const periapsisM = useReadable(session.periapsisM);
  const repeat = useReadable(session.repeat);
  const armed = useReadable(session.armed);
  const shower = useReadable(session.shower);
  const showerCount = useReadable(session.showerCount);
  const cloud = session.canThrowCloud();
  const groups = THROW_GROUPS.filter((g) => g.id !== 'cloud' || cloud).map((g) => ({ value: g.id, label: g.label, icon: g.icon }));
  const pick = (group: ThrowGroup): void => {
    if (group !== choice.kind) session.choice.value = defaultChoice(group);
    session.armed.value = true;
  };
  return (
    <div class="ix-palette">
      <Segmented label="What to throw" value={choice.kind} options={groups} onChange={pick} />
      <ChoiceFields app={app} session={session} choice={choice} />
      <p class="ix-blurb">{describeChoice(choice)}</p>

      <Segmented label="Working plane" value={plane} options={PLANES} onChange={(mode) => { session.planeMode.value = mode; }} />
      <Select label="Snap" value={snap} options={SNAP_OPTIONS} onChange={(next: Snap) => { session.snap.value = next; }} />
      {snap === 'periapsis' && (
        <Quantity label="Closest approach" name="Closest approach, in gravitational radii of the body gone round" value={periapsisM} min={0.1} max={1e9} hint="In gravitational radii of the body the throw goes round." onChange={(v) => { session.periapsisM.value = v; }} />
      )}
      {/* Rev 6: the hint says what the switch does in the state it shows. A fixed "Off: ..." line
          beside a switch drawn on read as a contradiction (visitor QA). */}
      <Toggle label="Keep throwing" hint={repeatHint(repeat)} checked={repeat} onChange={(on) => { session.repeat.value = on; if (on) session.armed.value = true; }} />
      {!armed && <Button variant="primary" label="Arm the tool for one more throw" onClick={() => { session.armed.value = true; }}>Throw another</Button>}
      <Toggle label="Shower" hint="Throw a small cluster of the same thing at once." checked={shower} onChange={(on) => { session.shower.value = on; }} />
      {shower && <Slider label="Bodies in a shower" value={showerCount} min={SHOWER_MIN} max={SHOWER_MAX} digits={2} valueText={(v) => `${Math.round(v)} bodies`} onChange={(v) => { session.showerCount.value = Math.round(v); }} />}

      <p class="ix-hint">Press on the canvas to place the body, drag to set its velocity, release to throw. A press with no drag gives a circular orbit. Hold Shift for a circular orbit or Alt for escape speed; hold Ctrl to turn the view. Escape, another mouse button or a second finger cancels.</p>
      <Numbers app={app} session={session} />
      <Readout session={session} />
      <div class="ix-row">
        <Button variant="quiet" icon="info" label="Why most throws miss the hole" onClick={() => app.openNote(WHY_MISS_NOTE)}>Why most throws miss</Button>
      </div>
    </div>
  );
}
