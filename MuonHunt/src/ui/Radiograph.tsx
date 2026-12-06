// One radiograph: the pixel canvas with its crosshair, and the plain-words readout of a bin.
import type { JSX } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { DetectorImage, ImageMode, Peak, Placement } from '../contracts';
import { detectorFrame, directionFor } from '../geometry';
import { chancePercent, confidence, directionWords, edgeLabel, int, meters, signed } from './format';
import {
  binValues, cellAt, cellUv, drawRadiograph, gradientCss, legendLabels, offAxisDeg, peakLabels, rockMeters, totals,
  type Cell,
} from './pixels';
import { crossBox, drawTruth, type Truth } from './truth';

interface CanvasProps {
  image: DetectorImage | null;
  mode: ImageMode;
  density: number;
  /** anything that changes when the counts change */
  version: unknown;
  detail?: boolean;
  cursor?: Cell | null;
  peaks?: Peak[];
  /** after the dig: the labels of the patches keep clear of the marker's cross */
  truth?: Truth | null;
}

/** The width of a square canvas in device pixels, kept up to date as the page is resized. */
function useCanvasSize(ref: { current: HTMLCanvasElement | null }): number {
  const [size, setSize] = useState(0);
  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const measure = (): void => setSize(Math.round(canvas.clientWidth * (globalThis.devicePixelRatio || 1)));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);
  return size;
}

/** A square canvas that redraws itself at the screen's own resolution. */
export function PixelCanvas({ image, mode, density, version, detail = true, cursor, peaks, truth }: CanvasProps): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null);
  const size = useCanvasSize(ref);

  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas || size <= 0) return;
    if (canvas.width !== size) canvas.width = size;
    if (canvas.height !== size) canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (!image) {
      ctx.clearRect(0, 0, size, size);
      return;
    }
    drawRadiograph(ctx, size, image, {
      mode, density, detail, cursor: cursor ?? null, peaks, ratio: globalThis.devicePixelRatio || 1,
      avoid: truth ? crossBox(truth, size, image.uMax, globalThis.devicePixelRatio || 1) : undefined,
    });
  }, [image, version, mode, density, detail, cursor?.ix, cursor?.iy, peaks, size, truth]);

  return <canvas ref={ref} class="pixels" aria-hidden="true" />;
}

/** Where the hidden things really were, drawn over a radiograph after the dig. It fades in with the
 *  reveal (a style rule; no motion is asked for when the visitor prefers none). */
export function TruthCanvas({ truth, uMax, peaks, labelled }: {
  truth: Truth; uMax: number; peaks: Peak[]; labelled: boolean;
}): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null);
  const size = useCanvasSize(ref);
  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas || size <= 0) return;
    if (canvas.width !== size) canvas.width = size;
    if (canvas.height !== size) canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, size, size);
    const ratio = globalThis.devicePixelRatio || 1;
    // the patch labels are on the picture beneath (in the Excess picture): the outlines leave them be
    ctx.font = `600 ${12 * ratio}px system-ui, sans-serif`;
    const labels = labelled
      ? peakLabels((t) => ctx.measureText(t).width, size, uMax, peaks, ratio, crossBox(truth, size, uMax, ratio))
      : [];
    drawTruth(ctx, size, uMax, truth, ratio, labels);
  }, [truth, uMax, size, peaks, labelled]);
  return <canvas ref={ref} class="truth" aria-hidden="true" />;
}

interface RadiographProps {
  image: DetectorImage | null;
  placement: Placement;
  mode: ImageMode;
  density: number;
  version: unknown;
  peaks: Peak[];
  cursor: Cell | null;
  onCursor: (cell: Cell | null) => void;
  /** words over an empty picture */
  waiting: string;
  /** true while the arrow keys, not the pointer, are moving the cursor */
  onKeyboard?: (byKey: boolean) => void;
  /** after the dig: where the hidden things really were, and the visitor's marker */
  truth?: Truth | null;
}

