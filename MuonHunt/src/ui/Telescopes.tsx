// The telescope tray: place, select, move, aim, remove.
import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { DETECTORS, type DetectorSize, type GameStore, type LevelDef, type Placement, type SiteDef } from '../contracts';
import { positionBounds, SIZE_ORDER, viewHalfAngleDeg } from '../game/limits';
import type { MuonStore } from '../game/store';
import { azimuthWords, eastOf, height, northOf, plural } from './format';
import { padLabel, sizeShort } from './names';
import { Icon, Section, Segmented, Slider } from './widgets';

const sizeOptions = (level: LevelDef) =>
  SIZE_ORDER.filter((s) => level.sizes.includes(s)).map((s) => ({
    value: s,
    label: sizeShort[s],
    title: `${DETECTORS[s].label}: bigger counts muons faster`,
  }));

const largest = (level: LevelDef): DetectorSize =>
  [...SIZE_ORDER].reverse().find((s) => level.sizes.includes(s)) ?? 'standard';

function Aim({ store, site, level, placement, free }: {
  store: GameStore; site: SiteDef; level: LevelDef; placement: Placement; free: boolean;
}): JSX.Element {
  const set = (patch: Parameters<GameStore['actions']['updateDetector']>[1]): void =>
    store.actions.updateDetector(placement.id, patch);
  const bounds = positionBounds(site);
  const step = Math.max(0.1, Math.round(site.analysis.voxelM * 2.5) / 10);
  const move = (axis: 0 | 1 | 2, value: number): void => {
    const position: [number, number, number] = [...placement.position];
    position[axis] = value;
    set({ position });
  };
  return (
    <div class="aim">
      {level.sizes.length > 1 ? (
        <div class="field">
          <span class="field-name">Size</span>
          <Segmented label="Telescope size" value={placement.size} options={sizeOptions(level)}
            onChange={(size) => set({ size })} />
        </div>
      ) : null}
      <Slider label="Lean from straight up" min={0} max={90} step={1} value={placement.tiltDeg}
        format={(v) => (v === 0 ? 'looks straight up' : v === 90 ? 'looks level' : `${v}°`)}
        onValue={(tiltDeg) => set({ tiltDeg })} />
      <Slider label={placement.tiltDeg === 0 ? 'Turn the picture' : 'Lean toward'} min={0} max={355} step={5}
        value={placement.azimuthDeg}
        format={(v) => (placement.tiltDeg === 0 ? `${v}°` : azimuthWords(v))}
        onValue={(azimuthDeg) => set({ azimuthDeg })} />
      <p class="note">
        Sees {Math.round(viewHalfAngleDeg(placement.size))}{'°'} to each side of its axis. Moving or aiming
        it starts its count again.
      </p>
      {free ? (
        <>
          <Slider label="East" min={bounds.min[0]} max={bounds.max[0]} step={step} value={placement.position[0]}
            format={eastOf} onValue={(v) => move(0, v)} />
          <Slider label="North" min={-bounds.max[2]} max={-bounds.min[2]} step={step} value={-placement.position[2]}
            format={northOf} onValue={(v) => move(2, -v)} />
          <Slider label="Height" min={bounds.min[1]} max={bounds.max[1]} step={step} value={placement.position[1]}
            format={height} onValue={(v) => move(1, v)} />
        </>
      ) : null}
    </div>
  );
}

