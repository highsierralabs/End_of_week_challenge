// The UI kit's gallery (plan T12): every kit control in its states on the real theme, at any
// width. Dev only: the dev server serves dev/*.html and the release build never includes them.
// Until the app shell (T14) is in, this page is also where a panel built from the kit can be
// looked at.
//
// The one thing to know before changing anything: the browser check in shots/ (see the plan's
// Checks) finds controls here by accessible name and reads raw values from the elements marked
// data-testid; keep those stable. Nothing here is physics: the read-outs use only the identity
// in src/contracts/units.ts that a mass in sim units is also its gravitational radius in sim
// lengths and that radius's light-crossing time in sim times.
import { type ComponentChildren, render } from 'preact';
import { computed, signal } from '@preact/signals';
import { useState } from 'preact/hooks';
import { type Vec3 } from '../src/contracts/math';
import { unit } from '../src/contracts/units';
import {
  type OverlayKey,
  Button,
  DataList,
  DataRow,
  Dialog,
  Disclosure,
  ICON_NAMES,
  Icon,
  IconButton,
  OVERLAY_KEYS,
  OVERLAY_STYLES,
  OverlaySwatch,
  Panel,
  PanelSection,
  Progress,
  Quantity,
  Segmented,
  Select,
  Slider,
  Sparkline,
  TabPanel,
  Tabs,
  TextField,
  ToastHost,
  Toggle,
  Tooltip,
  Vector3,
  autoUnit,
  formatNumber,
  formatQuantity,
  toast,
} from '../src/ui/kit';

// ---------------------------------------------------------------------------------------------
// Made-up state, in sim units, one signal each so a control re-renders alone.

const HOLE = 'Sagittarius A*';
const mass = signal(4.3e6);
const spin = signal(0.6);
const rate = signal(0.01);
const outer = signal(4.3e6 * 400);
const period = signal(unit('yr').sim * 16);
const position = signal<Vec3>([unit('au').sim * 120, unit('au').sim * -40, unit('au').sim * 8]);
const velocity = signal<Vec3>([0, 0.02, 0.001]);
const lengthUnit = signal('auto');
const editing = signal(0);
const drift = signal(unit('km').sim * 12_000);
const strain = signal<number[]>([]);
const steady = signal<number[]>(Array.from({ length: 60 }, (_, i) => Math.sin(i / 5) * Math.exp(-i / 40)));
const loaded = signal(0.35);

const reference = computed(() => ({ mass: mass.value, name: HOLE }));
const radiusText = computed(() => formatQuantity(mass.value, autoUnit(mass.value, 'length')));
const crossingText = computed(() => formatQuantity(mass.value, autoUnit(mass.value, 'time')));

// A value that moves by itself, a series that grows, and a load that fills: to see the live
// read-outs, and that a field with focus is left alone while its value moves.
let tick = 0;
setInterval(() => {
  tick += 1;
  drift.value = unit('km').sim * (12_000 + 4000 * Math.sin(tick / 9));
  const chirp = Math.sin((tick * tick) / 220) * Math.min(1, tick / 120);
  strain.value = [...strain.value.slice(-119), tick % 97 === 0 ? Number.NaN : chirp];
  loaded.value = (tick % 200) / 199;
}, 100);

// ---------------------------------------------------------------------------------------------

function Row({ children }: { children?: ComponentChildren }) {
  return <div class="kg-row">{children}</div>;
}

function Raw({ id, value }: { id: string; value: () => string }) {
  return <p class="kg-cap ek-num" data-testid={id}>{value()}</p>;
}

