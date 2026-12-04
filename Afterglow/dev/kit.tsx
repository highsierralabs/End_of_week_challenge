// The UI kit gallery (plan T10): every kit component in its states on the real theme, shown in
// quantity the way the studio will use them: a mocked 24-parameter synth panel built with
// ParamGroup, an eight-strip mixer with moving meters, a 16 by 12 step grid with a running
// playhead, and a song grid of clip slots. Dev only: vite serves dev/*.html, never builds them.
//
// Before changing it: the browser check in shots/ finds controls here by accessible name
// ("Demo cutoff") and reads the counters by data-testid; keep those stable.

import { type ComponentChildren, render } from 'preact';
import { signal } from '@preact/signals';
import { type ParamSpec, MIX_PARAMS, TRACK_ROLES, type TrackRole, paramValue } from '../src/contracts';
import {
  Button,
  Dialog,
  Fader,
  ICON_NAMES,
  Icon,
  IconButton,
  Knob,
  Menu,
  Meter,
  Pad,
  Panel,
  ParamGroup,
  Progress,
  ROLE_LABELS,
  Segmented,
  Select,
  Sheet,
  Spinner,
  Stepper,
  TabPanel,
  Tabs,
  TextField,
  ToastHost,
  Toggle,
  Toolbar,
  ToolbarDivider,
  Tooltip,
  groupParams,
  roleStyle,
  toast,
} from '../src/ui/kit';
import '../src/ui/kit/theme.css';

// ---------------------------------------------------------------------------------------------
// Made-up data.

/** A made-up subtractive synth: 24 parameters in 5 groups, to show ParamGroup in quantity. */
const SYNTH: ParamSpec[] = [
  { id: 'osc.wave', label: 'Wave', group: 'Oscillators', min: 0, max: 3, def: 0, curve: 'enum', options: ['Saw', 'Pulse', 'Tri', 'Sine'] },
  { id: 'osc.sync', label: 'Sync', group: 'Oscillators', min: 0, max: 1, def: 0, curve: 'bool', hint: 'Restart oscillator 2 with oscillator 1.' },
  { id: 'osc.semi', label: 'Semi', group: 'Oscillators', min: -24, max: 24, def: 0, curve: 'int', unit: 'st', hint: 'Tune oscillator 2 in semitones.' },
  { id: 'osc.detune', label: 'Detune', group: 'Oscillators', min: -50, max: 50, def: 7, curve: 'lin', unit: 'ct', hint: 'Fine tune oscillator 2 in cents.' },
  { id: 'osc.pw', label: 'Width', group: 'Oscillators', min: 0.05, max: 0.95, def: 0.5, curve: 'lin', hint: 'Pulse width.' },
  { id: 'osc.mix', label: 'Mix', group: 'Oscillators', min: 0, max: 1, def: 0.4, curve: 'lin', hint: 'Balance of oscillator 1 and 2.' },
  { id: 'osc.sub', label: 'Sub', group: 'Oscillators', min: 0, max: 1, def: 0.2, curve: 'lin', hint: 'Sub oscillator level, one octave down.' },
  { id: 'filter.mode', label: 'Mode', group: 'Filter', min: 0, max: 3, def: 0, curve: 'enum', options: ['LP 24', 'LP 12', 'BP', 'HP'] },
  { id: 'filter.cutoff', label: 'Cutoff', group: 'Filter', min: 20, max: 20000, def: 1800, curve: 'exp', unit: 'Hz', hint: 'Where the filter starts to cut.' },
  { id: 'filter.res', label: 'Resonance', group: 'Filter', min: 0, max: 1, def: 0.35, curve: 'lin', hint: 'Emphasis at the cutoff.' },
  { id: 'filter.drive', label: 'Drive', group: 'Filter', min: 0, max: 1, def: 0.15, curve: 'lin', hint: 'Saturation into the filter.' },
  { id: 'filter.env', label: 'Env amount', group: 'Filter', min: -1, max: 1, def: 0.45, curve: 'lin', hint: 'How far the envelope moves the cutoff.' },
  { id: 'amp.attack', label: 'Attack', group: 'Amp envelope', min: 1, max: 5000, def: 4, curve: 'exp', unit: 'ms' },
  { id: 'amp.decay', label: 'Decay', group: 'Amp envelope', min: 1, max: 5000, def: 380, curve: 'exp', unit: 'ms' },
  { id: 'amp.sustain', label: 'Sustain', group: 'Amp envelope', min: 0, max: 1, def: 0.6, curve: 'lin' },
  { id: 'amp.release', label: 'Release', group: 'Amp envelope', min: 1, max: 8000, def: 520, curve: 'exp', unit: 'ms' },
  { id: 'lfo.shape', label: 'Shape', group: 'LFO', min: 0, max: 4, def: 0, curve: 'enum', options: ['Sine', 'Triangle', 'Saw', 'Square', 'Random'] },
  { id: 'lfo.dest', label: 'Target', group: 'LFO', min: 0, max: 3, def: 1, curve: 'enum', options: ['Pitch', 'Cutoff', 'Width', 'Amp'] },
  { id: 'lfo.rate', label: 'Rate', group: 'LFO', min: 0.05, max: 20, def: 2.5, curve: 'exp', unit: 'Hz' },
  { id: 'lfo.depth', label: 'Depth', group: 'LFO', min: 0, max: 1, def: 0.2, curve: 'lin' },
  { id: 'voice.mode', label: 'Voices', group: 'Voice', min: 0, max: 2, def: 0, curve: 'enum', options: ['Poly', 'Mono', 'Legato'] },
  { id: 'voice.glide', label: 'Glide', group: 'Voice', min: 1, max: 2000, def: 60, curve: 'exp', unit: 'ms' },
  { id: 'voice.unison', label: 'Unison', group: 'Voice', min: 1, max: 8, def: 2, curve: 'int', unit: 'x' },
  { id: 'voice.level', label: 'Level', group: 'Voice', min: -24, max: 6, def: -3, curve: 'lin', unit: 'dB' },
];

