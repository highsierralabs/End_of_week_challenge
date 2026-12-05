// The live half of the wave panel (plan T27): it listens to the wave history and the observer,
// works out the trace and the spectrogram when either changes, and draws both plots once per
// animation frame at most. Preact never re-renders for a new sample: the view only hands this
// engine its two canvases.
//
// The one thing to know before changing anything: everything is preallocated for the history's
// capacity (4,096 samples, plan T25), and a frame with no new samples and no new observer costs
// nothing. The panel's numbers read `peak()` and `drawMs()` from here at a few times a second.
import { type GwHistory } from '../../contracts/gw';
import { type GwObserver } from '../../contracts/scene';
import { type AppServices } from '../../contracts/ui';
import { SIM_TIME_S } from '../../contracts/units';
import { type PlotColours, type SpectroImage, drawSpectrogram, drawTrace, fitCanvas, readPlotColours, timeFrame } from './draw';
import { mergerExtraOf } from './model';
import { HARMONIC_WINDOW_SAMPLES, WINDOW_SAMPLES, computeSpectrogram, createSpectrogramWorkspace, windowFor } from './spectrogram';
import { type StrainCoefficients, createTraceBuffers, strainCoefficients, traceCsv, traceInto } from './trace';

/** Samples the panel can hold: the wave history's capacity (plan T25, `GwExtra.capacity`). */
export const TRACE_CAPACITY = 4096;

export interface WaveEngine {
  /** Start drawing into these canvases, sized by `host`. Returns the function that stops. */
  attach(traceCanvas: HTMLCanvasElement, spectroCanvas: HTMLCanvasElement, host: HTMLElement): () => void;
  /** The largest |h+| seen since the scene or the observer last changed. */
  peak(): number;
  /** Mean cost of computing and drawing both plots over the last frames that drew, ms. */
  drawMs(): number;
  /** Smoothed cost of computing, drawing the trace and drawing the spectrogram, ms. */
  costs(): readonly [number, number, number];
  /** The trace as CSV, or null with no history. */
  csv(header: string): string | null;
  /** The spectrogram plot as a PNG, or null. */
  png(): Promise<Blob | null>;
}

const sameObserver = (a: GwObserver | null, b: GwObserver) => !!a && a.distance === b.distance && a.inclination === b.inclination && a.azimuth === b.azimuth;

