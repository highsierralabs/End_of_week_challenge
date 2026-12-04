// Things that show and are not pressed (plan T12): a progress line, a list of data rows (label,
// value, source), a sparkline and an overlay's swatch.
//
// The one thing to know before changing anything: a source link's address comes from data
// files, so it goes through `safeHref` and is set as an attribute, never as markup; an address
// that is not a web address is shown as plain text. The sparkline reads its colour from CSS
// (the canvas's own `color`), so no colour is written in this file.
import { type ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { type Readable } from '../../contracts/ui';
import { type OverlayKey, OVERLAY_STYLES } from './overlays';
import { sparklineRuns } from './scale';
import { cx, safeHref, useReadable } from './util';
import './panel.css';

export interface ProgressProps {
  /** From 0 to 1, or a `Readable` of it; leave out while the amount is not known. */
  value?: number | Readable<number>;
  /** Accessible name: what is in progress ("Compiling shaders"). */
  label: string;
  /** Show the label and the percentage above the line. */
  showLabel?: boolean;
  class?: string;
}

/** A thin line that fills, or sweeps while the amount is not known. */
export function Progress({ value: source, label, showLabel, class: cls }: ProgressProps) {
  const value = useReadable(source);
  const known = value !== undefined && Number.isFinite(value);
  const percent = known ? Math.round(Math.min(1, Math.max(0, value)) * 100) : undefined;
  return (
    <div class={cx('ek-progress', !known && 'ek-progress--busy', cls)}>
      {showLabel && (
        <div class="ek-progress__label">
          <span>{label}</span>
          {known && <span class="ek-num">{percent}%</span>}
        </div>
      )}
      <div class="ek-progress__line" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <div class="ek-progress__bar" style={{ '--f': String((percent ?? 0) / 100) }} />
      </div>
    </div>
  );
}

export interface DataListProps {
  children?: ComponentChildren;
  /** Accessible name of the list ("Sagittarius A*, measured values"). */
  label?: string;
  class?: string;
}

/** A list of `DataRow`s. */
export function DataList({ children, label, class: cls }: DataListProps) {
  return <dl class={cx('ek-data', cls)} aria-label={label}>{children}</dl>;
}

export interface DataSource {
  /** Short name of the reference ("GRAVITY 2019"). */
  readonly label: string;
  /** Where to read it. Only web addresses become links. */
  readonly href?: string | null;
}

export interface DataRowProps {
  label: string;
  /** The value, already formatted with its unit, or a `Readable` of it for a live read-out. */
  value: string | Readable<string>;
  /** A few words after the value: "about", "not measured", an uncertainty. */
  note?: string;
  source?: DataSource;
  /** Something before the label: an overlay's swatch. */
  adornment?: ComponentChildren;
  class?: string;
}

/** One line of a read-out: what it is, its value, and where the number is from. */
export function DataRow({ label, value, note, source, adornment, class: cls }: DataRowProps) {
  const text = useReadable(value);
  const href = safeHref(source?.href);
  return (
    <div class={cx('ek-data__row', cls)}>
      <dt class="ek-data__label">
        {adornment !== undefined && <span class="ek-data__adorn">{adornment}</span>}
        {label}
      </dt>
      <dd class="ek-data__value">
        <span class="ek-num">{text}</span>
        {note && <span class="ek-data__note">{note}</span>}
        {source && (href
          ? <a class="ek-data__source" href={href} target="_blank" rel="noopener noreferrer">{source.label}<span class="ek-sr"> (source, opens in a new tab)</span></a>
          : <span class="ek-data__source">{source.label}</span>)}
      </dd>
    </div>
  );
}

export interface SparklineProps {
  /** The series, oldest first. A value that is not a number leaves a gap. */
  values: ArrayLike<number> | Readable<ArrayLike<number>>;
  /** What the line shows, for screen readers ("Strain over the last second"). */
  label: string;
  /** Size in CSS pixels. */
  width?: number;
  height?: number;
  /** 'accent' draws in the amber; an overlay key draws in that overlay's colour. */
  tone?: 'text' | 'accent' | OverlayKey;
  class?: string;
}

/** A small line chart with no axes: the shape of a series at a glance. */
export function Sparkline({ values, label, width = 120, height = 28, tone = 'text', class: cls }: SparklineProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const series = useReadable(values);
  useEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    const w = Math.round(width * dpr);
    const h = Math.round(height * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = getComputedStyle(c).color;
    ctx.lineWidth = 1.25;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (const run of sparklineRuns(series, width, height, 2)) {
      ctx.beginPath();
      // A lone value between two gaps still shows, as a short dash.
      if (run.length === 2) { ctx.moveTo(run[0]! - 1, run[1]!); ctx.lineTo(run[0]! + 1, run[1]!); }
      for (let i = 0; i + 1 < run.length && run.length > 2; i += 2) {
        if (i === 0) ctx.moveTo(run[i]!, run[i + 1]!);
        else ctx.lineTo(run[i]!, run[i + 1]!);
      }
      ctx.stroke();
    }
  });
  const colour = tone === 'text' || tone === 'accent' ? undefined : `var(${OVERLAY_STYLES[tone].token})`;
  return (
    <canvas
      ref={canvas}
      class={cx('ek-spark', tone === 'accent' && 'ek-spark--accent', cls)}
      role="img"
      aria-label={label}
      style={{ width: `${width}px`, height: `${height}px`, color: colour }}
    />
  );
}

export interface OverlaySwatchProps {
  overlay: OverlayKey;
  class?: string;
}

/** A short piece of an overlay's line, in its colour and its dash pattern. Decoration: the row names it. */
export function OverlaySwatch({ overlay, class: cls }: OverlaySwatchProps) {
  const s = OVERLAY_STYLES[overlay];
  return (
    <svg class={cx('ek-swatch', cls)} viewBox="0 0 36 8" aria-hidden="true" focusable="false">
      <line x1="1" y1="4" x2="35" y2="4" stroke={`var(${s.token})`} stroke-dasharray={s.dash.length ? s.dash.join(' ') : undefined} />
    </svg>
  );
}
