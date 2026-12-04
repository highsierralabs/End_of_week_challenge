// Spinner and Progress: something is happening (rendering a WAV, recording a video). Progress is
// a thin lit bar with a known fraction, or a moving sweep when the fraction is unknown.
//
// Before changing it: both carry an accessible name; Progress also reports its percentage as
// aria-valuenow, so update `value` no more than a few times a second or screen readers chatter.

import { type Tone, toneStyle } from './roles';
import './status.css';

export interface SpinnerProps {
  label: string;
  size?: number;
  tone?: Tone;
}

export function Spinner({ label, size = 18, tone }: SpinnerProps) {
  return (
    <span class="ag-spinner" role="status" aria-label={label} style={{ ...toneStyle(tone), width: `${size}px`, height: `${size}px` }}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle class="ag-spinner__track" cx="12" cy="12" r="9" />
        <path class="ag-spinner__arc" d="M12 3a9 9 0 0 1 9 9" />
      </svg>
    </span>
  );
}

export interface ProgressProps {
  /** 0..1, or null while the amount is unknown. */
  value: number | null;
  label: string;
  /** Show the label and percentage above the bar. */
  showLabel?: boolean;
  tone?: Tone;
  class?: string;
}

export function Progress({ value, label, showLabel, tone, class: cls }: ProgressProps) {
  const pct = value === null ? null : Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div class={`ag-progress ${cls ?? ''}`} style={toneStyle(tone)}>
      {showLabel && (
        <div class="ag-progress__text" aria-hidden="true">
          <span>{label}</span>
          {pct !== null && <span class="ag-num">{pct}%</span>}
        </div>
      )}
      <div
        class={`ag-progress__bar${pct === null ? ' ag-progress__bar--busy' : ''}`}
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct ?? undefined}
      >
        <div class="ag-progress__fill" style={pct === null ? undefined : { transform: `scaleX(${pct / 100})` }} />
      </div>
    </div>
  );
}
