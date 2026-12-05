// The ship's heads-up strip (plan T19): the two clocks side by side, their ratio, speed and the
// tide gauge with its two marks. The panel shows it at its top; the app shell may also lay it
// over the picture while the view is the ship's.
//
// The one thing to know before changing anything: each number is its own small component that
// subscribes to one string, so a snapshot sixty times a second re-renders the digits that
// changed and nothing else. The far clock is not hidden inside the horizon: it stays, greyed,
// with the sentence that says why it has stopped meaning anything.
import { type Readable } from '../../contracts/ui';
import { cx, useReadable } from '../kit/util';
import { type ShipLines } from './model';
import './probe.css';

/** One live string. */
export function Live({ text, class: cls }: { text: Readable<string>; class?: string }) {
  return <span class={cx('ek-num', cls)}>{useReadable(text)}</span>;
}

interface GaugeProps {
  fraction: Readable<number>;
  level: Readable<string>;
  person: number;
  steel: number;
  /** What a screen reader hears as the value. */
  text: Readable<string>;
}

/** The tide between head and feet on a logarithmic scale, with the person mark and the steel mark. */
export function TideGauge({ fraction, level, person, steel, text }: GaugeProps) {
  const f = useReadable(fraction);
  const now = useReadable(level);
  const said = useReadable(text);
  return (
    <div class="tp-gauge" data-level={now}>
      <div class="tp-gauge__track" role="meter" aria-label="Tidal stretch over 2 metres" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(f * 100)} aria-valuetext={said}>
        <div class="tp-gauge__fill" style={{ '--f': String(f) }} />
        <div class="tp-gauge__mark" style={{ '--f': String(person) }} />
        <div class="tp-gauge__mark tp-gauge__mark--steel" style={{ '--f': String(steel) }} />
      </div>
      <div class="tp-gauge__legend" aria-hidden="true">
        <span style={{ '--f': String(person) }}>person</span>
        <span style={{ '--f': String(steel) }}>steel</span>
      </div>
    </div>
  );
}

export interface HudProps {
  /** One field of the display's strings as a live value. */
  line: <K extends keyof ShipLines>(key: K) => Readable<ShipLines[K]>;
  /** The far clock's text, or the empty string inside the horizon. */
  farClock: Readable<string>;
  inside: Readable<boolean>;
}

/** The strip: your clock, the distant clock, the ratio, speed and tide. */
export function ShipHud({ line, farClock, inside }: HudProps) {
  const within = useReadable(inside);
  const lines = useReadable(line('personFraction'));
  const steel = useReadable(line('steelFraction'));
  return (
    <div class="tp-hud" data-inside={within ? 'true' : 'false'}>
      <div class="tp-clocks">
        <div class="tp-clock">
          <span class="tp-clock__label">Your clock</span>
          <Live class="tp-clock__value" text={line('shipClock')} />
        </div>
        <div class={cx('tp-clock', within && 'tp-clock--gone')}>
          <span class="tp-clock__label">Distant clock</span>
          {within
            ? <span class="tp-clock__value tp-clock__value--gone">No longer comparable</span>
            : <Live class="tp-clock__value" text={farClock} />}
        </div>
      </div>
      <p class="tp-ratio">
        <span class="tp-ratio__label">{within ? 'Your clock against the distant one' : 'Your clock runs at'}</span>
        <Live class="tp-ratio__value" text={line('ratio')} />
        <Live class="tp-ratio__note" text={line('ratioNote')} />
      </p>
      <div class="tp-tide">
        <div class="tp-tide__head">
          <span class="tp-tide__label">Tide, head to feet</span>
          <Live class="tp-tide__value" text={line('tide')} />
        </div>
        <TideGauge fraction={line('tideFraction')} level={line('tideLevel')} person={lines} steel={steel} text={line('tide')} />
        <Live class="tp-tide__note" text={line('tideNote')} />
      </div>
    </div>
  );
}
