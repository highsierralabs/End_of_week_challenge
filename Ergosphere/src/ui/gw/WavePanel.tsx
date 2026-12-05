// The wave panel (plan T27, architecture.md sections 5.6 and 8): what a gravitational-wave
// detector at the visitor's chosen distance and angle would record. A strain trace of h+ and hx
// above a spectrogram of the chirp, on one time axis in the observer's seconds; the live numbers
// of the pair; the remnant card with the published values beside ours; the observer, the switches
// of the grid and the slice, skip ahead, the sound, and the exports.
//
// The one thing to know before changing anything: the plots are drawn by `createWaveEngine`
// straight onto their canvases, never through a Preact render; the component re-renders only
// when the text it shows changes, checked four times a second. A snapshot arrives every frame,
// and re-rendering the panel sixty times a second for numbers that did not move would cost
// more than drawing the plots.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { type ScenarioDef } from '../../contracts/scenario';
import { type WaveViewSettings } from '../../contracts/scene';
import { type AppServices, type Readable } from '../../contracts/ui';
import { LIGHT_YEAR_M, PARSEC_M, SIM_LENGTH_M } from '../../contracts/units';
import { KNOWN_HOLES } from '../../data/blackholes';
import { scenarios as registeredScenarios } from '../../registry/scenarios';
import { waveDisplay } from '../../render/gw/shared';
import { SKIP_OPTION } from '../../sim/systems/merger/wire';
import { Button, Toggle } from '../kit/Button';
import { Disclosure, Segmented, Select, type ChoiceOption } from '../kit/Choice';
import { PanelSection } from '../kit/Panel';
import { Quantity } from '../kit/Quantity';
import { type QuantityUnit, formatNumber } from '../kit/quantity-core';
import { DataList, DataRow } from '../kit/Readouts';
import { Slider } from '../kit/Slider';
import { useReadable } from '../kit/util';
import { SPECTRO_RANGE_DB } from './draw';
import { colormapCss } from './colormap';
import { type WaveEngine, createWaveEngine } from './engine';
import { angleBetween, gwExtraOf, knownHoleOf, mergerExtraOf, observerDirection, observerFromCamera, orbitAxis, strongestPair } from './model';
import { pitchShift } from './sound-link';
import { soundFor, type SoundView } from '../../audio/controller';
import { type Readout, exaggerationNews, readout } from './text';
import './gw.css';

const length = (id: string, label: string, metres: number, menuLabel?: string): QuantityUnit => ({ id, label, sim: metres / SIM_LENGTH_M, ...(menuLabel ? { menuLabel } : {}) });

/** Distances an observer may sit at, from parsecs to gigaparsecs (plan T27). */
export const DISTANCE_UNITS: readonly QuantityUnit[] = [
  length('pc', 'pc', PARSEC_M, 'parsecs'),
  length('kpc', 'kpc', 1e3 * PARSEC_M, 'kiloparsecs'),
  length('Mpc', 'Mpc', 1e6 * PARSEC_M, 'megaparsecs'),
  length('Gpc', 'Gpc', 1e9 * PARSEC_M, 'gigaparsecs'),
  length('ly', 'light years', LIGHT_YEAR_M),
  length('Mly', 'million light years', 1e6 * LIGHT_YEAR_M),
  length('Gly', 'billion light years', 1e9 * LIGHT_YEAR_M),
];
const DIST_MIN = PARSEC_M / SIM_LENGTH_M;
const DIST_MAX = 10e9 * PARSEC_M / SIM_LENGTH_M;

const DEG = Math.PI / 180;

const SKIP_CHOICES: readonly ChoiceOption<string>[] = ['2', '5', '10', '20', '50'].map((v) => ({ value: v, label: `${v} orbits` }));

/** What the store adds to the services beyond the contract, read only where present (the shell spreads the store into `app`). */
interface StoreExtras {
  readonly scenario?: Readable<string | null>;
}

/** The line under the sound switch: what the sound is doing, and the pitch shift while it plays. */
export function soundHint(v: Pick<SoundView, 'state' | 'reason'>, shift: number | null): string {
  switch (v.state) {
    case 'unavailable':
      return v.reason ? `Sound is not available here: ${v.reason}` : 'Sound is not available in this browser.';
    case 'starting':
      return 'Starting the sound.';
    case 'ready':
      return 'On: it starts with your next click or key.';
    case 'on':
      return shift !== null ? `Playing, pitch shifted by ${formatNumber(shift, 3)} times to be heard.` : 'On: playing when there is a wave to hear.';
    default:
      return 'The strain, played as sound.';
  }
}

