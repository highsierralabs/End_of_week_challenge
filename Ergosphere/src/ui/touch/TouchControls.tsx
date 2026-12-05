// The on-screen controls of a phone or tablet (plan T31, architecture.md section 8): a stick to
// move with and an up and down rocker while flying or aboard the ship, the ship's engine pads
// and throttle, a help card the first time each control set appears, and a short buzz at a
// capture or a merger's peak. Shown on a coarse pointer only.
//
// The one thing to know before changing anything: nothing here listens to the canvas. The
// camera's input layer (T11) is the only reader of pointer events on the picture; these controls
// are elements of their own over it, and what they ask of the camera goes through its
// `setStick`, the path the contract keeps for exactly this. A drag on the picture keeps turning
// the view while a thumb holds the stick. The ship's pads change the shared pilot store
// (src/ship/pilot.ts), which T19's link turns into commands.
import { useEffect, useMemo, useReducer, useRef, useState } from 'preact/hooks';
import { type Vec3, ZERO3 } from '../../contracts/math';
import { type AppServices, type Readable } from '../../contracts/ui';
import { attachPilot, enginesOff, shipReadout, throttleAccel } from '../../ship/link';
import { THROTTLE_MAX, THROTTLE_MIN, pilot as sharedPilot, type Pilot, type ThrustLock } from '../../ship/pilot';
import { Button, IconButton } from '../kit/Button';
import { Icon } from '../kit/icons';
import { Slider } from '../kit/Slider';
import { cx, useReadable } from '../kit/util';
import { throttleText } from '../probe/model';
import { createBuzzer } from './haptics';
import { initTouch, prefsOf, readTouchPrefs, reduceTouch, writeTouchPrefs, type PrefStorage, type TouchMode } from './state';
import { STICK_REST, stickFromKeys, stickFromOffset, stickVector, type StickReading } from './stick';
import './touch.css';

/** The part of T11's camera controller these controls use. */
export interface TouchCamera {
  /** The id of the rig in use, as a signal. */
  readonly rig: Readable<string>;
  /** The virtual stick: right, up and forward, each -1 to 1. */
  setStick(stick: Vec3): void;
}

export interface TouchControlsProps {
  readonly app: AppServices;
  readonly camera: TouchCamera;
  /** True while a pointer tool is in hand: the tool takes the picture, so the stick steps aside. */
  readonly toolActive?: boolean;
  /** Show the controls on a fine pointer too (tests, a tablet with a mouse). */
  readonly force?: boolean;
  /** Where the help cards seen are remembered; the browser's local storage by default. */
  readonly storage?: PrefStorage | null;
  /** The ship's pilot store; the page's own unless a test passes another. */
  readonly pilot?: Pilot;
}

const COARSE = '(pointer: coarse)';

/** True while the main pointer is a finger. Follows a tablet that gains or loses a mouse. */
function useCoarse(): boolean {
  const query = useMemo(() => (typeof matchMedia === 'function' ? matchMedia(COARSE) : null), []);
  const [coarse, setCoarse] = useState(query?.matches ?? false);
  useEffect(() => {
    if (!query) return undefined;
    const on = (): void => setCoarse(query.matches);
    query.addEventListener('change', on);
    return () => query.removeEventListener('change', on);
  }, [query]);
  return coarse;
}

function browserStorage(): PrefStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The apps whose pilot link these controls attached, once per app. */
const linked = new WeakSet<object>();

export function TouchControls(props: TouchControlsProps) {
  const coarse = useCoarse();
  if (!coarse && !props.force) return null;
  return <TouchLayer {...props} />;
}