const DRUM_LANES = ['Kick', 'Snare', 'Clap', 'Rim', 'Closed hat', 'Open hat', 'Low tom', 'Mid tom', 'High tom', 'Cowbell', 'Crash', 'Ride'];

/** The gallery's starting pattern: 12 lanes by 16 steps; 2 is an accent. */
const PATTERN: number[][] = [
  [2, 0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 1, 1, 0, 0, 0],
  [0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 1],
  [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0],
  [0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0],
  [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0],
];

const TRACK_NAMES: Record<TrackRole, string> = { drums: 'Drums', bass: 'Bass', chords: 'Chords', arp: 'Arp', lead: 'Lead', pad: 'Pad', keys: 'Keys', fx: 'Risers' };
const SECTIONS = ['Intro', 'Verse', 'Chorus', 'Outro'];
const CLIPS: (string | null)[][] = [
  ['Four floor', 'Four floor', 'Fill and go', 'Four floor'],
  [null, 'Pulse', 'Octaves', 'Pulse'],
  ['Wide', 'Wide', 'Lift', null],
  [null, 'Run up', 'Run up', null],
  [null, null, 'Hook', 'Hook echo'],
  ['Haze', 'Haze', 'Haze', 'Haze'],
  [null, 'Stabs', 'Stabs', null],
  ['Sweep', null, 'Sweep', 'Tail'],
];

// ---------------------------------------------------------------------------------------------
// State.

const playing = signal(true);
const looping = signal(true);
const recording = signal(false);
const bpm = signal(112);
const step = signal(0);
const synthRole = signal<TrackRole>('lead');
const synthValues = signal<Record<string, number>>({});
const pattern = signal(PATTERN.map((r) => r.slice()));

const gainSpec = MIX_PARAMS.find((p) => p.id === 'mix.gain')!;
const panSpec = MIX_PARAMS.find((p) => p.id === 'mix.pan')!;
const sendSpecs = MIX_PARAMS.filter((p) => p.group === 'Sends').slice(0, 3);
const strips = TRACK_ROLES.map((role, i) => ({
  role,
  gain: signal([-4, -6, -9, -11, -7, -12, -10, -15][i]!),
  pan: signal([0, 0, -0.3, 0.45, 0.1, -0.15, 0.35, 0][i]!),
  sends: sendSpecs.map((s, j) => signal(paramValue(s, {}) + [0.15, 0.3, 0.45][j]! * ((i % 3) / 2))),
  mute: signal(i === 7),
  solo: signal(false),
  level: signal(0),
}));
const master = { gain: signal(0), level: signal(0) };
const masterSpec: ParamSpec = { id: 'master.gain', label: 'Master', group: 'Master', min: -60, max: 6, def: 0, curve: 'lin', unit: 'dB' };

// Knob demo counters, read by the browser check.
const demoCutoff = signal(1200);
const demoPan = signal(0);
const demoWave = signal(1);
const demoInputs = signal(0);
const demoCommits = signal(0);
const lastCommit = signal<number | null>(null);

const dialogOpen = signal(false);
const sheetOpen = signal(false);
const songTitle = signal('Night drive');
const scale = signal('minor');
const tab = signal<'song' | 'clip' | 'synth' | 'mix'>('song');
const barTab = signal<'song' | 'clip' | 'synth' | 'mix' | 'export'>('clip');
const bars = signal(4);
const swing = signal(0.1);
const keyLock = signal(true);
const arpOn = signal(false);
const grid = signal<'16' | '8' | '32'>('16');
const progress = signal(0.42);