function HolePanel() {
  const [collapsed, setCollapsed] = useState(false);
  const ref = reference.value;
  return (
    <Panel title="Black hole" icon="hole" collapsed={collapsed} onCollapse={setCollapsed} sheet={false} actions={<IconButton icon="target" label="Look at this body" />}>
      <PanelSection title="The numbers a visitor tunes">
        <Quantity
          label="Mass"
          dimension="mass"
          value={mass}
          min={1}
          max={1e11}
          slider={{ min: 1, max: 1e11, scale: 'log' }}
          onChange={(v) => { mass.value = v; }}
          onEditing={(on) => { editing.value += on ? 1 : -1; }}
        />
        <Raw id="mass-sim" value={() => `sim ${String(mass.value)}`} />
        <Quantity label="Spin" value={spin} min={0} max={0.998} slider={{ min: 0, max: 0.998 }} onChange={(v) => { spin.value = v; }} hint="From 0 to 0.998 of the greatest a hole can have." />
        <Quantity label="Accretion rate" value={rate} min={1e-4} max={1} slider={{ min: 1e-4, max: 1, scale: 'log' }} onChange={(v) => { rate.value = v; }} hint="As a fraction of the Eddington rate." />
        <Quantity label="Disk outer edge" dimension="length" reference={ref} value={outer} min={ref.mass * 6} onChange={(v) => { outer.value = v; }} />
        <Raw id="outer-sim" value={() => `sim ${String(outer.value)}`} />
        <Quantity label="Orbit period" dimension="time" value={period} min={0} onChange={(v) => { period.value = v; }} />
      </PanelSection>
      <PanelSection title="Read-outs">
        <DataList label={`${HOLE}, derived values`}>
          <DataRow label="Gravitational radius" value={radiusText} adornment={<OverlaySwatch overlay="horizon" />} />
          <DataRow label="Light crossing" value={crossingText} note="of that radius" />
          <DataRow label="Mass" value={'4.3 × 10⁶ solar masses'} note="about" source={{ label: 'Example 2020', href: 'https://example.org/a-made-up-source' }} />
          <DataRow label="Spin" value="not measured" source={{ label: 'no agreed value' }} />
        </DataList>
        <Raw id="editing" value={() => `editing ${editing.value}`} />
      </PanelSection>
    </Panel>
  );
}

function VectorPanel() {
  const ref = reference.value;
  return (
    <Panel title="Position and velocity" icon="orbit" sheet={false}>
      <Vector3 label="Position" dimension="length" reference={ref} value={position} unit={lengthUnit.value} onUnit={(u) => { lengthUnit.value = u; }} onChange={(v) => { position.value = v; }} />
      <Raw id="position-sim" value={() => `sim ${position.value.map((n) => formatNumber(n, 6)).join(', ')}`} />
      <Vector3 label="Velocity" dimension="speed" form="polar" value={velocity} onChange={(v) => { velocity.value = v; }} />
      <Raw id="velocity-sim" value={() => `sim ${velocity.value.map((n) => formatNumber(n, 6)).join(', ')}`} />
      <Vector3 label="Spin axis" value={[0, 0, 1]} disabled />
    </Panel>
  );
}

function StatesPanel() {
  const [value, setValue] = useState(unit('km').sim * 5);
  const [stack, setStack] = useState(1.25);
  const [sceneName, setSceneName] = useState('Sagittarius A* and S2');
  const [query, setQuery] = useState('');
  return (
    <Panel title="Field states" icon="settings" sheet={false}>
      <Quantity label="Editable" dimension="length" value={value} onChange={setValue} unit="km" />
      <Quantity label="Limited" dimension="length" value={value} onChange={setValue} unit="km" min={unit('km').sim} max={unit('km').sim * 10} hint="From 1 km to 10 km: try 50." />
      <Quantity label="Live value" dimension="length" value={drift} onChange={(v) => { drift.value = v; }} hint="Moves by itself; holds still while you edit." />
      <Quantity label="Read only" dimension="length" value={drift} />
      <Quantity label="Disabled" dimension="mass" value={12} onChange={() => undefined} disabled />
      <Quantity label="Plain number" value={stack} onChange={setStack} />
      <TextField label="Scene name" value={sceneName} onChange={setSceneName} maxLength={60} hint="Shown in the top bar and in a shared link." />
      <TextField label="Search the catalog by name" hideLabel type="search" placeholder="Search by name" value={query} onChange={setQuery} onCommit={(q) => toast(q ? `Searched for ${q}.` : 'Nothing to search for.')} />
      <Raw id="query" value={() => `query ${query}`} />
      <TextField label="Label above" layout="stack" clearable value={sceneName} onChange={setSceneName} />
      <TextField label="Disabled" value="Cannot be changed here" onChange={() => undefined} disabled />
      <Quantity label="Label above the field" layout="stack" dimension="speed" value={0.31} onChange={() => undefined} />
      <Quantity label="No visible label" hideLabel layout="stack" dimension="time" value={unit('h').sim * 3} onChange={() => undefined} />
    </Panel>
  );
}