function TouchLayer({ app, camera, toolActive = false, storage, pilot = sharedPilot }: TouchControlsProps) {
  const store = useMemo(() => (storage === undefined ? browserStorage() : storage), [storage]);
  const rig = useReadable(camera.rig);
  const [state, dispatch] = useReducer(reduceTouch, rig, (r) => initTouch(r, readTouchPrefs(store)));
  useEffect(() => dispatch({ type: 'rig', rig }), [rig]);
  useEffect(() => writeTouchPrefs(store, prefsOf(state)), [store, state.helpSeen, state.padsFolded]);

  // What the stick and the rocker ask for, joined and handed to the camera.
  const plane = useRef<Pick<StickReading, 'right' | 'forward'>>(STICK_REST);
  const rise = useRef(0);
  const push = (): void => camera.setStick(stickVector(plane.current, rise.current));
  const moving = state.mode !== 'look' && !toolActive;
  useEffect(() => {
    if (moving) return undefined;
    plane.current = STICK_REST;
    rise.current = 0;
    camera.setStick(ZERO3);
    return undefined;
  }, [moving, camera]);
  // Never leave the camera drifting: on the way out, and when the page is hidden mid-push.
  useEffect(() => {
    const stop = (): void => {
      plane.current = STICK_REST;
      rise.current = 0;
      camera.setStick(ZERO3);
    };
    const onHide = (): void => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('blur', stop);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('blur', stop);
      stop();
    };
  }, [camera]);

  // A buzz at the moments worth feeling.
  useEffect(() => {
    const buzz = createBuzzer(typeof navigator === 'undefined' ? null : navigator, () => performance.now());
    return app.onEvent((event) => { buzz(event); });
  }, [app]);

  const hasShip = useShip(app);
  const ship = state.mode === 'ship' && hasShip;
  useEffect(() => {
    if (!ship || linked.has(app)) return;
    linked.add(app);
    attachPilot(app, pilot);
  }, [ship, app, pilot]);

  return (
    <div class={cx('tc', `tc--${state.mode}`)} data-touch-mode={state.mode}>
      {state.help !== null && <HelpCard mode={state.help} onClose={() => dispatch({ type: 'dismiss-help' })} />}
      {moving && (
        <div class="tc-row">
          <Stick
            mode={state.mode}
            onChange={(r) => { plane.current = r; push(); }}
          />
          <div class="tc-side">
            {ship && <ShipPads app={app} pilot={pilot} folded={state.padsFolded} onFold={(folded) => dispatch({ type: 'fold', folded })} />}
            <div class="tc-box tc-rise" role="group" aria-label={state.mode === 'ship' ? 'Push up and down' : 'Move up and down'}>
              <IconButton icon="help" label={state.mode === 'ship' ? 'How the ship\'s controls work' : 'How flying works'} onClick={() => dispatch({ type: 'show-help' })} />
              <HoldButton label={state.mode === 'ship' ? 'Push up' : 'Move up'} dir={1} onHold={(d) => { rise.current = d; push(); }} />
              <HoldButton label={state.mode === 'ship' ? 'Push down' : 'Move down'} dir={-1} onHold={(d) => { rise.current = d; push(); }} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** True while the newest snapshot has a piloted ship; re-renders only when that changes. */
function useShip(app: AppServices): boolean {
  const [has, setHas] = useState(() => shipReadout(app) !== null);
  useEffect(() => app.snapshot.subscribe(() => setHas(shipReadout(app) !== null)), [app]);
  return has;
}

// ---------------------------------------------------------------------------------------------
// The stick.

function Stick({ mode, onChange }: { readonly mode: TouchMode; readonly onChange: (r: StickReading) => void }) {
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const finger = useRef<number | null>(null);
  const keys = useRef(new Set<string>());

  // The knob is moved directly, not through a render: a thumb moves at the screen's rate.
  const show = (r: StickReading): void => {
    const k = knob.current;
    if (k) k.style.transform = `translate(${r.knobX.toFixed(1)}px, ${r.knobY.toFixed(1)}px)`;
    base.current?.toggleAttribute('data-active', r !== STICK_REST);
    onChange(r);
  };
  const read = (ev: PointerEvent): StickReading => {
    const el = base.current;
    if (!el) return STICK_REST;
    const box = el.getBoundingClientRect();
    return stickFromOffset(ev.clientX - (box.left + box.width / 2), ev.clientY - (box.top + box.height / 2), box.width / 2);
  };
  const release = (ev: PointerEvent): void => {
    if (ev.pointerId !== finger.current) return;
    finger.current = null;
    show(STICK_REST);
  };
  const fromKeys = (): void => {
    const r = stickFromKeys(keys.current);
    const el = base.current;
    const radius = el ? el.clientWidth / 2 : 0;
    show(r.right === 0 && r.forward === 0 ? STICK_REST : { ...r, knobX: r.right * radius, knobY: -r.forward * radius });
  };
  const KEY_CODES = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD'];

  return (
    <div
      ref={base}
      class="tc-stick"
      role="group"
      tabIndex={0}
      aria-label={mode === 'ship' ? 'Thrust stick: push to fire the engine that way, along the view. Arrow keys work when it has the focus.' : 'Move stick: push to fly that way. Arrow keys work when it has the focus.'}
      onPointerDown={(ev) => {
        if (finger.current !== null) return;
        finger.current = ev.pointerId;
        try {
          (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
        } catch {
          // A pointer already gone cannot be captured; the release below still comes.
        }
        ev.preventDefault();
        show(read(ev));
      }}
      onPointerMove={(ev) => { if (ev.pointerId === finger.current) show(read(ev)); }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onKeyDown={(ev) => {
        if (!KEY_CODES.includes(ev.code)) return;
        ev.preventDefault();
        keys.current.add(ev.code);
        fromKeys();
      }}
      onKeyUp={(ev) => {
        if (!keys.current.delete(ev.code)) return;
        fromKeys();
      }}
      onBlur={() => {
        if (keys.current.size === 0) return;
        keys.current.clear();
        fromKeys();
      }}
    >
      <div class="tc-stick__ring" aria-hidden="true" />
      <div ref={knob} class="tc-stick__knob" aria-hidden="true">
        <Icon name={mode === 'ship' ? 'ship' : 'fly'} />
      </div>
    </div>
  );
}

/** A button that asks for something while it is held, by finger or by Space and Enter. */
function HoldButton({ label, dir, onHold }: { readonly label: string; readonly dir: 1 | -1; readonly onHold: (d: number) => void }) {
  const [down, setDown] = useState(false);
  const set = (on: boolean): void => {
    setDown(on);
    onHold(on ? dir : 0);
  };
  return (
    <button
      type="button"
      class={cx('ek-btn', 'ek-btn--icon', 'ek-btn--default', 'tc-hold')}
      aria-label={label}
      aria-pressed={down}
      onPointerDown={(ev) => {
        try {
          (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
        } catch {
          // As for the stick.
        }
        ev.preventDefault();
        set(true);
      }}
      onPointerUp={() => set(false)}
      onPointerCancel={() => set(false)}
      onLostPointerCapture={() => { if (down) set(false); }}
      onKeyDown={(ev) => { if ((ev.key === ' ' || ev.key === 'Enter') && !ev.repeat) { ev.preventDefault(); set(true); } }}
      onKeyUp={(ev) => { if (ev.key === ' ' || ev.key === 'Enter') set(false); }}
      onBlur={() => { if (down) set(false); }}
      onContextMenu={(ev) => ev.preventDefault()}
    >
      <span class={cx('tc-hold__arrow', dir < 0 && 'tc-hold__arrow--down')} aria-hidden="true"><Icon name="chevron" /></span>
    </button>
  );
}

// ---------------------------------------------------------------------------------------------
// The ship's pads.

const PADS: readonly { readonly lock: ThrustLock; readonly text: string; readonly label: string }[] = [
  { lock: 'prograde', text: 'Prograde', label: 'Prograde: push along the motion' },
  { lock: 'retrograde', text: 'Retrograde', label: 'Retrograde: push against the motion' },
  { lock: 'inward', text: 'Inward', label: 'Inward: push towards the hole, across the motion' },
  { lock: 'outward', text: 'Outward', label: 'Outward: push away from the hole, across the motion' },
];

function ShipPads({ app, pilot, folded, onFold }: { readonly app: AppServices; readonly pilot: Pilot; readonly folded: boolean; readonly onFold: (folded: boolean) => void }) {
  const lock = useReadable(pilot.lock);
  const throttle = useReadable(pilot.throttle);
  if (folded) {
    return (
      <div class="tc-box tc-pads tc-pads--folded">
        <Button icon="ship" label="Show the engine pads" pressed={lock !== 'off' ? true : undefined} onClick={() => onFold(false)}>Engine</Button>
      </div>
    );
  }
  const ship = shipReadout(app);
  return (
    <div class="tc-box tc-pads" role="group" aria-label="Engine">
      <div class="tc-pads__grid">
        {PADS.map((p) => (
          <Button key={p.lock} class="tc-pad" pressed={lock === p.lock} label={p.label} onClick={() => { pilot.lock.value = lock === p.lock ? 'off' : p.lock; }}>{p.text}</Button>
        ))}
        <Button class="tc-pad tc-pad--off" variant="danger" icon="close" onClick={() => enginesOff(app, pilot)}>Engines off</Button>
        <IconButton icon="chevron" label="Fold the engine pads" onClick={() => onFold(true)} />
      </div>
      <Slider
        class="tc-throttle"
        label="Throttle"
        value={throttle}
        min={THROTTLE_MIN}
        max={THROTTLE_MAX}
        scale="log"
        digits={2}
        valueText={(v) => (ship ? throttleText(v, throttleAccel(v, ship)) : `${v} of local gravity`)}
        onChange={(v) => { pilot.throttle.value = v; }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Help.

const HELP: Readonly<Record<TouchMode, { readonly title: string; readonly lines: readonly string[] }>> = {
  look: {
    title: 'Looking round',
    lines: [
      'Drag with one finger to go round. Pinch to move in and out.',
      'Twist two fingers to roll, and slide two fingers to move the view sideways.',
      'Tap a body to choose it; tap it twice to go to it.',
    ],
  },
  fly: {
    title: 'Flying',
    lines: [
      'Push the stick to fly that way. The further you push, the faster you go.',
      'Drag anywhere on the picture to turn. Hold the arrows to rise and sink.',
      'Speed grows with distance, so the same push works near a planet and between stars.',
    ],
  },
  ship: {
    title: 'Flying the ship',
    lines: [
      'The stick fires the engine along the view while you hold it. Drag the picture to look round.',
      'A pad locks the engine to a direction of the orbit until you press it again or Engines off.',
      'The throttle sets how hard the engine pushes, compared with the hole\'s pull where you are.',
    ],
  },
};

function HelpCard({ mode, onClose }: { readonly mode: TouchMode; readonly onClose: () => void }) {
  const help = HELP[mode];
  return (
    <aside class="tc-box tc-help" aria-label={help.title}>
      <p class="tc-help__title">{help.title}</p>
      <ul class="tc-help__list">
        {help.lines.map((line) => <li key={line}>{line}</li>)}
      </ul>
      <Button variant="primary" class="tc-help__ok" onClick={onClose}>Got it</Button>
    </aside>
  );
}
