// Knob: a rotary control bound to a ParamSpec. An arc shows the value at a glance (from the
// centre for bipolar ranges), a pointer gives the exact angle, a faint mark shows the default,
// and the label below turns into the value while the knob is touched, hovered or focused.
//
// Before changing it: the knob is the most repeated control in the studio (thirty on a synth
// panel), so keep its DOM to one focusable element and one small SVG, and keep glow for the
// active state only. Interaction lives in useValueGesture; maths lives in drag.ts and arc.ts.

import { type ParamSpec, formatParam, toNorm } from '../../contracts';
import { arcPath, knobAngle, polar } from './arc';
import { dragPixels, isStepped, originNorm, sliderAria } from './drag';
import { type Tone, toneStyle } from './roles';
import { useValueGesture } from './useValueGesture';
import './Knob.css';

export type KnobSize = 'sm' | 'md' | 'lg';

export interface KnobProps {
  spec: ParamSpec;
  value: number;
  /** Every change while turning: the host's fast path. */
  onInput: (value: number) => void;
  /** Once per gesture, when it ends and the value changed: one undo step. */
  onCommit?: (value: number) => void;
  size?: KnobSize;
  /** Visible label; defaults to spec.label. */
  label?: string;
  /** Accessible name when it should say more than the label ("Drums level"). */
  ariaLabel?: string;
  /** Colour; by default the knob takes the hue of the subtree it sits in. */
  tone?: Tone;
  /** Show the value under the knob all the time instead of only while touched. */
  showValue?: boolean;
  disabled?: boolean;
  class?: string;
  /** Id of an element that describes the knob (a tooltip). */
  describedBy?: string;
}

const C = 24;
const R_TRACK = 19;
const R_MARK = 23;

export function Knob(props: KnobProps) {
  const { spec, value, size = 'md', tone, disabled } = props;
  const label = props.label ?? spec.label;
  const g = useValueGesture({
    spec,
    value,
    onInput: props.onInput,
    onCommit: props.onCommit,
    axis: 'dial',
    pixels: () => dragPixels(spec),
    disabled,
  });

  const norm = toNorm(spec, value);
  const a = knobAngle(norm);
  const a0 = knobAngle(originNorm(spec));
  const tip = polar(C, C, 13, a);
  const tail = polar(C, C, 5, a);
  const steps = isStepped(spec) ? Math.round(spec.max - spec.min) : 0;
  const marks: number[] = steps > 0 && steps <= 12 ? Array.from({ length: steps + 1 }, (_, i) => i / steps) : [toNorm(spec, spec.def)];

  const cls = ['ag-knob', `ag-knob--${size}`, 'ag-drag', props.showValue ? 'ag-knob--show' : '', props.class ?? ''].filter(Boolean).join(' ');
  return (
    <div
      class={cls}
      style={toneStyle(tone)}
      tabIndex={disabled ? -1 : 0}
      aria-label={props.ariaLabel ?? label}
      aria-disabled={disabled || undefined}
      aria-describedby={props.describedBy}
      data-active={g.active || undefined}
      {...sliderAria(spec, value)}
      {...g.handlers}
    >
      <svg class="ag-knob__dial" viewBox="0 0 48 48" aria-hidden="true">
        <path class="ag-knob__track" d={arcPath(C, C, R_TRACK, -135, 135)} />
        <path class="ag-knob__sweep" d={arcPath(C, C, R_TRACK, a0, a)} />
        {marks.map((m) => {
          const p = polar(C, C, R_MARK, knobAngle(m));
          return <circle class="ag-knob__mark" cx={p.x} cy={p.y} r={steps > 0 ? 1.1 : 1.3} key={m} />;
        })}
        <circle class="ag-knob__body" cx={C} cy={C} r={14.5} />
        <line class="ag-knob__pointer" x1={tail.x} y1={tail.y} x2={tip.x} y2={tip.y} />
      </svg>
      <span class="ag-knob__text">
        <span class="ag-knob__label">{label}</span>
        <span class="ag-knob__value ag-num">{formatParam(spec, value)}</span>
      </span>
    </div>
  );
}
