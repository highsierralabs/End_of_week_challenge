// The instruments: one radiograph per telescope, its modes and readout, the 3D picture controls.
import type { JSX } from 'preact';
import { useEffect, useId, useMemo, useRef, useState } from 'preact/hooks';
import type { DetectorImage, GameStore, ImageMode, Peak, Placement, SiteDef } from '../contracts';
import { detectorFrame } from '../geometry';
import type { MuonStore } from '../game/store';
import type { Timeline } from '../game/timeline';
import { count, directionWords, edgeWords, int, plural } from './format';
import { useFocusTrap } from './focus';
import { padLabel } from './names';
import { Legend, Overall, PixelCanvas, Radiograph, Readout } from './Radiograph';
import { hostRock, type Cell } from './pixels';
import { pictureFileName, savePicture } from './savepic';
import { FOUR_SIGMA_LONG, FOUR_SIGMA_SHORT } from './words';
import { isChallengeLevel } from '../challenge';
import { truthFor, truthKeyItems, type Truth } from './truth';
import { Icon, IconButton, Segmented, Slider, Switch, type Option } from './widgets';

const MODES: Option<ImageMode>[] = [
  { value: 'sigma', label: 'Excess' },
  { value: 'counts', label: 'Counted' },
  { value: 'expected', label: 'Expected' },
  { value: 'thickness', label: 'Rock depth' },
];

function modeNote(mode: ImageMode, rock: string): string {
  if (mode === 'sigma') return `Excess: counted minus expected, in σ (the size of ordinary chance). ${FOUR_SIGMA_SHORT}`;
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

const timelineOf = (store: GameStore): Timeline | undefined => (store as Partial<MuonStore>).timeline;

interface Shown {
  image: DetectorImage | null;
  peaks: Peak[];
  /** the engine day being replayed, or null for the live picture */
  replay: number | null;
}

/** What a telescope's picture shows now: the live counts, or, while the time machine replays a
 *  day, the picture as it looked then (with that day's patches). */
function shownOf(store: GameStore, id: string): Shown {
  const timeline = timelineOf(store);
  const day = timeline?.replay.value ?? null;
  if (timeline && day !== null) {
    const record = timeline.at(day);
    const image = record?.images.find((i) => i.detectorId === id);
    if (record && image) {
      return { image, peaks: record.peaks.filter((p) => p.detectorId === id).sort((a, b) => b.sigma - a.sigma), replay: day };
    }
  }
  return { image: imageOf(store, id), peaks: peaksOf(store, id), replay: null };
}

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

interface Press { pointer: number; x: number; y: number; at: number; touch: boolean; drag: boolean }
/** a finger that moves less than this (px) and lifts within this long (ms) has tapped */
const TAP_MOVE = 10;
const TAP_MS = 450;

/** "Show day 3 of 7": a slider under the picture that replays the counting. The picture of every
 *  telescope is the one it had after that day; at the far end it is live again. It is shown for any
 *  telescope that has counted two days or more, and while counting it stays, asleep, so the page does
 *  not jump. A finger moves it only by a drag that starts on its thumb or by a clean tap: a swipe that
 *  starts on the track scrolls the sheet and leaves the slider alone. */
export function TimeMachine({ store, placement }: { store: GameStore; placement: Placement }): JSX.Element | null {
  const id = useId();
  const track = useRef<HTMLDivElement>(null);
  const press = useRef<Press | null>(null);
  const timeline = timelineOf(store);
  if (!timeline) return null;
  const replay = timeline.replay.value;
  const live = store.exposure.value;
  const liveImage = imageOf(store, placement.id);
  const running = store.running.value;
  if (!live || !liveImage || liveImage.days < 2) return null;
  // the days of this telescope's own pictures before today, then today (which may not be one that is kept)
  const earlier = timeline.days.value.filter((d) => {
    const image = timeline.at(d)?.images.find((i) => i.detectorId === placement.id);
    return image !== undefined && image.days < liveImage.days;
  });
  if (earlier.length === 0) return null;
  const positions = [...earlier, live.day];
  const last = positions.length - 1;
  const at = replay === null ? -1 : positions.indexOf(replay);
  const index = at < 0 ? last : at;
  const daysOf = (position: number): number =>
    position === last ? liveImage.days : timeline.at(positions[position]!)?.images.find((i) => i.detectorId === placement.id)?.days ?? 0;
  const shown = daysOf(index);
  if (shown <= 0) return null;
  const replaying = replay !== null && at >= 0 && !running;
  const text = `day ${shown} of ${liveImage.days}`;
  const goTo = (position: number): void => {
    if (running) return;
    const next = Math.min(last, Math.max(0, position));
    timeline.show(next >= last ? null : positions[next]!);
  };
  const valueAt = (clientX: number): number => {
    const box = track.current?.getBoundingClientRect();
    if (!box || !(box.width > 0)) return index;
    return Math.round(clamp01((clientX - box.left) / box.width) * last);
  };
  const onThumb = (clientX: number): boolean => {
    const box = track.current?.getBoundingClientRect();
    if (!box) return false;
    return Math.abs(clientX - (box.left + (index / last) * box.width)) <= 22;
  };

  return (
    <div class={`timemachine${replaying ? ' is-replay' : ''}${running ? ' is-busy' : ''}`}>
      <div class="slider-top">
        <span class="slider-name" id={`${id}-name`}>Show day <b>{shown}</b> of {liveImage.days}</span>
        {replaying
          ? <button type="button" class="link" onClick={() => timeline.show(null)}>Back to live</button>
          : <span class="slider-value" aria-hidden="true">{running ? 'counting' : 'live'}</span>}
      </div>
      <div class="time-slider" ref={track} role="slider" tabIndex={running ? -1 : 0} aria-labelledby={`${id}-name`}
        aria-valuemin={0} aria-valuemax={last} aria-valuenow={index} aria-disabled={running ? 'true' : undefined}
        aria-valuetext={running ? `${text}, counting` : replay === null ? `${text}, live` : text}
        onPointerDown={(e) => {
          if (running) return;
          const touch = e.pointerType === 'touch';
          const grab = !touch || onThumb(e.clientX);
          press.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY, at: Date.now(), touch, drag: grab };
          // a mouse or a pen goes where it is pressed; a finger only if it holds the thumb
          if (grab) {
            e.currentTarget.setPointerCapture?.(e.pointerId);
            if (!touch) goTo(valueAt(e.clientX));
          }
        }}
        onPointerMove={(e) => {
          const p = press.current;
          if (p && p.drag && p.pointer === e.pointerId) goTo(valueAt(e.clientX));
        }}
        onPointerUp={(e) => {
          const p = press.current;
          press.current = null;
          if (!p || p.pointer !== e.pointerId || p.drag) return;
          // a clean tap on the track (a finger that did not swipe)
          if (Math.hypot(e.clientX - p.x, e.clientY - p.y) <= TAP_MOVE && Date.now() - p.at <= TAP_MS) goTo(valueAt(e.clientX));
        }}
        onPointerCancel={() => {
          press.current = null;
        }}
        onKeyDown={(e) => {
          if (running || e.ctrlKey || e.metaKey || e.altKey) return;
          const step = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1
            : e.key === 'PageDown' ? -3 : e.key === 'PageUp' ? 3 : 0;
          if (step) goTo(index + step);
          else if (e.key === 'Home') goTo(0);
          else if (e.key === 'End') goTo(last);
          else if (e.key === 'Escape' && replay !== null) timeline.show(null);
          else return;
          e.preventDefault();
          e.stopPropagation();
        }}>
        <i class="time-rail" aria-hidden="true" />
        <i class="time-thumb" aria-hidden="true" style={{ left: `${last > 0 ? (index / last) * 100 : 100}%` }} />
      </div>
      <p class="note" role="status">
        {running
          ? 'Replay is back when counting stops.'
          : replaying
            ? `This is how the picture looked after ${text}. Slide right to watch it sharpen.`
            : 'Slide left to see the picture as it looked on earlier days.'}
      </p>
    </div>
  );
}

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
            <PixelCanvas image={shownOf(store, p.id).image} mode={mode} density={rock.density} version={store.exposure.value} detail={false} />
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

