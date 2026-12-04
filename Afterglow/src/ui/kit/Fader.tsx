// Fader: a linear control bound to a ParamSpec, vertical or horizontal, with an optional meter
// drawn beside the groove. It moves relative to the drag (the thumb follows the finger 1:1 over
// the track length), so grabbing it never makes the value jump.
//
// Before changing it: the thumb and the lit fill are placed from one CSS variable, --n (the
// normalised value), and --o (the origin, the centre for bipolar ranges); keep layout in CSS so
// a row of eight strips lines up exactly.

import { type Signal } from '@preact/signals';
import { type ParamSpec, formatParam, toNorm } from '../../contracts';
import { originNorm, sliderAria } from './drag';
import { Meter } from './Meter';
import { type Tone, toneStyle } from './roles';
import { useValueGesture } from './useValueGesture';
import './Fader.css';

export interface FaderProps {
  spec: ParamSpec;
  value: number;
  onInput: (value: number) => void;
  onCommit?: (value: number) => void;
  orientation?: 'vertical' | 'horizontal';
  /** Track length in CSS px (default 140 vertical, 160 horizontal). */
  length?: number;
  label?: string;
  ariaLabel?: string;
  tone?: Tone;
  /** A level to draw beside the groove (linear, 1 = 0 dB). */
  meter?: Signal<number> | number;
  /** Show the label and value readout (default true). An empty `label` shows the value alone. */
  readout?: boolean;
  disabled?: boolean;
  class?: string;
}

export function Fader(props: FaderProps) {
  const { spec, value, orientation = 'vertical', tone, disabled, readout = true } = props;
  const vertical = orientation === 'vertical';
  const label = props.label ?? spec.label;
  const g = useValueGesture({
    spec,
    value,
    onInput: props.onInput,
    onCommit: props.onCommit,
    axis: vertical ? 'vertical' : 'horizontal',
    pixels: (el) => {
      const r = el.getBoundingClientRect();
      const thumb = el.querySelector('.ag-fader__thumb')?.getBoundingClientRect();
      return vertical ? r.height - (thumb?.height ?? 0) : r.width - (thumb?.width ?? 0);
    },
    disabled,
  });

  const n = toNorm(spec, value);
  const o = originNorm(spec);
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const unity = spec.unit === 'dB' && spec.min < 0 && spec.max >= 0 ? toNorm(spec, 0) : null;
  const len = props.length ?? (vertical ? 140 : 160);
  const style = { ...toneStyle(tone), '--n': n, '--o': o, '--fader-len': `${len}px` };

  return (
    <div class={`ag-fader ag-fader--${orientation} ${props.class ?? ''}`} style={style} aria-disabled={disabled || undefined}>
      <div class="ag-fader__body">
        <div
          class="ag-fader__control ag-drag"
          tabIndex={disabled ? -1 : 0}
          aria-label={props.ariaLabel ?? label}
          aria-orientation={orientation}
          data-active={g.active || undefined}
          {...sliderAria(spec, value)}
          {...g.handlers}
        >
          <div class="ag-fader__scale" aria-hidden="true">
            {ticks.map((t) => <span class="ag-fader__tick" style={{ '--t': t }} key={t} />)}
            {unity !== null && <span class="ag-fader__tick ag-fader__tick--unity" style={{ '--t': unity }} />}
          </div>
          <div class="ag-fader__groove" aria-hidden="true">
            <div class="ag-fader__fill" />
          </div>
          <div class="ag-fader__thumb" aria-hidden="true" />
        </div>
        {props.meter !== undefined && <Meter level={props.meter} peakHold orientation={orientation} class="ag-fader__meter" />}
      </div>
      {readout && (
        <div class="ag-fader__readout">
          {label && <span class="ag-fader__label">{label}</span>}
          <span class="ag-fader__value ag-num">{formatParam(spec, value)}</span>
        </div>
      )}
    </div>
  );
}