export function createWaveEngine(app: AppServices): WaveEngine {
  const trace = createTraceBuffers(TRACE_CAPACITY);
  // Rev 6: one workspace per window length; a history with the harmonics uses the longer one.
  const wsShort = createSpectrogramWorkspace(TRACE_CAPACITY, WINDOW_SAMPLES);
  const wsLong = createSpectrogramWorkspace(TRACE_CAPACITY, HARMONIC_WINDOW_SAMPLES);
  let ws = wsShort;
  const image: SpectroImage = { canvas: null, data: null };
  let coeffs: StrainCoefficients | null = null;
  let computedFor: GwHistory | null = null;
  let computedObserver: GwObserver | null = null;
  let peakSeen = 0;
  let tLast = -Infinity;
  const times = new Float64Array(30);
  let timesN = 0;
  let timesI = 0;
  let spectroCanvas: HTMLCanvasElement | null = null;
  /** Smoothed cost of the three parts of a frame (compute, trace, spectrogram), ms, for `costs()`. */
  const parts = new Float64Array(3);

  /** Bring the trace and the spectrogram up to date. True when anything changed. */
  function compute(): boolean {
    const history = app.gw.peek();
    const observer = app.observer.peek();
    if (!history) {
      const had = computedFor !== null;
      computedFor = null;
      trace.count = 0;
      ws.out.cols = 0;
      return had;
    }
    const observerChanged = !sameObserver(computedObserver, observer);
    if (history === computedFor && !observerChanged) return false;
    if (observerChanged || !coeffs) {
      coeffs = strainCoefficients(observer);
      computedObserver = observer;
      peakSeen = 0;
    }
    traceInto(history, coeffs, trace);
    const tEnd = history.t0 + (history.count - 1) * history.dt;
    // Time went back: a scene was loaded. The peak belongs to the scene before.
    if (tEnd < tLast) peakSeen = 0;
    tLast = tEnd;
    peakSeen = Math.max(peakSeen, trace.peakPlus);
    ws = windowFor(history) === HARMONIC_WINDOW_SAMPLES ? wsLong : wsShort;
    computeSpectrogram(trace.plus, trace.count, ws);
    computedFor = history;
    return true;
  }

  function csv(header: string): string | null {
    compute();
    const history = computedFor;
    if (!history || trace.count === 0) return null;
    return traceCsv(history, trace, SIM_TIME_S, header);
  }

  function attach(traceCanvas: HTMLCanvasElement, spectro: HTMLCanvasElement, host: HTMLElement): () => void {
    spectroCanvas = spectro;
    let raf = 0;
    let colours: PlotColours | null = null;
    let sizeKey = '';
    let dirty = true;

    const frame = () => {
      raf = 0;
      const began = performance.now();
      const changed = compute();
      const computed = performance.now();
      const tw = traceCanvas.clientWidth;
      const th = traceCanvas.clientHeight;
      const sw = spectro.clientWidth;
      const sh = spectro.clientHeight;
      if (tw < 2 || th < 2) return;
      const key = `${tw}x${th}x${sw}x${sh}x${window.devicePixelRatio}`;
      if (key !== sizeKey) { sizeKey = key; colours = readPlotColours(host); dirty = true; }
      if (!changed && !dirty) return;
      dirty = false;
      const c = colours ?? readPlotColours(host);
      const history = computedFor;
      const tctx = fitCanvas(traceCanvas, tw, th);
      const sctx = fitCanvas(spectro, sw, sh);
      if (!tctx || !sctx) return;
      if (!history || trace.count < 2) {
        // No history yet: draw the empty frames so the panel does not jump when it arrives.
        const empty = { dt: 1 / SIM_TIME_S, t0: 0, count: 2, q2: new Float32Array(12), origin: [0, 0, 0] as const };
        const f = timeFrame(empty, 2);
        drawTrace(tctx, tw, th, { trace: { ...trace, count: 0 }, frame: f, peak: 0, mergerAt: null }, c);
        drawSpectrogram(sctx, sw, sh, { spec: { ...ws.out, cols: 0 }, frame: f, firstSample: 0, waveHz: 0, mergerAt: null }, c, image);
        return;
      }
      const f = timeFrame(history, trace.count);
      const merger = mergerExtraOf(app.snapshot.peek());
      const tPeak = merger?.active[0]?.tPeak ?? merger?.last?.tPeak ?? null;
      const mergerAt = tPeak === null ? null : (tPeak - f.tNewest) * SIM_TIME_S;
      const gw = app.gw.peek() as (GwHistory & { waveOmega?: number }) | null;
      const waveHz = gw && typeof gw.waveOmega === 'number' && gw.waveOmega > 0 ? gw.waveOmega / (2 * Math.PI * SIM_TIME_S) : 0;
      // The axis holds the larger of the two polarisations shown, so neither is clipped.
      drawTrace(tctx, tw, th, { trace, frame: f, peak: Math.max(trace.peakPlus, trace.peakCross), mergerAt }, c);
      const traced = performance.now();
      drawSpectrogram(sctx, sw, sh, { spec: ws.out, frame: f, firstSample: 0, waveHz, mergerAt }, c, image);
      const done = performance.now();
      times[timesI] = done - began;
      parts[0] = 0.9 * parts[0]! + 0.1 * (computed - began);
      parts[1] = 0.9 * parts[1]! + 0.1 * (traced - computed);
      parts[2] = 0.9 * parts[2]! + 0.1 * (done - traced);
      timesI = (timesI + 1) % times.length;
      timesN = Math.min(times.length, timesN + 1);
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(frame); };
    const offGw = app.gw.subscribe(schedule);
    const offObserver = app.observer.subscribe(schedule);
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { dirty = true; schedule(); }) : null;
    resize?.observe(traceCanvas);
    resize?.observe(spectro);
    schedule();
    return () => {
      offGw();
      offObserver();
      resize?.disconnect();
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      if (spectroCanvas === spectro) spectroCanvas = null;
    };
  }

  return {
    attach,
    peak: () => peakSeen,
    drawMs() {
      if (timesN === 0) return 0;
      let s = 0;
      for (let i = 0; i < timesN; i++) s += times[i]!;
      return s / timesN;
    },
    costs: () => [parts[0]!, parts[1]!, parts[2]!],
    csv,
    png() {
      const c = spectroCanvas;
      if (!c || typeof c.toBlob !== 'function') return Promise.resolve(null);
      return new Promise((resolve) => c.toBlob((b) => resolve(b), 'image/png'));
    },
  };
}