/** The interactive radiograph: point, tap or use the arrow keys to read a bin. */
export function Radiograph(props: RadiographProps): JSX.Element {
  const { image, placement, cursor, onCursor, waiting } = props;
  const pinned = useRef(false);
  const frame = detectorFrame(placement);
  const empty = !image || image.days <= 0;
  const bins = image?.bins ?? 32;

  const read = (e: PointerEvent & { currentTarget: HTMLElement }): Cell => {
    const box = e.currentTarget.getBoundingClientRect();
    return cellAt(e.clientX - box.left, e.clientY - box.top, box.width, bins);
  };

  useEffect(() => {
    pinned.current = false;
    onCursor(null);
  }, [placement.id, bins]);

  const move = (dx: number, dy: number): void => {
    props.onKeyboard?.(true);
    const from = cursor ?? { ix: Math.floor(bins / 2), iy: Math.floor(bins / 2) };
    const next = cursor
      ? { ix: Math.max(0, Math.min(bins - 1, from.ix + dx)), iy: Math.max(0, Math.min(bins - 1, from.iy + dy)) }
      : from;
    pinned.current = true;
    onCursor(next);
  };

  return (
    <div class={`radio-frame${empty ? ' is-empty' : ''}`} tabIndex={0} role="application"
      aria-label={`Radiograph of telescope ${placement.id}. Use the arrow keys to read spots.`}
      onPointerMove={(e) => {
        if (e.pointerType === 'mouse' || e.buttons > 0) {
          props.onKeyboard?.(false);
          onCursor(read(e));
        }
      }}
      onPointerDown={(e) => {
        pinned.current = e.pointerType !== 'mouse';
        props.onKeyboard?.(false);
        onCursor(read(e));
      }}
      onPointerLeave={() => {
        if (!pinned.current) onCursor(null);
      }}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 4 : 1;
        if (e.key === 'ArrowLeft') move(-step, 0);
        else if (e.key === 'ArrowRight') move(step, 0);
        else if (e.key === 'ArrowUp') move(0, step);
        else if (e.key === 'ArrowDown') move(0, -step);
        else if (e.key === 'Escape' && cursor) {
          pinned.current = false;
          onCursor(null);
          e.stopPropagation();
        } else return;
        e.preventDefault();
      }}>
      <PixelCanvas image={empty ? null : image} mode={props.mode} density={props.density} version={props.version}
        cursor={cursor} peaks={props.peaks} truth={props.truth} />
      {props.truth && image && !empty ? (
        <TruthCanvas truth={props.truth} uMax={image.uMax} peaks={props.peaks} labelled={props.mode === 'sigma'} />
      ) : null}
      <span class="edge edge-top" title="what the top edge looks toward">{edgeLabel(frame.w)}</span>
      <span class="edge edge-bottom">{edgeLabel(frame.w.map((n) => -n) as [number, number, number])}</span>
      <span class="edge edge-left">{edgeLabel(frame.r.map((n) => -n) as [number, number, number])}</span>
      <span class="edge edge-right">{edgeLabel(frame.r)}</span>
      {empty ? <p class="radio-waiting">{waiting}</p> : null}
    </div>
  );
}

export function Legend({ image, mode, density, rock }: {
  image: DetectorImage | null; mode: ImageMode; density: number; rock: string;
}): JSX.Element {
  const labels = legendLabels(image, mode, density, rock);
  return (
    <div class="legend">
      <div class="legend-bar" style={{ background: gradientCss(mode) }} />
      <div class="legend-labels">
        <span>{labels[0]}</span>
        <span>{labels[1]}</span>
        <span>{labels[2]}</span>
      </div>
      {mode === 'sigma' ? (
        <div class="legend-keys">
          <span><i class="key key-dense" aria-hidden="true" /> slash: fewer muons</span>
          <span><i class="key key-line" aria-hidden="true" /> outline: past 4{'σ'}</span>
          <span><i class="key key-void" aria-hidden="true" /> ring: more muons</span>
        </div>
      ) : null}
    </div>
  );
}