export function Telescopes({ store, free = false }: { store: GameStore; free?: boolean }): JSX.Element | null {
  const level = store.level.value;
  const site = store.site.value;
  // the plate width chosen for the next telescope lives in the store (it outlasts this tray being closed, and
  // a reload brings it back); a store without it keeps it here
  const [local, setLocal] = useState<DetectorSize | null>(null);
  const kept = (store as Partial<MuonStore>).newSize;
  const wanted = kept ? kept.value : local;
  const setWanted = (size: DetectorSize): void => {
    if (kept) kept.value = size;
    else setLocal(size);
  };
  const [aiming, setAiming] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  // a chip that places a telescope disappears with the click: focus goes to the new telescope's card
  // (and, after removing one, to the first chip) instead of dropping to the page
  const wantFocus = useRef(false);
  const placedCount = store.placements.value.length;
  useEffect(() => {
    if (!wantFocus.current) return;
    wantFocus.current = false;
    const box = root.current;
    (box?.querySelector<HTMLElement>('.scope-card.is-selected .scope-head') ?? box?.querySelector<HTMLElement>('.chip') ?? box)
      ?.focus?.({ preventScroll: true });
  }, [placedCount]);
  if (!level || !site) return null;
  const placements = store.placements.value;
  const selected = store.selected.value;
  const locked = store.screen.value === 'level' && store.revealed.value !== null;
  const pads = site.pads.filter((p) => level.pads.length === 0 || level.pads.includes(p.id));
  const openPads = pads.filter((p) => !placements.some((d) => d.padId === p.id));
  const full = placements.length >= level.maxDetectors;
  const size = wanted && level.sizes.includes(wanted) ? wanted : largest(level);

  return (
    <div ref={root} tabIndex={-1} class="telescopes-wrap">
    <Section title={level.maxDetectors === 1 ? 'Telescope' : 'Telescopes'} class="telescopes"
      aside={<span class="count">{placements.length} of {level.maxDetectors} placed</span>}>
      {placements.length ? (
        <ul class="scope-list">
          {placements.map((p) => {
            const isSelected = p.id === selected;
            const movable = pads.filter((q) => q.id === p.padId || !placements.some((d) => d.padId === q.id));
            return (
              <li key={p.id} class={`scope-card${isSelected ? ' is-selected' : ''}`}>
                <button type="button" class="scope-head" aria-expanded={isSelected}
                  onClick={() => store.actions.select(p.id)}>
                  <b class="badge">{p.id}</b>
                  <span class="scope-where">{padLabel(site, p)}</span>
                  <span class="scope-size" title="Width of the telescope's plates">{sizeShort[p.size]} wide</span>
                </button>
                {isSelected && !locked ? (
                  <div class="scope-body">
                    <div class="scope-tools">
                      {movable.some((q) => q.id !== p.padId) ? (
                        <span class="select">
                          <select value="" aria-label={`Move telescope ${p.id} to another spot`}
                            onChange={(e) => {
                              store.actions.moveDetector(p.id, e.currentTarget.value);
                              e.currentTarget.value = '';
                            }}>
                            <option value="" disabled>Move to…</option>
                            {movable.filter((q) => q.id !== p.padId).map((q) => (
                              <option key={q.id} value={q.id}>{q.label}</option>
                            ))}
                          </select>
                        </span>
                      ) : <span class="select" />}
                      <button type="button" class="btn small" aria-expanded={aiming} onClick={() => setAiming(!aiming)}>
                        Aim <Icon name={aiming ? 'up' : 'down'} size={14} />
                      </button>
                      <button type="button" class="icon-btn" aria-label={`Remove telescope ${p.id}`} title="Remove"
                        onClick={() => {
                          wantFocus.current = true;
                          store.actions.removeDetector(p.id);
                        }}>
                        <Icon name="trash" size={16} />
                      </button>
                    </div>
                    {aiming ? <Aim store={store} site={site} level={level} placement={p} free={free} /> : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {!full && !locked && openPads.length ? (
        <div class="add-scope">
          {level.sizes.length > 1 ? (
            <div class="add-head">
              <span class="field-name">New telescope, plate width</span>
              <Segmented label="Plate width of the new telescope" class="mini" value={size} options={sizeOptions(level)}
                onChange={setWanted} />
            </div>
          ) : null}
          <p class="field-name add-label">{placements.length ? 'Add another on' : 'Put a telescope on'}</p>
          <div class="chips">
            {openPads.map((p) => (
              <button key={p.id} type="button" class="chip" onClick={() => {
                wantFocus.current = true;
                store.actions.addDetector(p.id, size);
              }}>
                <Icon name="plus" size={14} /> {p.label}
              </button>
            ))}
          </div>
          {!placements.length ? <p class="note">Or pick a glowing ring in the 3D view.</p> : null}
        </div>
      ) : null}
      {full && !locked && level.maxDetectors > 1 ? (
        <p class="note">All {plural(level.maxDetectors, 'telescope')} placed. Select one to move or aim it.</p>
      ) : null}
    </Section>
    </div>
  );
}