const NO_SCENARIO: Readable<string | null> = { value: null, peek: () => null, subscribe: (fn) => { fn(null); return () => undefined; } };

function read(app: AppServices, engine: WaveEngine, known: ReturnType<typeof knownHoleOf>): Readout {
  const snapshot = app.snapshot.peek();
  return readout({
    snapshot,
    gw: gwExtraOf(snapshot),
    merger: mergerExtraOf(snapshot),
    distance: app.observer.peek().distance,
    peak: engine.peak(),
    known,
    format: app.format,
  });
}

/**
 * What the grid and the slice show now, from the numbers the wave layers publish each frame
 * (plan T26's `waveDisplay`): the factor the strain is enlarged by, and the grid's spacing beside
 * the wavelength. Null while neither display is drawing.
 */
function displayText(app: AppServices): string | null {
  const d = waveDisplay;
  if (!d.active || (!d.grid && !d.slice)) return null;
  const parts = [`Strain shown ${formatNumber(d.exaggeration, 2, { notation: 'times' })} times larger (${d.manual ? 'as set' : 'chosen automatically'})`];
  if (d.wavelength > 0) parts.push(`wavelength ${app.format(d.wavelength, 'length', 3)}`);
  if (d.grid && d.spacing > 0) parts.push(`grid spacing ${app.format(d.spacing, 'length', 3)}`);
  return `${parts.join('; ')}.`;
}

/** Where the exaggeration slider starts when the visitor takes it over: the factor shown now, if any. */
function manualStart(): number {
  const x = waveDisplay.exaggeration;
  return Number.isFinite(x) && x >= 1 ? Math.min(1e24, Number(x.toPrecision(2))) : 1e20;
}

