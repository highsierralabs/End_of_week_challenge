// The ship's panel (plan T19, architecture.md section 8): the read-outs of section 5.8 and the
// controls that fly the ship. Launch a ship where the camera is, lock the engine to a
// direction, set the throttle, let the autopilot circularize or hold, look around, fall in.
//
// The one thing to know before changing anything: this view keeps no copy of the ship. What it
// shows is the worker's read-out in the newest snapshot, and what it changes goes through the
// pilot store and the link (src/ship). The component itself re-renders only when the *shape* of
// what is shown changes (no ship, a ship, inside the horizon, a ride that ended, which engine
// mode); every number is a small live component of its own.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { type AppServices, type Readable } from '../../contracts/ui';
import { accelFromG } from '../../physics/probe/units';
import { boardShip, enginesOff, ensurePilotLink, holdShip, launchShip, leaveShip, pilotedId, tellProbe, throttleAccel } from '../../ship/link';
import { SHIP_RIG_ID, THROTTLE_MAX, THROTTLE_MIN, pilot as sharedPilot, type LookAt, type Pilot, type ThrustLock } from '../../ship/pilot';
import { probeExtraOf, type ProbeExtra, type ProbeReadout } from '../../sim/systems/probe/types';
import { derive } from '../editor/live';
import { Button, Toggle } from '../kit/Button';
import { Disclosure, Select, type ChoiceOption } from '../kit/Choice';
import { PanelSection } from '../kit/Panel';
import { DataList, DataRow } from '../kit/Readouts';
import { Slider } from '../kit/Slider';
import { useReadable } from '../kit/util';
import { Live, ShipHud } from './Hud';
import { lostLines, shipLines, throttleNow, throttleShort, type ShipLines } from './model';
import './probe.css';

const LOCKS: readonly { readonly lock: ThrustLock; readonly label: string; readonly hint: string }[] = [
  { lock: 'prograde', label: 'Prograde', hint: 'Push along the motion' },
  { lock: 'retrograde', label: 'Retrograde', hint: 'Push against the motion' },
  { lock: 'inward', label: 'Inward', hint: 'Push towards the hole, across the motion' },
  { lock: 'outward', label: 'Outward', hint: 'Push away from the hole, across the motion' },
  { lock: 'normal', label: 'Normal', hint: 'Push out of the orbit\'s plane' },
  { lock: 'antinormal', label: 'Antinormal', hint: 'Push out of the orbit\'s plane, the other way' },
];

type LimitChoice = 'none' | '1e6' | '1e3' | '10' | '1';
const LIMITS: readonly ChoiceOption<LimitChoice>[] = [
  { value: 'none', label: 'No limit' },
  { value: '1e6', label: '1 million g' },
  { value: '1e3', label: '1,000 g' },
  { value: '10', label: '10 g' },
  { value: '1', label: '1 g' },
];

const LOOKS: readonly { readonly at: LookAt; readonly label: string }[] = [
  { at: 'hole', label: 'At the hole' },
  { at: 'prograde', label: 'Ahead' },
  { at: 'retrograde', label: 'Behind' },
  { at: 'away', label: 'Away' },
];

const KEYS: readonly (readonly [string, string])[] = [
  ['W S', 'Push ahead and back, along the view'],
  ['A D', 'Push left and right'],
  ['E Q', 'Push up and down'],
  ['X', 'Engines off'],
  ['Drag, arrow keys', 'Look around'],
  ['Z C', 'Roll'],
  ['Wheel, [ ]', 'Narrow and widen the view'],
];

const extraOf = (app: AppServices): ProbeExtra | null => {
  const snap = app.snapshot.peek();
  return snap ? probeExtraOf(snap.extras) : null;
};

export interface ShipViewProps {
  readonly app: AppServices;
  /** The pilot store; the page's own unless a test or a gallery passes another. */
  readonly pilot?: Pilot;
}