// Revision 2 demos: a dialog with controls nobody can reach, a button replaced by a progress bar,
// a knob that can be taken away mid-gesture, and a row of pads with one tab stop.
const fileOpen = signal(false);
const fileBusy = signal(false);
const goneShown = signal(true);
const goneValue = signal(0.5);
const goneInputs = signal(0);
const goneCommits = signal(0);
const goneLast = signal<number | null>(null);
const rovingAt = signal(0);
const rovingOn = signal([true, false, false, true]);

// ---------------------------------------------------------------------------------------------
// Fake meters and playhead at about 45 frames a second.

const env = new Float64Array(8);
let lastStep = -1;
let lastFrame = 0;
let stepClock = 0;
function frame(t: number) {
  requestAnimationFrame(frame);
  if (t - lastFrame < 22) return;
  const dt = Math.min(0.1, (t - lastFrame) / 1000);
  lastFrame = t;
  if (playing.value) {
    stepClock += dt * (bpm.value / 60) * 4;
    const s = Math.floor(stepClock) % 16;
    if (s !== lastStep) {
      lastStep = s;
      step.value = s;
      const p = pattern.value;
      const hit = (lane: number) => (p[lane]?.[s] ?? 0) > 0;
      if (hit(0) || hit(1) || hit(2)) env[0] = 1;
      else if (hit(4)) env[0] = Math.max(env[0]!, 0.45);
      if (s % 2 === 0) env[1] = 0.85;
      if (s % 8 === 0) env[2] = 0.7;
      env[3] = 0.55 + 0.3 * ((s * 7) % 5) / 5;
      if (s === 0 || s === 3 || s === 6 || s === 10) env[4] = 0.95;
      if (s % 4 === 2) env[6] = 0.6;
      if (s === 12) env[7] = 0.5;
    }
  }
  const decay = [9, 5, 1.6, 10, 2.5, 0, 6, 1.2];
  let sum = 0;
  let solo = false;
  for (const st of strips) solo ||= st.solo.value;
  strips.forEach((st, i) => {
    if (i === 5) env[5] = playing.value ? 0.5 + 0.12 * Math.sin(t / 700) : env[5]! * Math.exp(-4 * dt);
    else env[i] = env[i]! * Math.exp(-decay[i]! * dt);
    const silent = st.mute.value || (solo && !st.solo.value);
    const lvl = silent ? 0 : env[i]! * 10 ** (st.gain.value / 20) * 1.6 * (0.92 + Math.random() * 0.08);
    st.level.value = lvl;
    sum += lvl * lvl;
  });
  master.level.value = Math.sqrt(sum) * 10 ** (master.gain.value / 20);
}
requestAnimationFrame(frame);

// ---------------------------------------------------------------------------------------------
// Views.

function TopBar() {
  const beat = `1.${1 + Math.floor(step.value / 4)}.${1 + (step.value % 4)}`;
  return (
    <header class="kg-top">
      <div class="kg-brand">
        <h1>After<span>glow</span></h1>
        <p>UI kit and theme</p>
      </div>
      <Toolbar label="Transport">
        <div class="kg-transport">
          <IconButton icon={playing.value ? 'pause' : 'play'} label={playing.value ? 'Pause' : 'Play'} variant={playing.value ? 'lit' : 'solid'} tone="ok" onClick={() => (playing.value = !playing.value)} />
          <IconButton icon="stop" label="Stop" onClick={() => { playing.value = false; stepClock = 0; step.value = 0; }} />
          <IconButton icon="record" label="Record" variant={recording.value ? 'lit' : 'ghost'} tone="danger" pressed={recording.value} onClick={() => (recording.value = !recording.value)} />
          <IconButton icon="loop" label="Loop" variant={looping.value ? 'lit' : 'ghost'} pressed={looping.value} onClick={() => (looping.value = !looping.value)} />
        </div>
        <span class="kg-pos ag-num" aria-label="Position">{beat}</span>
        <Stepper label="Tempo" hideLabel unit="bpm" value={bpm.value} min={40} max={220} onChange={(v) => (bpm.value = v)} />
        <ToolbarDivider />
        <IconButton icon="undo" label="Undo" variant="ghost" onClick={() => toast('Undid the last change')} />
        <IconButton icon="redo" label="Redo" variant="ghost" disabled />
        <Menu
          label="Song menu"
          icon="more"
          iconOnly
          align="end"
          items={[
            { id: 'new', label: 'New song', icon: 'sparkle', hint: 'N' },
            { id: 'share', label: 'Copy share link', icon: 'link' },
            { id: 'wav', label: 'Download WAV', icon: 'download' },
            { id: 'video', label: 'Record a video', icon: 'video' },
            { id: 'lock', label: 'Key lock', checked: keyLock.value },
            { id: 'clear', label: 'Clear song', icon: 'trash', danger: true },
          ]}
          onSelect={(id) => (id === 'lock' ? (keyLock.value = !keyLock.value) : toast(`Chose "${id}"`))}
        />
      </Toolbar>
    </header>
  );
}