function download(blob: Blob, name: string): void {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export interface WaveViewProps {
  readonly app: AppServices;
  /** The scenarios to look a catalogued event up in; the registry's unless a test passes others. */
  readonly scenarios?: readonly ScenarioDef[];
}

export function WaveView({ app, scenarios = registeredScenarios }: WaveViewProps) {
  const extras = app as AppServices & StoreExtras;
  const engine = useMemo(() => createWaveEngine(app), [app]);
  const observer = useReadable(app.observer);
  const view = useReadable(app.view);
  const scenarioId = useReadable(extras.scenario ?? NO_SCENARIO);
  const soundCtl = useMemo(() => soundFor(app), [app]);
  const soundView = useReadable(soundCtl.view);
  const soundOn = useReadable(soundCtl.on);
  const shift = useReadable(pitchShift);
  const known = useMemo(() => knownHoleOf(scenarioId, scenarios, KNOWN_HOLES), [scenarioId, scenarios]);

  const root = useRef<HTMLDivElement>(null);
  const traceCanvas = useRef<HTMLCanvasElement>(null);
  const spectroCanvas = useRef<HTMLCanvasElement>(null);
  const [text, setText] = useState<Readout>(() => read(app, engine, known));
  const textKey = useRef('');
  const [display, setDisplay] = useState<string | null>(null);
  const decade = useRef<number | null>(null);
  const [decadeLine, setDecadeLine] = useState('');
  const [distUnit, setDistUnit] = useState('Mpc');
  const [skip, setSkip] = useState('5');
  const [remnantOpen, setRemnantOpen] = useState(true);

  useEffect(() => {
    const t = traceCanvas.current;
    const s = spectroCanvas.current;
    const host = root.current;
    if (!t || !s || !host) return undefined;
    return engine.attach(t, s, host);
  }, [engine]);

  // The read-out, four times a second, re-rendering only when a word or a digit changed.
  useEffect(() => {
    const tick = () => {
      const next = read(app, engine, known);
      const key = JSON.stringify([next.status, next.rows, next.remnant, next.summary]);
      if (key !== textKey.current) { textKey.current = key; setText(next); }
      setDisplay(displayText(app));
      // Rev 5: a line for screen readers only when the factor reaches another power of ten.
      const d = waveDisplay;
      const news = d.active && (d.grid || d.slice) ? exaggerationNews(decade.current, d.exaggeration, d.manual) : { decade: null, line: null };
      decade.current = news.decade;
      if (news.line) setDecadeLine(news.line);
      // For the screenshot scripts and the smoke test: what drawing the plots costs (plan T27, under 2 ms).
      root.current?.setAttribute('data-draw-ms', engine.drawMs().toFixed(3));
      root.current?.setAttribute('data-draw-parts', engine.costs().map((x) => x.toFixed(3)).join(' '));
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [app, engine, known]);

  const waves = view.waves;
  const setWaves = (patch: Partial<WaveViewSettings>) => app.setView({ waves: patch });

  const pair = text.live.pair;
  const snapshot = app.snapshot.peek();
  const fromCamera = () => {
    const cam = app.camera.state()?.pos;
    if (!cam) { app.caption('The camera has no position yet.'); return; }
    const centre = gwExtraOf(snapshot)?.origin ?? pair?.centre ?? [0, 0, 0];
    const o = observerFromCamera(cam, centre);
    app.setObserver(o);
    app.caption(`The detector now looks from where the camera is: ${formatNumber(o.inclination / DEG, 3)}° from the scene's axis.`);
  };
  const livePair = strongestPair(snapshot);
  const axisAngle = livePair ? angleBetween(observerDirection(observer), orbitAxis(livePair)) / DEG : null;
  const active = mergerExtraOf(snapshot)?.active.length ?? 0;
  const canSkip = !!(livePair && livePair.holes) && active === 0 && app.has('merger');

  const doSkip = () => {
    app.send({ type: 'setOption', key: SKIP_OPTION, value: Number(skip) });
    app.caption(`Skipping to ${skip} orbits before the merger.`);
  };

  const exportCsv = () => {
    const csv = engine.csv(`Ergosphere strain trace: observer at ${formatNumber(observer.distance * SIM_LENGTH_M / (1e6 * PARSEC_M), 4)} Mpc, inclination ${formatNumber(observer.inclination / DEG, 4)} deg, azimuth ${formatNumber(observer.azimuth / DEG, 4)} deg; time in seconds at the detector relative to the newest sample, light-travel delay left out; strain dimensionless`);
    if (!csv) { app.caption('There is no wave history to export yet.'); return; }
    download(new Blob([csv], { type: 'text/csv' }), 'strain-trace.csv');
    app.caption('Strain trace saved as CSV.');
  };
  const exportPng = () => {
    void engine.png().then((blob) => {
      if (!blob) { app.caption('The spectrogram could not be saved.'); return; }
      download(blob, 'spectrogram.png');
      app.caption('Spectrogram saved as PNG.');
    });
  };

  const legend = `linear-gradient(to right, ${[0, 0.25, 0.5, 0.75, 1].map((t) => colormapCss(t)).join(', ')})`;

  return (
    <div class="gw-root" ref={root} data-idle={text.idle ? 'true' : 'false'}>
      <div class="gw-plots">
        <p class="gw-status" role="status">{text.status}</p>
        <figure class="gw-fig">
          <figcaption class="gw-cap">
            <span class="gw-cap__title">Strain</span>
            <span class="gw-key gw-key--plus" aria-hidden="true" />
            <span>h+</span>
            <span class="gw-key gw-key--cross" aria-hidden="true" />
            <span>h×</span>
          </figcaption>
          <canvas ref={traceCanvas} class="gw-canvas gw-canvas--trace" role="img" aria-label={`Strain trace of h plus and h cross against time. ${text.summary}`} />
        </figure>
        <figure class="gw-fig">
          <figcaption class="gw-cap">
            <span class="gw-cap__title">Spectrogram of h+</span>
            <span class="gw-ramp" style={{ background: legend }} aria-hidden="true" />
            <span class="gw-cap__dim">{`quiet to loud, ${SPECTRO_RANGE_DB} dB`}</span>
          </figcaption>
          <canvas ref={spectroCanvas} class="gw-canvas gw-canvas--spectro" role="img" aria-label={`Spectrogram: frequency in hertz against time, with the bands of ground-based detectors, a space detector and pulsar timing arrays marked. ${text.summary}`} />
        </figure>
        <p class="gw-summary ek-num">{text.summary}</p>
      </div>

      <div class="gw-side">
        <PanelSection title="Now">
          <DataList label="Wave read-out">
            {text.rows.map((r) => <DataRow key={r.label} label={r.label} value={r.value} note={r.note} source={r.source} />)}
          </DataList>
        </PanelSection>

        {text.remnant && (
          <Disclosure title="Remnant" open={remnantOpen} onToggle={setRemnantOpen} class="gw-remnant">
            {text.remnant.published && <p class="gw-hint">{text.remnant.published}</p>}
            <DataList label="The hole left by the merger">
              {text.remnant.rows.map((r) => <DataRow key={r.label} label={r.label} value={r.value} note={r.note} source={r.source} />)}
            </DataList>
            {text.remnant.flags.map((f) => <p key={f} class="gw-flag" role="note">{f}</p>)}
            <div class="gw-row">
              <Button variant="quiet" icon="notes" onClick={() => app.openNote('merger-remnant')}>About the remnant</Button>
            </div>
          </Disclosure>
        )}

        <Disclosure title="Detector" defaultOpen>
          <Quantity
            label="Distance"
            value={observer.distance}
            onChange={(d) => app.setObserver({ distance: d })}
            units={DISTANCE_UNITS}
            unit={distUnit}
            onUnit={setDistUnit}
            min={DIST_MIN}
            max={DIST_MAX}
            digits={3}
            slider={{ min: DIST_MIN, max: DIST_MAX, scale: 'log' }}
            hint={known ? `${known.name} was about ${formatNumber(known.distance.value, 3)} ${known.distance.unit} away.` : 'Strain falls as one over the distance.'}
          />
          <Slider label="Inclination" value={Math.round(observer.inclination / DEG * 10) / 10} min={0} max={180} digits={4} valueText={(v) => `${formatNumber(v, 3)}°`} onChange={(v) => app.setObserver({ inclination: v * DEG })} />
          <Slider label="Azimuth" value={Math.round(observer.azimuth / DEG * 10) / 10} min={0} max={360} digits={4} valueText={(v) => `${formatNumber(v, 3)}°`} onChange={(v) => app.setObserver({ azimuth: v * DEG })} />
          <div class="gw-row">
            <Button icon="target" onClick={fromCamera}>From the camera</Button>
            {axisAngle !== null && <span class="gw-hint ek-num">{`${formatNumber(axisAngle, 3)}° from the orbit's axis`}</span>}
          </div>
        </Disclosure>

        <Disclosure title="Wave displays" defaultOpen>
          <Toggle label="Rippling grid" hint="Space stretched and squeezed around the source." checked={waves.grid} onChange={(v) => setWaves({ grid: v })} />
          <Segmented label="Grid style" value={waves.gridStyle} onChange={(v) => setWaves({ gridStyle: v })} options={[{ value: 'planes', label: 'Planes' }, { value: 'lattice', label: 'Lattice' }]} disabled={!waves.grid} />
          <Toggle label="Wave slice" hint="A plane through the orbit, coloured by the wave." checked={waves.slice} onChange={(v) => setWaves({ slice: v })} />
          <Segmented label="Slice shows" value={waves.sliceScalar} onChange={(v) => setWaves({ sliceScalar: v })} options={[{ value: 'plus', label: 'Strain h+' }, { value: 'power', label: 'Power' }]} disabled={!waves.slice} />
          <Toggle label="Automatic exaggeration" hint="Real strain is far too small to see; the displays enlarge it and print by how much." checked={waves.exaggeration === null} onChange={(v) => setWaves({ exaggeration: v ? null : manualStart() })} />
          {/* Rev 5: not a live region. It changed about twice a second through a merger (54 times
              in 27 s, accessibility audit); what is worth hearing is said by the line below. */}
          {display && <p class="gw-hint ek-num">{display}</p>}
          <p class="ek-sr" role="status">{decadeLine}</p>
          {waves.exaggeration !== null && (
            <Slider label="Exaggeration" value={waves.exaggeration} min={1} max={1e24} scale="log" digits={2} valueText={(v) => `${formatNumber(v, 2, { notation: 'times' })} times`} onChange={(v) => setWaves({ exaggeration: v })} />
          )}
        </Disclosure>

        <Disclosure title="Skip, sound and export">
          <div class="gw-row">
            <Select label="Skip to the last" value={skip} options={SKIP_CHOICES} onChange={setSkip} disabled={!canSkip} />
            <Button onClick={doSkip} disabled={!canSkip}>Skip ahead</Button>
          </div>
          <p class="gw-hint">{canSkip ? 'Moves the pair of holes to that many orbits before the merger model takes over.' : 'Works on two holes in orbit, before their merger starts.'}</p>
          {/* Rev 2: the switch is the sound's own (plan T28), turned on inside the press so the browser lets it play. */}
          <Toggle
            label="Sound of the chirp"
            hint={soundHint(soundView, shift)}
            checked={soundOn}
            disabled={soundView.state === 'unavailable'}
            onChange={(on) => soundCtl.setOn(on)}
          />
          <div class="gw-row">
            <Button icon="copy" onClick={exportCsv}>Trace as CSV</Button>
            <Button icon="copy" onClick={exportPng}>Spectrogram as PNG</Button>
          </div>
          <div class="gw-row">
            <Button variant="quiet" icon="notes" onClick={() => app.openNote('waves-panel')}>About this panel</Button>
            <Button variant="quiet" icon="notes" onClick={() => app.openNote('waves-history')}>The wave history</Button>
          </div>
        </Disclosure>
      </div>
    </div>
  );
}