export function ShipView({ app, pilot = sharedPilot }: ShipViewProps) {
  // The link from the pilot store to the worker, attached the first time the panel shows; once
  // per app and pilot store however many views ask (Rev 3: the touch controls ask too).
  useEffect(() => ensurePilotLink(app, pilot), [app, pilot]);

  const live = useMemo(() => {
    const extra = derive(app.snapshot, () => extraOf(app));
    const ship: Readable<ProbeReadout | null> = derive(extra, (e) => e?.ship ?? null);
    const lines: Readable<ShipLines | null> = derive(ship, (s) => (s ? shipLines(s, app.format) : null));
    const cache = new Map<keyof ShipLines, Readable<unknown>>();
    const blank = shipLines(BLANK, () => '');
    const line = <K extends keyof ShipLines>(key: K): Readable<ShipLines[K]> => {
      let r = cache.get(key);
      if (!r) {
        r = derive(lines, (l) => (l ?? blank)[key], (a, b) => JSON.stringify(a) === JSON.stringify(b));
        cache.set(key, r);
      }
      return r as Readable<ShipLines[K]>;
    };
    return {
      line,
      // What decides which parts are drawn at all, and (its last part) when the sliders' ranges are worth redoing: every five percent of radius.
      // Rev 3: the snapshot's own list of bodies counts too, so a scene's ship whose read-out has not come yet is not offered a second launch.
      shape: derive(app.snapshot, () => {
        const e = extraOf(app);
        const waiting = !e?.ship && pilotedId(app) !== null;
        return `${e === null ? 'none' : e.ship ? (e.ship.inside ? 'inside' : 'ship') : waiting ? 'waiting' : e.lost ? 'lost' : 'empty'}|${e?.ship?.engine ?? ''}|${e?.ship?.holeId ?? ''}|${e?.ship && e.ship.holeMass > 0 ? Math.round(20 * Math.log(e.ship.radius / e.ship.holeMass)) : ''}`;
      }),
      farClock: derive(lines, (l) => l?.farClock ?? ''),
      inside: derive(ship, (s) => s?.inside ?? false),
      rig: derive(app.snapshot, () => app.camera.pose().rig),
      remaining: derive(lines, (l) => l?.remaining ?? ''),
    };
  }, [app, pilot]);

  const shape = useReadable(live.shape);
  const rig = useReadable(live.rig);
  const lock = useReadable(pilot.lock);
  const throttle = useReadable(pilot.throttle);
  const limitG = useReadable(pilot.limitG);
  const chase = useReadable(pilot.chase);
  const [periapsisM, setPeriapsisM] = useState(6);

  const extra = extraOf(app);
  const ship = extra?.ship ?? null;
  const [kind] = shape.split('|');

  if (kind === 'none') {
    return (
      <PanelSection>
        <p class="tp-text">The ship needs the simulation's probe system, which is not running.</p>
      </PanelSection>
    );
  }

  if (!ship && kind === 'waiting') {
    return (
      <PanelSection>
        <p class="tp-text" role="status">The scene's ship is on its way in.</p>
      </PanelSection>
    );
  }

  if (!ship) {
    const lost = extra?.lost ? lostLines(extra.lost, app.format) : null;
    return (
      <div class="tp">
        {lost && (
          <PanelSection title={lost.title}>
            <p class="tp-text" role="status">{lost.text}</p>
            <div class="tp-row">
              <Button variant="primary" icon="reset" onClick={() => app.reset()}>Start the scene again</Button>
              <Button variant="quiet" icon="notes" onClick={() => app.openNote('ship-falling-in')}>What happened</Button>
            </div>
          </PanelSection>
        )}
        <PanelSection title={lost ? 'Another ship' : undefined}>
          <p class="tp-text">
            A ship is a probe you fly. It falls on a real path through the hole's gravity, carries its own clock, and feels the tides. Move the camera to where you want to start, then launch.
          </p>
          <div class="tp-row">
            <Button variant="primary" icon="ship" onClick={() => launchShip(app, pilot)}>Launch a ship here</Button>
            <Button variant="quiet" icon="notes" onClick={() => app.openNote('ship-path')}>About the ship</Button>
          </div>
        </PanelSection>
      </div>
    );
  }

  const inside = ship.inside;
  const aboard = rig === SHIP_RIG_ID;
  const limitChoice: LimitChoice = limitG === null ? 'none' : limitG >= 1e6 ? '1e6' : limitG >= 1e3 ? '1e3' : limitG >= 10 ? '10' : '1';
  const size = throttleAccel(throttle, ship);
  const capped = limitG !== null && accelFromG(limitG) < size;
  const horizonM = ship.holeMass > 0 ? ship.horizon / ship.holeMass : 2;
  const radiusM = ship.holeMass > 0 ? ship.radius / ship.holeMass : 0;
  const canAim = ship.holeMass > 0 && !inside && radiusM > horizonM * 1.1;
  const aim = Math.min(Math.max(periapsisM, horizonM * 1.01), Math.max(horizonM * 1.01, radiusM * 0.999));

  return (
    <div class="tp">
      <ShipHud line={live.line} farClock={live.farClock} inside={live.inside} />

      <PanelSection title="Where you are">
        <DataList label="The ship's position and motion">
          <DataRow label="Speed" value={live.line('speed')} note="against a local observer" />
          <DataRow label={inside ? 'Position' : 'Above the horizon'} value={live.line('distance')} />
          <DataRow label="Squeeze, side to side" value={live.line('squeeze')} />
          <DataRow label="To hover here" value={live.line('weight')} />
        </DataList>
        <p class="tp-note"><Live text={live.line('distanceNote')} /></p>
      </PanelSection>

      <PanelSection title="Your path, engines off">
        <p class="tp-path" role="status"><Live text={live.line('path')} /></p>
        <PathRows rows={live.line('pathRows')} />
        {inside && (
          <p class="tp-countdown">
            <span class="tp-countdown__label">Your own time left on this path</span>
            <Live class="tp-countdown__value" text={live.remaining} />
          </p>
        )}
      </PanelSection>

      <PanelSection title="Engine">
        <DataList label="The engine now">
          <DataRow label="State" value={live.line('engine')} />
          <DataRow label="Thrust" value={live.line('thrust')} />
          <DataRow label="Delta-v used" value={live.line('deltaV')} note="all burns, summed" />
        </DataList>
        <div class="tp-locks" role="group" aria-label="Lock the engine to a direction">
          {LOCKS.map((l) => (
            <Button key={l.lock} pressed={lock === l.lock} label={`${l.label}: ${l.hint}`} onClick={() => { pilot.lock.value = lock === l.lock ? 'off' : l.lock; }}>{l.label}</Button>
          ))}
        </div>
        <Slider
          label="Throttle"
          value={throttle}
          min={THROTTLE_MIN}
          max={THROTTLE_MAX}
          scale="log"
          digits={2}
          // The slider's read-out stays short (a long one ran past the panel's edge); the g figure goes below.
          valueText={throttleShort}
          onChange={(v) => { pilot.throttle.value = v; }}
        />
        <p class="tp-note">{throttleNow(throttleAccel(throttle, ship))}</p>
        {capped && <p class="tp-note">The engine's limit is below this throttle: it gives what the limit allows.</p>}
        <Select<LimitChoice>
          label="Engine limit"
          value={limitChoice}
          options={LIMITS}
          onChange={(v) => { pilot.limitG.value = v === 'none' ? null : Number(v); }}
        />
        <div class="tp-row">
          <Button variant="danger" icon="close" onClick={() => enginesOff(app, pilot)}>Engines off</Button>
        </div>
      </PanelSection>

      <PanelSection title="Autopilot">
        <div class="tp-row">
          <Button disabled={inside} onClick={() => { pilot.lock.value = 'off'; tellProbe(app, { type: 'burn', burn: 'circularize' }); }}>Circularize</Button>
          <Button disabled={inside} pressed={ship.engine === 'hold'} onClick={() => holdShip(app, ship.engine !== 'hold', pilot)}>Hold still</Button>
          <Button disabled={inside} onClick={() => { pilot.lock.value = 'off'; tellProbe(app, { type: 'burn', burn: 'stop' }); }}>Stop here</Button>
        </div>
        {canAim && (
          <>
            <Slider
              label="Closest approach"
              value={aim}
              min={horizonM * 1.01}
              max={Math.max(horizonM * 1.02, radiusM * 0.999)}
              scale="log"
              digits={3}
              valueText={(v) => `${v} M`}
              onChange={setPeriapsisM}
            />
            <div class="tp-row">
              <Button onClick={() => { pilot.lock.value = 'off'; tellProbe(app, { type: 'burn', burn: 'periapsis', periapsis: aim * ship.holeMass }); }}>Burn to that closest approach</Button>
            </div>
          </>
        )}
        <p class="tp-note">These burns happen at once, which no engine can do. Their cost is added to the delta-v used.</p>
      </PanelSection>

      <PanelSection title="View">
        <div class="tp-row">
          {aboard
            ? <Button icon="orbit" onClick={() => leaveShip(app)}>Watch from outside</Button>
            : <Button variant="primary" icon="ship" onClick={() => boardShip(app, pilot)}>Take the seat</Button>}
        </div>
        <div class="tp-locks" role="group" aria-label="Look">
          {LOOKS.map((l) => (
            <Button key={l.at} disabled={!aboard} label={`Look ${l.label.toLowerCase()}`} onClick={() => { pilot.look.value = l.at; }}>{l.label}</Button>
          ))}
        </div>
        <Toggle checked={chase} disabled={!aboard} label="Chase view" hint="From just behind the ship" onChange={(on) => { pilot.chase.value = on; }} />
        <Disclosure title="Keys in the ship's view">
          <dl class="tp-keys">
            {KEYS.map(([keys, what]) => (
              <div key={keys} class="tp-keys__row"><dt>{keys}</dt><dd>{what}</dd></div>
            ))}
          </dl>
        </Disclosure>
        <div class="tp-row">
          <Button variant="quiet" icon="notes" onClick={() => app.openNote(inside ? 'ship-falling-in' : 'ship-clocks')}>About what you see</Button>
        </div>
      </PanelSection>
    </div>
  );
}

/** The rows under the path sentence: closest, farthest, time to the horizon. */
function PathRows({ rows }: { rows: Readable<ShipLines['pathRows']> }) {
  const list = useReadable(rows);
  if (list.length === 0) return null;
  return (
    <DataList label="The present path">
      {list.map((r) => <DataRow key={r.label} label={r.label} value={r.value} />)}
    </DataList>
  );
}

/** A read-out of nothing, for the strings shown before a ship exists. */
const BLANK: ProbeReadout = {
  id: '', t: 0, far: 0, tau: 0, rate: 1, speed: 0, holeId: null, holeMass: 0, horizon: 0, radius: 0, inside: false, primaryId: null, localGravity: 0, distance: 0,
  hoverGravity: null, engine: 'off', thrust: 0, deltaV: 0, hold: false, limit: null, stretch: 0, squeeze: 0, orbit: null, toHorizon: null, remaining: null,
};