/** After the dig: where the hidden things really were in this telescope's picture, and where the
 *  visitor's marker was. Nothing before the dig: the bodies are not even looked at. */
/** Has the dig happened? A level stays open on its answer after the card is put away (its hidden
 *  things are `revealed`); the lab, which shows its hidden things while it is edited, has a result. */
const dugOut = (store: GameStore): boolean =>
  store.screen.value === 'lab' ? store.result.value !== null : store.result.value !== null || store.revealed.value !== null;

function truthNow(store: GameStore, placement: Placement, image: DetectorImage | null): Truth | null {
  const revealed = store.revealed.value;
  const level = store.level.value;
  if (!dugOut(store) || !revealed || !image || !(image.uMax > 0)) return null;
  const targetId = level?.answer.kind === 'locate' ? level.answer.targetId : null;
  return truthFor(placement, image.uMax, revealed, targetId, store.screen.value === 'lab', store.claim.value?.center ?? null);
}

function useTruth(store: GameStore, placement: Placement, image: DetectorImage | null): Truth | null {
  const dug = dugOut(store);
  const revealed = store.revealed.value;
  const level = store.level.value;
  const claim = store.claim.value;
  const inLab = store.screen.value === 'lab';
  const targetId = level?.answer.kind === 'locate' ? level.answer.targetId : null;
  const marker = claim ? claim.center : null;
  const uMax = image?.uMax ?? 0;
  const where = `${placement.id}|${placement.size}|${placement.azimuthDeg}|${placement.tiltDeg}|${placement.position.join(',')}`;
  return useMemo(
    () => (dug && revealed && image && uMax > 0 ? truthFor(placement, uMax, revealed, targetId, inLab, marker) : null),
    [dug, revealed, where, uMax, targetId, inLab, marker?.join(',')],
  );
}

