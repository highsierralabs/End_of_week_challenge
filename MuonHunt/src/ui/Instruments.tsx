// The instruments: one radiograph per telescope, its modes and readout, the 3D picture controls.
import type { JSX } from 'preact';
import { useRef, useState } from 'preact/hooks';
import type { DetectorImage, GameStore, ImageMode, Peak, Placement, SiteDef } from '../contracts';
import { detectorFrame } from '../geometry';
import { count, directionWords, edgeWords, int, plural } from './format';
import { useFocusTrap } from './focus';
import { padLabel } from './names';
import { Legend, Overall, PixelCanvas, Radiograph, Readout } from './Radiograph';
import { hostRock, type Cell } from './pixels';
import { Icon, IconButton, Segmented, Slider, Switch, type Option } from './widgets';

const MODES: Option<ImageMode>[] = [
  { value: 'sigma', label: 'Excess' },
  { value: 'counts', label: 'Counted' },
  { value: 'expected', label: 'Expected' },
  { value: 'thickness', label: 'Rock depth' },
];

function modeNote(mode: ImageMode, rock: string): string {
  if (mode === 'sigma') return 'Excess: counted minus expected, in σ (the size of ordinary chance). Past 4σ is a real signal.';
  if (mode === 'counts') return 'Muons counted in each direction. Brighter: more got through.';
  if (mode === 'expected') return 'What the known structure alone would give in the same time.';
  return `How much rock the counts suggest in each direction, as if all ${rock}.`;
}

interface Shared {
  store: GameStore;
  site: SiteDef;
  placements: Placement[];
  current: Placement | undefined;
}

function useShared(store: GameStore): Shared | null {
  const site = store.site.value;
  if (!site) return null;
  const placements = store.placements.value;
  const wanted = store.view.value.imageDetector ?? store.selected.value;
  const current = placements.find((p) => p.id === wanted) ?? placements[0];
  return { store, site, placements, current };
}

const imageOf = (store: GameStore, id: string): DetectorImage | null =>
  store.exposure.value?.images.find((i) => i.detectorId === id) ?? null;
const peaksOf = (store: GameStore, id: string): Peak[] =>
  (store.exposure.value?.peaks ?? []).filter((p) => p.detectorId === id).sort((a, b) => b.sigma - a.sigma);

function ModeTabs({ store }: { store: GameStore }): JSX.Element {
  return (
    <Segmented label="What the picture shows" class="mode-tabs" value={store.view.value.imageMode} options={MODES}
      onChange={(imageMode) => store.actions.setView({ imageMode })} />
  );
}

function DetectorTabs({ store, site, placements, current }: Shared): JSX.Element | null {
  if (placements.length < 2) return null;
  const rock = hostRock(site);
  const mode = store.view.value.imageMode;
  return (
    <div class="scope-tabs" role="group" aria-label="Which telescope's picture">
      {placements.map((p) => (
        <button key={p.id} type="button" aria-pressed={p.id === current?.id} onClick={() => store.actions.select(p.id)}>
          <span class="scope-thumb">
            <PixelCanvas image={imageOf(store, p.id)} mode={mode} density={rock.density} version={store.exposure.value} detail={false} />
          </span>
          <span class="scope-tab-text">
            <b>{p.id}</b>
            <small>{padLabel(site, p)}</small>
          </span>
        </button>
      ))}
    </div>
  );
}

/** Radiograph, legend and readout of one telescope. */
function Picture({ store, site, placement }: { store: GameStore; site: SiteDef; placement: Placement }): JSX.Element {
  const [cursor, setCursor] = useState<Cell | null>(null);
  // the readout speaks only when the arrow keys move the cursor: a mouse sweeping over the picture
  // would otherwise talk over everything
  const [byKey, setByKey] = useState(false);
  const rock = hostRock(site);
  const mode = store.view.value.imageMode;
  const image = imageOf(store, placement.id);
  const peaks = peaksOf(store, placement.id);
  const waiting = store.running.value ? 'Counting…' : 'No muons counted yet. Press “1 day” to start.';
  return (
    <>
      <Radiograph image={image} placement={placement} mode={mode} density={rock.density} version={store.exposure.value}
        peaks={peaks} cursor={cursor} onCursor={setCursor} onKeyboard={setByKey} waiting={waiting} />
      <Legend image={image} mode={mode} density={rock.density} rock={rock.name} />
      <Overall key={`${placement.id}-${mode}`} image={image} barometer={store.level.value?.barometer.toggle ?? false} />
      <Readout image={image} placement={placement} cursor={cursor} peaks={peaks} density={rock.density} rock={rock.name}
        live={byKey} />
    </>
  );
}

/** A telescope that leans looks along its axis, so north is no longer at the top: say what is. */
function Orientation({ placement }: { placement: Placement }): JSX.Element | null {
  if (placement.tiltDeg < 8) return null;
  const f = detectorFrame(placement);
  return (
    <p class="orient-note">
      Leans {Math.round(placement.tiltDeg)}° from straight up, so the middle of the picture looks {directionWords(f.n)}.
      The top of the picture is {edgeWords(f.w)}; its right side is {edgeWords(f.r)}.
    </p>
  );
}