function Section(props: { title: string; note?: string; children: ComponentChildren; id?: string }) {
  return (
    <section class="kg-section" id={props.id} aria-label={props.title}>
      <div class="kg-h">
        <h2>{props.title}</h2>
        {props.note && <p>{props.note}</p>}
      </div>
      {props.children}
    </section>
  );
}

function Colours() {
  const surfaces: [string, string][] = [['--ground', 'ground'], ['--s1', 's1 panel'], ['--s2', 's2 well'], ['--s3', 's3 raised'], ['--s4', 's4 pressed'], ['--overlay', 'overlay']];
  return (
    <>
      <div class="kg-swatches">
        {TRACK_ROLES.map((r) => (
          <div class="kg-swatch" data-role={r} key={r}>
            <i /><i /><i />
            <span><b>{ROLE_LABELS[r]}</b><code>--role-{r}</code></span>
          </div>
        ))}
      </div>
      <div class="kg-surfaces">
        {surfaces.map(([v, name]) => (
          <div class="kg-surface" style={{ background: `var(${v})` }} key={v}>{name}</div>
        ))}
        {(['ok', 'warn', 'danger', 'accent'] as const).map((t) => (
          <div class="kg-surface" style={{ ...roleStyle(t), background: 'var(--hue-dim)', borderColor: 'var(--hue)', color: 'var(--text)' }} key={t}>{t}</div>
        ))}
      </div>
    </>
  );
}

function SynthPanel() {
  const groups = groupParams(SYNTH);
  const values = synthValues.value;
  const set = (id: string, v: number) => (synthValues.value = { ...synthValues.value, [id]: v });
  return (
    <div style={roleStyle(synthRole.value)}>
      <Panel
        title={`${ROLE_LABELS[synthRole.value]} synth`}
        actions={
          <>
            <Select
              label="Preset"
              hideLabel
              size="sm"
              value="glass"
              options={[{ value: 'glass', label: 'Glass lead' }, { value: 'warm', label: 'Warm saw' }, { value: 'sub', label: 'Round sub' }]}
              onChange={(v) => toast(`Preset ${v}`)}
            />
            <IconButton icon="dice" label="Random patch" variant="ghost" size="sm" onClick={() => toast('Rolled a new patch')} />
            <IconButton icon="undo" label="Reset to defaults" variant="ghost" size="sm" onClick={() => (synthValues.value = {})} />
          </>
        }
      >
        <div class="kg-row" style={{ marginBottom: 'var(--sp-4)' }}>
          <Segmented
            label="Synth colour"
            size="sm"
            options={TRACK_ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))}
            value={synthRole.value}
            onChange={(r) => (synthRole.value = r)}
          />
        </div>
        <div class="kg-synth">
          {groups.map((g) => (
            <ParamGroup key={g.group} title={g.group} specs={g.specs} values={values} onInput={set} onCommit={set} />
          ))}
        </div>
      </Panel>
    </div>
  );
}

function Strip({ s }: { s: (typeof strips)[number] }) {
  const name = TRACK_NAMES[s.role];
  return (
    <div class="kg-strip" data-role={s.role}>
      <div class="kg-strip-name">{name}</div>
      <div class="kg-strip-sends">
        {sendSpecs.map((spec, j) => (
          <Knob key={spec.id} spec={spec} size="sm" value={s.sends[j]!.value} ariaLabel={`${name} ${spec.label.toLowerCase()} send`} onInput={(v) => (s.sends[j]!.value = v)} />
        ))}
      </div>
      <Knob spec={panSpec} size="sm" value={s.pan.value} ariaLabel={`${name} pan`} onInput={(v) => (s.pan.value = v)} />
      <Fader spec={gainSpec} value={s.gain.value} length={150} meter={s.level} ariaLabel={`${name} level`} label="" onInput={(v) => (s.gain.value = v)} />
      <div class="kg-strip-ms">
        <Toggle size="sm" led={false} label="M" ariaLabel={`Mute ${name.toLowerCase()}`} tone="warn" checked={s.mute.value} onChange={(v) => (s.mute.value = v)} />
        <Toggle size="sm" led={false} label="S" ariaLabel={`Solo ${name.toLowerCase()}`} tone="ok" checked={s.solo.value} onChange={(v) => (s.solo.value = v)} />
      </div>
    </div>
  );
}

function Mixer() {
  return (
    <div class="kg-mixer-scroll">
      <div class="kg-mixer" role="group" aria-label="Mixer">
        {strips.map((s) => <Strip s={s} key={s.role} />)}
        <div class="kg-strip kg-master" data-role="fx" style={roleStyle('accent')}>
          <div class="kg-strip-name">Master</div>
          <div class="kg-strip-sends kg-master-space" />
          <Fader spec={masterSpec} value={master.gain.value} length={150} meter={master.level} label="" ariaLabel="Master level" onInput={(v) => (master.gain.value = v)} />
          <div class="kg-strip-ms" style={{ height: 'var(--ctl-h-sm)' }} />
        </div>
      </div>
    </div>
  );
}

