// Meter: a level ladder in the hue of its subtree, hot near 0 dB and red above it, with an
// optional falling peak mark. Takes a number or a Signal; a Signal is applied straight to two
// transforms without a Preact render, so eight meters at 45 fps cost no layout.
//
// Before changing it: never read layout (getBoundingClientRect, offsetHeight) in apply(); the
// cover and the peak mark move by transform only, which is what keeps this cheap.

import { Signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { dbNorm, meterNorm, newPeak, peakStep } from './meterMath';
import { type Tone, toneStyle } from './roles';
import './Meter.css';

export interface MeterProps {
  /** Linear level, 0..1 and above (1 is 0 dB). */
  level: Signal<number> | number;
  peakHold?: boolean;
  orientation?: 'vertical' | 'horizontal';
  /** When given, the meter is announced as an image with this name; otherwise it is hidden from screen readers. */
  label?: string;
  tone?: Tone;
  class?: string;
}

const HOT = dbNorm(-6);
const CLIP = dbNorm(0);

export function Meter(props: MeterProps) {
  const { level, peakHold = false, orientation = 'vertical' } = props;
  const cover = useRef<HTMLDivElement>(null);
  const peak = useRef<HTMLDivElement>(null);
  const state = useRef(newPeak());
  const vertical = orientation === 'vertical';

  useEffect(() => {
    const apply = (v: number) => {
      const n = meterNorm(v);
      if (cover.current) cover.current.style.transform = vertical ? `scaleY(${1 - n})` : `scaleX(${1 - n})`;
      if (peakHold && peak.current) {
        const p = peakStep(state.current, n, performance.now()).peak;
        peak.current.style.transform = vertical ? `translateY(${(1 - p) * 100}%)` : `translateX(${(p - 1) * 100}%)`;
        peak.current.dataset.on = p > 0.002 ? '1' : '';
        peak.current.dataset.zone = p >= CLIP ? 'clip' : p >= HOT ? 'hot' : '';
      }
    };
    if (level instanceof Signal) return level.subscribe(apply);
    apply(level);
    return undefined;
  }, [level, peakHold, vertical]);

  const zones = { '--m-hot': `${HOT * 100}%`, '--m-clip': `${CLIP * 100}%` };
  const a11y = props.label ? { role: 'img' as const, 'aria-label': props.label } : { 'aria-hidden': true as const };
  return (
    <div
      class={`ag-meter ag-meter--${orientation} ${props.class ?? ''}`}
      style={{ ...toneStyle(props.tone), ...zones }}
      {...a11y}
    >
      <div class="ag-meter__fill" />
      <div class="ag-meter__cover" ref={cover} />
      <div class="ag-meter__ladder" />
      {peakHold && <div class="ag-meter__peak" ref={peak} />}
    </div>
  );
}