/** Counted against expected over the whole picture, with what it means one tap away. */
export function Overall({ image, barometer = false }: { image: DetectorImage | null; barometer?: boolean }): JSX.Element | null {
  const [open, setOpen] = useState(false);
  const t = image ? totals(image) : null;
  if (!t) return null;
  const chance = chancePercent(t.uncertainty);
  // a total more than 3 standard deviations from expected is worth a second look
  const odd = Math.abs(t.percent) > 3 * t.uncertainty;
  const size = Math.abs(t.percent) / t.uncertainty;
  return (
    <div class={`overall${odd ? ' is-odd' : ''}`}>
      <div class="overall-row" title={`${int(t.counted)} muons counted, ${int(t.expected)} muons expected`}>
        <span>All directions: counted vs expected</span>
        <button type="button" class="help-dot" aria-expanded={open} aria-label="What do counted and expected mean?"
          onClick={() => setOpen(!open)}>?</button>
        <b>{signed(t.percent, chance.digits)}% <small>± {chance.text}%</small></b>
      </div>
      {open ? (
        <div class="overall-note">
          <p>
            <b>Counted</b> is every muon that reached this telescope ({int(t.counted)} muons). <b>Expected</b> is what
            the structure as drawn would let through in the same days ({int(t.expected)} muons).
          </p>
          <p>
            The gap is {signed(t.percent, chance.digits)}%. The figure after ± is the usual size of chance, so this gap
            is about {size < 1 ? 'less than one' : Math.round(size)} times chance.
            {odd
              ? barometer
                ? ' That is more than luck: air pressure (try the barometer switch), or something big and hidden.'
                : ' That is more than luck: something big is in the way, or missing.'
              : ' That is within what luck gives.'}
          </p>
        </div>
      ) : null}
    </div>
  );
}

export function Readout({ image, placement, cursor, peaks, density, rock, live = false }: {
  image: DetectorImage | null;
  placement: Placement;
  cursor: Cell | null;
  peaks: Peak[];
  density: number;
  rock: string;
  /** announce changes (only while the keyboard is moving the cursor) */
  live?: boolean;
}): JSX.Element {
  const mode = live ? 'polite' : 'off';
  const frame = detectorFrame(placement);

  if (!image || image.days <= 0) {
    return (
      <div class="readout" aria-live={mode}>
        <p class="readout-hint">Each square is one direction seen from the telescope. The middle is straight along its axis, and 20° and 40° rings show the angle off it.</p>
      </div>
    );
  }

  if (!cursor) {
    return (
      <div class="readout" aria-live={mode}>
        {peaks.length ? (
          <ul class="peaks">
            {peaks.slice(0, 2).map((p, i) => (
              <li key={i} class={p.sign > 0 ? 'is-void' : 'is-dense'}>
                <i class={`key ${p.sign > 0 ? 'key-void' : 'key-dense'}`} aria-hidden="true" />
                <span>
                  <b>{signed(p.sign * p.sigma)}{'σ'} {p.sign > 0 ? 'emptier' : 'denser'}</b>{' '}
                  {directionWords(p.direction)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p class="readout-strong">No patch stands out yet (nothing past 4{'σ'}).</p>
        )}
        <p class="readout-hint">Point at or tap a square to read it.</p>
      </div>
    );
  }

  const i = cursor.iy * image.bins + cursor.ix;
  const { u, v } = cellUv(cursor, image.bins, image.uMax);
  const below = Number.isNaN(image.opacity[i]!);
  const where = (
    <p class="readout-where">
      <b>{Math.round(offAxisDeg(u, v))}{'°'} off the axis</b>, {directionWords(directionFor(frame, u, v))}
    </p>
  );
  if (below) {
    return (
      <div class="readout" aria-live={mode}>
        {where}
        <p class="readout-hint">At or below the horizon: no muons arrive from here.</p>
      </div>
    );
  }
  const sigma = binValues(image, 'sigma', density)[i]!;
  const implied = rockMeters(image.impliedOpacity[i]!, density);
  return (
    <div class="readout" aria-live={mode}>
      {where}
      <dl class="readout-grid">
        <div title="Muons that came from this direction"><dt>Counted</dt><dd>{int(image.counts[i]!)} muons</dd></div>
        <div title="What the known structure alone gives from this direction">
          <dt>Expected</dt>
          <dd>{image.expected[i]! < 10 ? image.expected[i]!.toFixed(1) : int(image.expected[i]!)} muons</dd>
        </div>
        <div title={`Smoothed over neighboring squares: ${confidence(Math.abs(sigma)).word}`}>
          <dt>Excess</dt>
          <dd class={Math.abs(sigma) < 3 ? '' : sigma > 0 ? 'is-void' : 'is-dense'}>{signed(sigma)}{'σ'}</dd>
        </div>
        <div><dt>Known rock</dt><dd>{meters(rockMeters(image.opacity[i]!, density))}</dd></div>
        <div title={`as if it were all ${rock}`}>
          <dt>Counts suggest</dt>
          <dd>{Number.isFinite(implied) ? meters(implied) : 'too few'}</dd>
        </div>
      </dl>
    </div>
  );
}