export function RadiographPanel({ store, onExpand }: { store: GameStore; onExpand?: () => void }): JSX.Element | null {
  const shared = useShared(store);
  if (!shared) return null;
  const { site, current } = shared;
  const rock = hostRock(site);
  const image = current ? imageOf(store, current.id) : null;
  const counted = image !== null && image.days > 0;

  return (
    <>
      <header class="radio-title">
        {current ? <b class="badge">{current.id}</b> : null}
        <div class="radio-heading">
          <h2>{current ? padLabel(site, current) : 'Radiograph'}</h2>
          <p class="radio-meta" title={counted ? `${int(image.total)} muons counted` : undefined}>
            {!current ? 'what a telescope sees' : counted
              ? `Radiograph · ${plural(image.days, 'day')} · ${count(image.total)} muons`
              : 'Radiograph · not counted yet'}
          </p>
        </div>
        {current && onExpand ? <IconButton icon="expand" label="Show the pictures large" onClick={onExpand} /> : null}
      </header>
      {current ? (
        <div class="radio-panel">
          <DetectorTabs {...shared} />
          <ModeTabs store={store} />
          <p class="mode-note">{modeNote(store.view.value.imageMode, rock.name)}</p>
          <Orientation placement={current} />
          <Picture store={store} site={site} placement={current} />
        </div>
      ) : (
        <div class="instrument-empty">
          <div class="empty-art" aria-hidden="true"><Icon name="scope" size={56} /></div>
          <p><b>No telescope yet.</b></p>
          <p>Pick a spot on the left, or a glowing ring in the 3D view. Its picture of the sky through the {rock.name} appears here.</p>
        </div>
      )}
    </>
  );
}

export function Picture3D({ store }: { store: GameStore }): JSX.Element {
  const [adjust, setAdjust] = useState(false);
  const view = store.view.value;
  const recon = store.recon.value;
  const data = (store.exposure.value?.muons ?? 0) > 0;
  const working = store.busy.value;
  const set = store.actions.setView;
  return (
    <div class="picture3d">
      {recon ? null : (
        <p class="note">
          Turns the counts into a glowing cloud in the scene: cyan emptier, magenta denser. One viewpoint cannot
          judge distance, so the cloud smears along the line of sight.
        </p>
      )}
      <div class="row">
        <button type="button" class="btn" disabled={!data || working || store.running.value}
          title="Cyan emptier, magenta denser, shown in the 3D view"
          onClick={() => store.actions.reconstruct()}>
          {working && view.showRecon && !recon ? 'Building…' : recon ? 'Rebuild' : 'Build 3D picture'}
        </button>
        {recon ? <Switch label="Show it" checked={view.showRecon} onChange={(showRecon) => set({ showRecon })} /> : null}
        <Switch label="Sight lines" checked={view.showBeams} onChange={(showBeams) => set({ showBeams })} />
      </div>
      {recon && view.showRecon ? (
        <button type="button" class="link adjust-toggle" aria-expanded={adjust} onClick={() => setAdjust(!adjust)}>
          {adjust ? 'Hide the 3D controls' : 'Adjust the 3D picture'}
        </button>
      ) : null}
      {recon && view.showRecon ? (
        <div class={`picture3d-controls${adjust ? ' is-open' : ''}`}>
          <Slider label="Hide faint parts" min={0} max={0.9} step={0.05} value={view.reconThreshold} live
            format={(v) => `below ${Math.round(v * 100)}%`} onValue={(reconThreshold) => set({ reconThreshold })} />
          <Switch label="Cut it open" checked={view.reconSlice !== null}
            onChange={(on) => set({ reconSlice: on ? 0.5 : null })} />
          {view.reconSlice !== null ? (
            <Slider label="Cut height" min={0} max={1} step={0.02} value={view.reconSlice} live
              format={(v) => `${int(recon.min[1] + v * recon.dims[1] * recon.voxelM)} m up`}
              onValue={(reconSlice) => set({ reconSlice })} />
          ) : null}
        </div>
      ) : null}
      {view.showBeams && !recon && store.placements.value.length > 1 ? (
        <p class="note">Sight lines run from each telescope to its strong patches. Where two cross, look there.</p>
      ) : null}
    </div>
  );
}

/** Every telescope's picture side by side, large. */
export function ExpandedPictures({ store, onClose }: { store: GameStore; onClose: () => void }): JSX.Element | null {
  const shared = useShared(store);
  const close = useRef<HTMLDivElement>(null);
  useFocusTrap(close);
  if (!shared) return null;
  const { site, placements } = shared;
  const rock = hostRock(site);
  return (
    <div class="modal-wrap" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="modal panel expanded" role="dialog" aria-modal="true" aria-label="Radiographs, large" ref={close}
        tabIndex={-1}>
        <header class="modal-head">
          <h2>Radiographs</h2>
          <ModeTabs store={store} />
          <IconButton icon="close" label="Close" onClick={onClose} />
        </header>
        <p class="mode-note">{modeNote(store.view.value.imageMode, rock.name)}</p>
        <div class={`expanded-grid count-${Math.max(1, placements.length)}`}>
          {placements.map((p) => (
            <figure key={p.id}>
              <figcaption><b class="badge">{p.id}</b> {padLabel(site, p)}</figcaption>
              <Picture store={store} site={site} placement={p} />
            </figure>
          ))}
        </div>
      </div>
    </div>
  );
}