const MODES = [
  { value: 'orbit', label: 'Orbit', icon: 'orbit' },
  { value: 'fly', label: 'Fly', icon: 'fly' },
  { value: 'ship', label: 'Ship', icon: 'ship' },
] as const;
const STARS = [
  { value: 'sun', label: 'Sun-like star' },
  { value: 'red', label: 'Red dwarf' },
  { value: 'giant', label: 'Red giant' },
  { value: 'white', label: 'White dwarf' },
  { value: 'neutron', label: 'Neutron star', disabled: true },
] as const;
const TABS = [
  { value: 'bodies', label: 'Bodies', icon: 'layers' },
  { value: 'view', label: 'View', icon: 'settings' },
  { value: 'notes', label: 'Notes', icon: 'notes' },
] as const;

function ControlsPanel() {
  const [mode, setMode] = useState<(typeof MODES)[number]['value']>('orbit');
  const [star, setStar] = useState<(typeof STARS)[number]['value']>('sun');
  const [tab, setTab] = useState<(typeof TABS)[number]['value']>('bodies');
  const [playing, setPlaying] = useState(false);
  const [sound, setSound] = useState(true);
  const [bloom, setBloom] = useState(true);
  const [exposure, setExposure] = useState(0);
  const [warp, setWarp] = useState(3600);
  return (
    <Panel title="Controls" icon="layers" sheet={false}>
      <PanelSection title="Buttons">
        <Row>
          <Button variant="primary" icon="plus">Add a body</Button>
          <Button>Reset</Button>
          <Button variant="quiet">Cancel</Button>
          <Button variant="danger" icon="trash">Delete</Button>
        </Row>
        <Row>
          <Button variant="primary" disabled>Add a body</Button>
          <Button disabled>Reset</Button>
          <Button variant="quiet" disabled>Cancel</Button>
          <Button variant="danger" disabled>Delete</Button>
        </Row>
        <Row>
          <IconButton icon={playing ? 'pause' : 'play'} label={playing ? 'Pause time' : 'Run time'} pressed={playing} onClick={() => setPlaying(!playing)} />
          <IconButton icon="step" label="Step once" />
          <IconButton icon="undo" label="Undo" />
          <IconButton icon="redo" label="Redo" disabled />
          <IconButton icon="link" label="Copy a link to this scene" variant="default" />
          <IconButton icon={sound ? 'sound' : 'mute'} label={sound ? 'Turn sound off' : 'Turn sound on'} pressed={sound} onClick={() => setSound(!sound)} />
          <Tooltip text="Throw a body: press to place it, drag to set its velocity."><Button icon="throw" pressed>Throw</Button></Tooltip>
        </Row>
      </PanelSection>
      <PanelSection title="Choices">
        <Segmented label="Camera" value={mode} onChange={setMode} options={MODES} />
        <Row>
          <Segmented label="Camera, icons only" iconsOnly value={mode} onChange={setMode} options={MODES} />
          <Segmented label="Grid style" value="planes" onChange={() => undefined} options={[{ value: 'planes', label: 'Planes' }, { value: 'lattice', label: 'Lattice' }]} disabled />
        </Row>
        <Raw id="mode" value={() => `camera ${mode}`} />
        <Select label="Star type" value={star} onChange={setStar} options={STARS} />
        <Select label="Disabled" value="sun" onChange={() => undefined} options={STARS} disabled />
        <Raw id="star" value={() => `star ${star}`} />
      </PanelSection>
      <PanelSection title="Switches and sliders">
        <Toggle label="Bloom" checked={bloom} onChange={setBloom} />
        <Toggle label="True colour" hint="Show temperatures as they are." checked={false} onChange={() => undefined} />
        <Toggle label="Unavailable here" checked onChange={() => undefined} disabled />
        <Slider label="Exposure" min={-3} max={3} value={exposure} onChange={setExposure} valueText={(v) => `${formatNumber(v, 3, { notation: 'times' })} stops`} />
        <Slider label="Time warp" min={1e-6} max={1e9} scale="log" value={warp} onChange={setWarp} valueText={(v) => `${formatNumber(v, 3, { notation: 'times' })} ×`} />
        <Slider label="Disabled" min={0} max={1} value={0.4} onChange={() => undefined} disabled />
        <Raw id="warp" value={() => `warp ${String(warp)}`} />
      </PanelSection>
      <PanelSection title="Tabs and disclosure">
        <Tabs id="kg-tabs" label="Editor sections" value={tab} onChange={setTab} tabs={TABS} />
        <TabPanel tabs="kg-tabs" value="bodies" active={tab === 'bodies'}><p class="kg-text">The bodies of the scene.</p></TabPanel>
        <TabPanel tabs="kg-tabs" value="view" active={tab === 'view'}><p class="kg-text">What the picture shows.</p></TabPanel>
        <TabPanel tabs="kg-tabs" value="notes" active={tab === 'notes'}><p class="kg-text">What is computed and what is approximate.</p></TabPanel>
        <Disclosure title="Disk" defaultOpen aside="on">
          <Toggle label="Moving pattern" hint="Decoration: it makes the rotation visible." checked onChange={() => undefined} />
        </Disclosure>
        <Disclosure title="All values and sources, with a title long enough that it has to wrap onto a second line" label="All values and sources, with a title long enough that it has to wrap onto a second line, Sagittarius A*">
          <p class="kg-text">A long title grows the button; it does not spill out of it.</p>
        </Disclosure>
        <Disclosure title="Advanced">
          <p class="kg-text">Folded until asked for.</p>
        </Disclosure>
      </PanelSection>
    </Panel>
  );
}