function StepGrid() {
  const p = pattern.value;
  const cur = playing.value ? step.value : -1;
  const toggle = (lane: number, i: number) => {
    const next = p.map((r) => r.slice());
    const row = next[lane]!;
    row[i] = row[i] ? 0 : 1;
    pattern.value = next;
  };
  return (
    <div class="kg-grid-scroll" data-role="drums">
      <div class="kg-grid" role="grid" aria-label="Drum steps">
        {DRUM_LANES.map((lane, l) => (
          <div class="kg-steps" role="row" key={lane}>
            <span class="kg-lane" role="rowheader">{lane}</span>
            {p[l]!.map((v, i) => (
              <span role="gridcell" key={i} class={i > 0 && i % 4 === 0 ? 'kg-beatgap' : undefined}>
                <Pad on={v > 0} accent={v > 1} playing={i === cur} beat={i % 4 === 0} label={`${lane}, step ${i + 1}`} onToggle={() => toggle(l, i)} />
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function SongGrid() {
  const cur = 2;
  return (
    <div class="kg-grid-scroll">
    <div class="kg-songgrid" role="group" aria-label="Song clips">
      <span />
      {SECTIONS.map((s, i) => <span class="kg-sechead" key={s} style={i === cur ? { color: 'var(--text)' } : undefined}>{s}</span>)}
      {TRACK_ROLES.map((r, t) => (
        <div style={{ display: 'contents' }} data-role={r} key={r}>
          <span class="kg-lane" style={{ color: 'var(--hue)' }}>{TRACK_NAMES[r]}</span>
          {CLIPS[t]!.map((c, i) => (
            <Pad key={i} shape="slot" on={c !== null} playing={c !== null && i === cur && playing.value} label={c ? `${TRACK_NAMES[r]}, ${SECTIONS[i]}: ${c}` : `${TRACK_NAMES[r]}, ${SECTIONS[i]}: empty`} onClick={() => toast(c ? `Opened ${c}` : 'Empty slot')}>
              {c ?? ''}
            </Pad>
          ))}
        </div>
      ))}
    </div>
    </div>
  );
}

function KnobDemo() {
  const cutoff: ParamSpec = { id: 'demo.cutoff', label: 'Cutoff', group: 'Demo', min: 20, max: 20000, def: 1200, curve: 'exp', unit: 'Hz' };
  const wave: ParamSpec = { id: 'demo.wave', label: 'Wave', group: 'Demo', min: 0, max: 3, def: 0, curve: 'enum', options: ['Saw', 'Pulse', 'Tri', 'Sine'] };
  const lfo: ParamSpec = { id: 'demo.rate', label: 'Rate', group: 'Demo', min: 0.05, max: 20, def: 2, curve: 'exp', unit: 'Hz' };
  return (
    <Panel title="Knobs">
      <div class="kg-row" style={{ alignItems: 'flex-end' }}>
        <Knob
          spec={cutoff}
          size="lg"
          ariaLabel="Demo cutoff"
          value={demoCutoff.value}
          onInput={(v) => { demoCutoff.value = v; demoInputs.value++; }}
          onCommit={(v) => { demoCommits.value++; lastCommit.value = v; }}
        />
        <Knob spec={panSpec} size="lg" ariaLabel="Demo pan" value={demoPan.value} onInput={(v) => (demoPan.value = v)} />
        <Knob spec={wave} size="md" ariaLabel="Demo wave" value={demoWave.value} onInput={(v) => (demoWave.value = v)} />
        <Knob spec={lfo} size="md" ariaLabel="Demo rate" showValue value={2} onInput={() => undefined} tone="arp" />
        <Knob spec={lfo} size="sm" ariaLabel="Demo small" value={0.4} onInput={() => undefined} tone="bass" />
        <Knob spec={lfo} size="sm" ariaLabel="Demo disabled" value={6} onInput={() => undefined} disabled />
      </div>
      <p class="kg-counts" data-testid="knob-counts">
        Inputs <b data-testid="input-count">{demoInputs}</b> · commits <b data-testid="commit-count">{demoCommits}</b> · last <b data-testid="last-commit">{lastCommit.value === null ? 'none' : lastCommit.value.toFixed(1)}</b>
      </p>
    </Panel>
  );
}

const steadyLevel = signal(0.5);

function FaderDemo() {
  return (
    <Panel title="Faders and meters">
      <div class="kg-row" style={{ alignItems: 'flex-start', gap: 'var(--sp-6)' }}>
        <Fader spec={gainSpec} value={strips[1]!.gain.value} meter={strips[1]!.level} tone="bass" ariaLabel="Demo bass level" onInput={(v) => (strips[1]!.gain.value = v)} />
        <Fader spec={panSpec} value={strips[3]!.pan.value} tone="arp" ariaLabel="Demo arp pan" onInput={(v) => (strips[3]!.pan.value = v)} />
        <div class="kg-stack">
          <Fader spec={MIX_PARAMS.find((p) => p.id === 'mix.lowCut')!} orientation="horizontal" value={120} tone="keys" ariaLabel="Demo low cut" onInput={() => undefined} />
          <Fader spec={sendSpecs[2]!} orientation="horizontal" value={strips[2]!.sends[2]!.value} tone="chords" ariaLabel="Demo reverb send" onInput={(v) => (strips[2]!.sends[2]!.value = v)} />
          <div class="kg-row">
            {strips.map((s) => <Meter key={s.role} level={s.level} tone={s.role} peakHold />)}
            <Meter level={steadyLevel} orientation="vertical" />
          </div>
        </div>
      </div>
    </Panel>
  );
}

function Controls() {
  return (
    <Panel title="Buttons and fields">
      <div class="kg-row">
        <span class="kg-cap">Buttons</span>
        <Button>New song</Button>
        <Button icon="sparkle" tone="accent">Write a part</Button>
        <Button variant="ghost" icon="copy">Duplicate</Button>
        <Button variant="lit" tone="ok" icon="play">Playing</Button>
        <Button variant="lit" tone="drums">Drums</Button>
        <Button disabled>Disabled</Button>
      </div>
      <div class="kg-row">
        <span class="kg-cap">Sizes</span>
        <Button size="sm">Small</Button>
        <Button>Medium</Button>
        <Button size="lg" icon="download">Download WAV</Button>
        <IconButton icon="share" label="Share" />
        <IconButton icon="trash" label="Delete clip" variant="ghost" />
        <IconButton icon="expand" label="Full screen" variant="ghost" size="sm" />
      </div>
      <div class="kg-row">
        <span class="kg-cap">Toggles</span>
        <Toggle label="Key lock" icon="lock" checked={keyLock.value} onChange={(v) => (keyLock.value = v)} />
        <Toggle label="Arp" tone="arp" checked={arpOn.value} onChange={(v) => (arpOn.value = v)} />
        <Toggle label="Loop" checked={looping.value} onChange={(v) => (looping.value = v)} />
        <Toggle size="sm" led={false} label="M" ariaLabel="Mute demo" tone="warn" checked onChange={() => undefined} />
        <Toggle size="sm" led={false} label="S" ariaLabel="Solo demo" tone="ok" checked={false} onChange={() => undefined} />
      </div>
      <div class="kg-row">
        <span class="kg-cap">Choices</span>
        <Segmented label="Grid" options={[{ value: '8', label: '1/8' }, { value: '16', label: '1/16' }, { value: '32', label: '1/32' }]} value={grid.value} onChange={(v) => (grid.value = v)} />
        <Segmented
          label="Editor"
          options={[{ value: 'grid', label: 'Steps', icon: 'grid', iconOnly: true }, { value: 'piano', label: 'Piano roll', icon: 'piano', iconOnly: true }, { value: 'wave', label: 'Wave', icon: 'wave', iconOnly: true }]}
          value="piano"
          onChange={() => undefined}
        />
        <Select label="Scale" hideLabel value={scale.value} options={[{ value: 'minor', label: 'A minor' }, { value: 'major', label: 'C major' }, { value: 'dorian', label: 'D dorian' }]} onChange={(v) => (scale.value = v)} />
      </div>
      <div class="kg-row" style={{ alignItems: 'flex-end' }}>
        <span class="kg-cap">Fields</span>
        <Stepper label="Bars" value={bars.value} min={1} max={16} onChange={(v) => (bars.value = v)} />
        <Stepper label="Swing" value={swing.value} min={0} max={0.6} step={0.05} onChange={(v) => (swing.value = v)} />
        <TextField label="Song title" value={songTitle.value} onInput={(v) => (songTitle.value = v)} onCommit={(v) => toast(`Renamed to ${v}`)} />
      </div>
    </Panel>
  );
}

function Navigation() {
  const tabs = [
    { id: 'song', label: 'Song', icon: 'song' },
    { id: 'clip', label: 'Clip', icon: 'piano' },
    { id: 'synth', label: 'Synth', icon: 'sliders' },
    { id: 'mix', label: 'Mixer', icon: 'mixer' },
  ] as const;
  return (
    <Panel title="Tabs and toolbars" lit={false}>
      <Tabs id="kg-tabs" label="Views" tabs={tabs} value={tab.value} onChange={(v) => (tab.value = v)} />
      {tabs.map((t) => (
        <TabPanel tabsId="kg-tabs" tab={t.id} active={tab.value === t.id} key={t.id}>
          <p style={{ padding: 'var(--sp-4) 0', color: 'var(--text-dim)', fontSize: 'var(--fs-sm)' }}>The {t.label.toLowerCase()} view goes here.</p>
        </TabPanel>
      ))}
      <Toolbar label="Clip tools">
        <IconButton icon="plus" label="Add clip" size="sm" variant="ghost" />
        <IconButton icon="copy" label="Copy clip" size="sm" variant="ghost" />
        <IconButton icon="trash" label="Delete clip" size="sm" variant="ghost" />
        <ToolbarDivider />
        <IconButton icon="sparkle" label="Write this part again" size="sm" variant="ghost" />
        <IconButton icon="dice" label="Vary" size="sm" variant="ghost" />
        <ToolbarDivider />
        <IconButton icon="chevronLeft" label="Previous clip" size="sm" variant="ghost" />
        <IconButton icon="chevronRight" label="Next clip" size="sm" variant="ghost" />
      </Toolbar>
      <p class="kg-counts" style={{ margin: 'var(--sp-4) 0 var(--sp-2)' }}>Phone tab bar</p>
      <div class="kg-phonebar">
        <Tabs
          id="kg-bar"
          label="Studio sections"
          variant="bar"
          tabs={[...tabs, { id: 'export', label: 'Export', icon: 'share' }]}
          value={barTab.value}
          onChange={(v) => (barTab.value = v)}
        />
      </div>
    </Panel>
  );
}

function Overlays() {
  return (
    <Panel title="Dialogs, menus and status" lit={false}>
      <div class="kg-row">
        <Button onClick={() => (dialogOpen.value = true)}>Open dialog</Button>
        <Button variant="ghost" onClick={() => (sheetOpen.value = true)}>Open sheet</Button>
        <Menu
          label="Clip"
          variant="solid"
          items={[
            { id: 'dup', label: 'Duplicate', icon: 'copy' },
            { id: 'again', label: 'Write again', icon: 'sparkle' },
            { id: 'vary', label: 'Vary', icon: 'dice' },
            { id: 'del', label: 'Delete', icon: 'trash', danger: true },
          ]}
          onSelect={(id) => toast(`Clip: ${id}`)}
        />
        <Button variant="ghost" onClick={() => toast('Link copied', { tone: 'ok' })}>Toast</Button>
        <Tooltip text="Tooltips appear on hover and on keyboard focus.">
          <IconButton icon="help" label="Help" variant="ghost" />
        </Tooltip>
      </div>
      <div class="kg-row" style={{ marginTop: 'var(--sp-5)' }}>
        <div style={{ flex: '1 1 220px' }}>
          <Progress label="Rendering WAV" value={progress.value} showLabel />
        </div>
        <div style={{ flex: '1 1 220px' }}>
          <Progress label="Preparing video" value={null} showLabel tone="danger" />
        </div>
        <Spinner label="Loading" />
      </div>
      <Dialog
        open={dialogOpen.value}
        onClose={() => (dialogOpen.value = false)}
        title="Song settings"
        actions={
          <>
            <Button variant="ghost" onClick={() => (dialogOpen.value = false)}>Cancel</Button>
            <Button variant="lit" onClick={() => { dialogOpen.value = false; toast('Saved'); }}>Save</Button>
          </>
        }
      >
        <div class="kg-stack">
          <TextField label="Title" value={songTitle.value} onInput={(v) => (songTitle.value = v)} />
          <div class="kg-row">
            <Select label="Key" value={scale.value} options={[{ value: 'minor', label: 'A minor' }, { value: 'major', label: 'C major' }, { value: 'dorian', label: 'D dorian' }]} onChange={(v) => (scale.value = v)} />
            <Stepper label="Tempo" unit="bpm" value={bpm.value} min={40} max={220} onChange={(v) => (bpm.value = v)} />
          </div>
          <Toggle label="Key lock" icon="lock" checked={keyLock.value} onChange={(v) => (keyLock.value = v)} />
        </div>
      </Dialog>
      <Sheet
        open={sheetOpen.value}
        onClose={() => (sheetOpen.value = false)}
        title="Take it away"
        actions={<Button variant="lit" icon="download" onClick={() => (sheetOpen.value = false)}>Download WAV</Button>}
      >
        <div class="kg-stack">
          <p>Render the song to a WAV file, copy a link, or record a video of the scene.</p>
          <Progress label="Rendering" value={0.66} showLabel />
          <div class="kg-row">
            <Button icon="link" onClick={() => toast('Link copied', { tone: 'ok' })}>Copy link</Button>
            <Button icon="video" variant="ghost">Record video</Button>
          </div>
        </div>
      </Sheet>
    </Panel>
  );
}

/** The revision 2 fixes, each in a form the browser check in shots/ can drive. */
function Revision2() {
  const amount: ParamSpec = { id: 'demo.amount', label: 'Amount', group: 'Demo', min: 0, max: 1, def: 0.5, curve: 'lin' };
  return (
    <Panel title="Focus and gestures" lit={false}>
      <div class="kg-row">
        <Button onClick={() => { fileBusy.value = false; fileOpen.value = true; }}>Open file dialog</Button>
        <Button variant="ghost" onClick={() => (goneShown.value = !goneShown.value)}>{goneShown.value ? 'Hide knob' : 'Show knob'}</Button>
        {goneShown.value && (
          <Knob
            spec={amount}
            size="md"
            ariaLabel="Demo amount"
            value={goneValue.value}
            onInput={(v) => { goneValue.value = v; goneInputs.value++; }}
            onCommit={(v) => { goneCommits.value++; goneLast.value = v; }}
          />
        )}
      </div>
      <p class="kg-counts" data-testid="gone-counts">
        Inputs <b data-testid="gone-inputs">{goneInputs}</b> · commits <b data-testid="gone-commits">{goneCommits}</b> · last <b data-testid="gone-last">{goneLast.value === null ? 'none' : String(goneLast.value)}</b>
      </p>
      <div class="kg-row" role="group" aria-label="Pads with one tab stop">
        {rovingOn.value.map((on, i) => (
          <Pad
            key={i}
            on={on}
            label={`Roving step ${i + 1}`}
            tone="arp"
            tabIndex={i === rovingAt.value ? 0 : -1}
            onToggle={(v) => { rovingOn.value = rovingOn.value.map((x, j) => (j === i ? v : x)); rovingAt.value = i; }}
          />
        ))}
      </div>
      <Dialog
        open={fileOpen.value}
        onClose={() => (fileOpen.value = false)}
        title="Song file"
        actions={<Button variant="lit" onClick={() => (fileOpen.value = false)}>Done</Button>}
      >
        <div class="kg-stack">
          <p>Out of reach here: a file input with a negative tab index, a hidden button, a closed details, a disabled and an inert one.</p>
          <div class="kg-row">
            {fileBusy.value ? (
              <div style={{ flex: '1 1 220px' }}><Progress label="Saving" value={null} showLabel /></div>
            ) : (
              <Button icon="download" onClick={() => (fileBusy.value = true)}>Start saving</Button>
            )}
            <Button disabled>Disabled</Button>
          </div>
          <button type="button" hidden>Hidden by attribute</button>
          <button type="button" style={{ display: 'none' }}>Hidden by display</button>
          <button type="button" style={{ visibility: 'hidden' }}>Hidden by visibility</button>
          <div inert><button type="button">Inert</button></div>
          <details>
            <summary>More</summary>
            <button type="button">Inside closed details</button>
          </details>
          <input class="ag-visually-hidden" type="file" tabIndex={-1} aria-label="Choose a song file to open" />
        </div>
      </Dialog>
    </Panel>
  );
}

function Icons() {
  return (
    <div class="kg-icons">
      {ICON_NAMES.map((n) => (
        <div class="kg-icon" key={n}>
          <Icon name={n} size={22} />
          <span>{n}</span>
        </div>
      ))}
    </div>
  );
}

function TypeSamples() {
  return (
    <div class="kg-type">
      <div class="t-title">Night drive</div>
      <p class="t-body">Every sound is made in the page. Turn a knob to hear it change; drag with Shift held for fine steps, or double-tap to reset.</p>
      <p class="t-faint">Faint text for hints and captions.</p>
      <div class="t-num ag-num">112.0 bpm · -6.00 dB · 1800 Hz</div>
      <div class="ag-caps">Panel title style</div>
    </div>
  );
}

function Gallery() {
  return (
    <>
      <TopBar />
      <main class="kg">
        <Section title="Synth panel" note="24 parameters in 5 groups, drawn by ParamGroup from a made-up table">
          <SynthPanel />
        </Section>
        <div class="kg-two">
          <Section title="Mixer" note="Eight strips and master, meters at 45 fps">
            <Mixer />
          </Section>
          <Section title="Step grid" note="16 steps by 12 lanes, playhead running">
            <StepGrid />
          </Section>
        </div>
        <Section title="Song" note="Clip slots by track and section">
          <SongGrid />
        </Section>
        <Section title="Controls">
          <div class="kg-demo">
            <KnobDemo />
            <FaderDemo />
          </div>
          <div class="kg-demo" style={{ marginTop: 'var(--sp-4)' }}>
            <Controls />
            <div class="kg-stack">
              <Navigation />
              <Overlays />
              <Revision2 />
            </div>
          </div>
        </Section>
        <Section title="Colour" note="One hue per track role: base, dim and glow">
          <Colours />
        </Section>
        <Section title="Icons">
          <Icons />
        </Section>
        <Section title="Type">
          <TypeSamples />
        </Section>
      </main>
      <ToastHost />
    </>
  );
}

// Let the progress bar move so its transition is visible.
setInterval(() => {
  progress.value = progress.value >= 1 ? 0 : Math.min(1, progress.value + 0.07);
}, 600);

render(<Gallery />, document.getElementById('kit')!);