/** What the outlines on a picture are, in words (after the dig): only what is drawn on it. */
function TruthKey({ truth }: { truth: Truth }): JSX.Element {
  const items = truthKeyItems(truth);
  if (items.length === 0) return <p class="truth-key">What was hidden lies outside this telescope's view.</p>;
  return (
    <p class="truth-key">
      {items.map((item) => (
        <span key={item.kind}>
          {item.kind === 'cross' ? <i class="key-cross" aria-hidden="true" /> : item.kind === 'inside' ? null
            : <i class={`key-dash${item.kind === 'other' ? ' is-short' : ''}`} aria-hidden="true" />}
          {' '}{item.text}
        </span>
      ))}
    </p>
  );
}

/** Radiograph, legend and readout of one telescope. */
function Picture({ store, site, placement, replayControl = false }: {
  store: GameStore; site: SiteDef; placement: Placement; replayControl?: boolean;
}): JSX.Element {
  const [cursor, setCursor] = useState<Cell | null>(null);
  // the readout speaks only when the arrow keys move the cursor: a mouse sweeping over the picture
  // would otherwise talk over everything
  const [byKey, setByKey] = useState(false);
  const rock = hostRock(site);
  const mode = store.view.value.imageMode;
  const { image, peaks } = shownOf(store, placement.id);
  const truth = useTruth(store, placement, image);
  const waiting = store.running.value ? 'Counting…' : 'No muons counted yet. Press “1 day” to start.';
  return (
    <>
      <Radiograph image={image} placement={placement} mode={mode} density={rock.density} version={store.exposure.value}
        peaks={peaks} cursor={cursor} onCursor={setCursor} onKeyboard={setByKey} waiting={waiting} truth={truth} />
      {replayControl ? <TimeMachine store={store} placement={placement} /> : null}
      <Legend image={image} mode={mode} density={rock.density} rock={rock.name} />
      {truth && image ? <TruthKey truth={truth} /> : null}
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

/** The name a saved picture gives the level: a campaign level's own id, "lab-block", "daily-..." */
function levelSlug(store: GameStore): string {
  const level = store.level.value;
  return level?.id ?? 'picture';
}

export function RadiographPanel({ store, onExpand }: { store: GameStore; onExpand?: () => void }): JSX.Element | null {
  const shared = useShared(store);
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(null), 4000);
    return () => clearTimeout(timer);
  }, [saved]);
  if (!shared) return null;
  const { site, current } = shared;
  const rock = hostRock(site);
  const { image, replay } = current ? shownOf(store, current.id) : { image: null, replay: null };
  const liveDays = current ? imageOf(store, current.id)?.days ?? 0 : 0;
  const counted = image !== null && image.days > 0;

  const save = (): void => {
    if (!current || !image || !counted) return;
    const level = store.level.value;
    const lab = store.screen.value === 'lab';
    const name = pictureFileName(levelSlug(store), image.days, store.placements.value.length > 1 ? current.id : null);
    const title = !level ? 'Muon Hunt' : lab ? 'The lab' : isChallengeLevel(level) ? `Challenge: ${level.title}` : level.title;
    const place = lab || (level && level.title !== site.name) ? site.name : null;
    void savePicture({
      image, placement: current, mode: store.view.value.imageMode, density: rock.density, rock: rock.name,
      peaks: shownOf(store, current.id).peaks, truth: truthNow(store, current, image), title, place, spot: padLabel(site, current),
    }, name).then((ok) => setSaved(ok ? name : 'Could not save the picture'));
  };

  return (
    <>
      <header class="radio-title">
        {current ? <b class="badge">{current.id}</b> : null}
        <div class="radio-heading">
          {/* a heading the keyboard can be sent to ("Jump to the radiograph"): with no telescope yet the panel has
              nothing else to focus, and the first control below it is the 3D picture's switch */}
          <h2 id="radiograph-heading" tabIndex={-1}>{current ? padLabel(site, current) : 'Radiograph'}</h2>
          <p class="radio-meta" title={counted ? `${int(image.total)} muons counted` : undefined}>
            {!current ? 'what a telescope sees' : counted
              ? replay !== null
                ? `Replay · day ${image.days} of ${liveDays} · ${count(image.total)} muons`
                : `Radiograph · ${plural(image.days, 'day')} · ${count(image.total)} muons`
              : 'Radiograph · not counted yet'}
          </p>
        </div>
        {current ? (
          <IconButton icon="download" label="Save picture" disabled={!counted} onClick={save}
            title={counted ? 'Save this picture as a PNG' : 'Count some muons first'} />
        ) : null}
        {current && onExpand ? <IconButton icon="expand" label="Show the pictures large" onClick={onExpand} /> : null}
        <span class="save-status" role="status">{saved ?? ''}</span>
      </header>
      {current ? (
        <div class="radio-panel">
          <DetectorTabs {...shared} />
          <ModeTabs store={store} />
          <p class="mode-note" title={store.view.value.imageMode === 'sigma' ? FOUR_SIGMA_LONG : undefined}>{modeNote(store.view.value.imageMode, rock.name)}</p>
          <Orientation placement={current} />
          <Picture store={store} site={site} placement={current} replayControl />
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
        {placements[0] ? <TimeMachine store={store} placement={placements[0]} /> : null}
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