const MEANINGS: Readonly<Record<OverlayKey, string>> = {
  horizon: 'Nothing comes back from inside it.',
  ergosphere: 'Inside it nothing can stand still.',
  photonOrbit: 'Where light can circle the hole.',
  isco: 'The last circular orbit that lasts.',
  tidalRadius: 'Inside it the star is pulled apart.',
  orbitPaths: 'Where the selected body is going.',
  alert: 'The star is swallowed whole.',
};

function OverlaysPanel() {
  const [on, setOn] = useState<Readonly<Record<string, boolean>>>({ horizon: true, photonOrbit: true });
  return (
    <Panel title="Overlays" icon="layers" sheet={false}>
      {OVERLAY_KEYS.map((key) => (
        <Toggle
          key={key}
          label={OVERLAY_STYLES[key].label}
          hint={MEANINGS[key]}
          adornment={<OverlaySwatch overlay={key} />}
          checked={on[key] === true}
          onChange={(v) => setOn({ ...on, [key]: v })}
        />
      ))}
    </Panel>
  );
}

function ReadoutsPanel() {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState(['Earth', 'Jupiter', 'S2']);
  const [depth, setDepth] = useState(unit('km').sim * 3);
  return (
    <Panel title="Read-outs and messages" icon="wave" sheet={false}>
      <PanelSection title="Progress">
        <Progress label="Loading the star catalogue" value={loaded} showLabel />
        <Progress label="Compiling shaders" showLabel />
        <Progress label="Done" value={1} />
      </PanelSection>
      <PanelSection title="Sparklines">
        <div class="kg-sparks">
          <span>Strain, live, with gaps</span>
          <Sparkline label="Strain over the last twelve seconds" values={strain} tone="accent" />
          <span>Ringdown</span>
          <Sparkline label="A ringdown" values={steady} />
          <span>Constant</span>
          <Sparkline label="A constant series" values={[2, 2, 2, 2]} tone="isco" />
          <span>Empty</span>
          <Sparkline label="An empty series" values={[]} />
        </div>
      </PanelSection>
      <PanelSection title="Messages">
        <Row>
          <Button onClick={() => toast('Scene link copied.', { tone: 'ok' })}>Show a toast</Button>
          <Button onClick={() => toast('The gas layer was turned off: this GPU cannot draw it.', { tone: 'danger', timeout: 0 })}>Show a problem</Button>
          <Button onClick={() => toast('Time is paused while you edit.')}>Show a note</Button>
        </Row>
        <Row>
          <Button icon="copy" onClick={() => setOpen(true)}>Open a dialog</Button>
        </Row>
      </PanelSection>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Remove bodies"
        actions={<><Button variant="quiet" onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" onClick={() => { setOpen(false); toast('Bodies removed.', { tone: 'ok' }); }}>Done</Button></>}
      >
        <ul class="kg-list">
          {rows.map((name) => (
            <li key={name}>
              <span>{name}</span>
              <IconButton icon="trash" label={`Remove ${name}`} onClick={() => setRows(rows.filter((r) => r !== name))} />
            </li>
          ))}
        </ul>
        {rows.length === 0 && <p class="kg-text">Nothing is left to remove.</p>}
        <Quantity label="Search depth" dimension="length" value={depth} onChange={setDepth} />
      </Dialog>
    </Panel>
  );
}

function SheetDemo() {
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  return (
    <>
      <Row>
        <Button onClick={() => setOpen(!open)} pressed={open}>Show a docked panel (a sheet below 900 px)</Button>
      </Row>
      {open && (
        <Panel title="Notes" icon="notes" dock="bottom" collapsed={collapsed} onCollapse={setCollapsed} onClose={() => setOpen(false)}>
          <p class="kg-text">Below 900 px this panel is a sheet fixed to the bottom edge. Above it, it sits where the shell puts it.</p>
          <Toggle label="A switch in the sheet" checked onChange={() => undefined} />
        </Panel>
      )}
    </>
  );
}

const SWATCHES = ['--c-ground', '--c-panel-solid', '--c-well', '--c-raise', '--c-raise-hover', '--c-edge', '--c-text-faint', '--c-text-dim', '--c-text', '--c-accent', '--c-accent-strong', '--c-focus', '--c-danger', '--c-ok'];

function LookPanel() {
  return (
    <Panel title="Icons and colours" icon="star" sheet={false}>
      <PanelSection title="Icons">
        <div class="kg-icons">
          {ICON_NAMES.map((name) => <div key={name} class="kg-icon"><Icon name={name} /><span>{name}</span></div>)}
        </div>
      </PanelSection>
      <PanelSection title="Colours">
        <div class="kg-swatches">
          {SWATCHES.map((token) => <div key={token} class="kg-swatch"><i style={{ background: `var(${token})` }} />{token.slice(4)}</div>)}
        </div>
      </PanelSection>
      <PanelSection title="Type">
        <p class="kg-text">Panels are quiet: this is body text, dimmed.</p>
        <p class="kg-cap">A caption, the faintest text there is.</p>
        <p class="ek-num">0123456789 1.496e8 4.3e6 0.998</p>
      </PanelSection>
    </Panel>
  );
}

function Gallery() {
  return (
    <main class="kg">
      <header class="kg-top">
        <h1>Ergosphere kit</h1>
        <p>Every control, in every state. The bright smear behind stands in for the picture.</p>
      </header>
      <div class="kg-grid">
        <HolePanel />
        <VectorPanel />
        <StatesPanel />
        <ControlsPanel />
        <OverlaysPanel />
        <ReadoutsPanel />
        <LookPanel />
      </div>
      <SheetDemo />
      <ToastHost />
    </main>
  );
}

const root = document.getElementById('kit');
if (root) render(<Gallery />, root);
