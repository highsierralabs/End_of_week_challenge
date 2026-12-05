// The orbit explorer panel (plan T35): the radial potential of the selected body (or the piloted
// probe) about its primary, the verdict in words, the read-out, and "what if" handles that change
// the energy and the angular momentum on the plot alone until Apply edits the body.
//
// The one thing to know before changing anything: the view keeps no copy of the body. It works
// everything out again from the newest snapshot (at most about twelve times a second) with the
// visitor's "what if" on top; Apply goes through `app.edit`, one undoable step, and clears the
// "what if". The numbers and words come from model.ts and the drawing from plot.ts.
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { type AppServices } from '../../contracts/ui';
import { constantsOf, sceneVelocity, twoBodyOf, velocityFor } from '../../physics/radial/state';
import { Button } from '../kit/Button';
import { Segmented, type ChoiceOption } from '../kit/Choice';
import { OVERLAY_KEYS, OVERLAY_STYLES, type OverlayKey } from '../kit/overlays';
import { PanelSection } from '../kit/Panel';
import { DataList, DataRow, OverlaySwatch } from '../kit/Readouts';
import { Slider } from '../kit/Slider';
import { useReadable } from '../kit/util';
import {
  NO_WHAT_IF, VERDICT_TITLE, analyseOrbit, energyText, plotSummary, readoutRows, subjectIndex, targetConstants, verdictText,
  type OrbitReady, type OrbitState, type PlotMode, type WhatIf,
} from './model';
import { MARKER_STYLE as MARKER_SWATCH, drawOrbitPlot, type Axes, type PlotStyle } from './plot';
import './orbit.css';

const MODES: readonly ChoiceOption<PlotMode>[] = [
  { value: 'veff', label: 'Effective potential' },
  { value: 'radial', label: 'Radial function' },
];

/** Milliseconds between two analyses while snapshots stream in. */
const THROTTLE_MS = 80;

function styleOf(el: Element): PlotStyle {
  const cs = getComputedStyle(el);
  const v = (name: string): string => cs.getPropertyValue(name).trim();
  const overlay = {} as Record<OverlayKey, string>;
  for (const k of OVERLAY_KEYS) overlay[k] = v(OVERLAY_STYLES[k].token);
  return {
    text: v('--c-text'), dim: v('--c-text-dim'), faint: v('--c-text-faint'), rule: v('--c-rule'), accent: v('--c-accent'),
    accentStrong: v('--c-accent-strong'), wash: v('--c-accent-wash'), ground: v('--c-ground'),
    font: `${cs.fontSize} ${cs.fontFamily}`, overlay,
  };
}

interface PlotProps {
  readonly o: OrbitReady;
  readonly mode: PlotMode;
  readonly label: string;
  readonly describedBy: string;
  /** A drag on the potential sets the "what if" energy. */
  readonly onEnergy: (energy: number) => void;
}

function OrbitPlot({ o, mode, label, describedBy, onEnergy }: PlotProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const axes = useRef<Axes | null>(null);
  const dragging = useRef(false);
  const [width, setWidth] = useState(300);
  const height = Math.round(Math.min(280, Math.max(190, width * 0.62)));

  // The canvas is as wide as its box (CSS width 100%), so its own width never feeds back into the
  // layout; the observer only learns it, a frame later, to size the drawing buffer. (Setting the
  // width from the observer directly made Chromium report a ResizeObserver loop on a phone.)
  useEffect(() => {
    const c = canvas.current;
    if (!c || typeof ResizeObserver === 'undefined') return undefined;
    let raf = 0;
    const ro = new ResizeObserver((entries) => {
      const w = Math.round(entries[0]?.contentRect.width ?? 0);
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => { if (w > 0) setWidth(w); });
    });
    ro.observe(c);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, []);

  useEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    const w = Math.round(width * dpr);
    const h = Math.round(height * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    axes.current = drawOrbitPlot(ctx, width, height, o, mode, styleOf(c));
  });

  const fromPointer = (e: PointerEvent): void => {
    const ax = axes.current;
    const c = canvas.current;
    if (!ax || !c || mode !== 'veff') return;
    const rect = c.getBoundingClientRect();
    const frame = o.frames.veff;
    const v = Math.min(frame.yHi, Math.max(frame.yLo, ax.valueAt(e.clientY - rect.top)));
    onEnergy(1 + v);
  };

  return (
    <canvas
      ref={canvas}
      class="ob-canvas"
      data-mode={mode}
      role="img"
      aria-label={label}
      aria-describedby={describedBy}
      style={{ height: `${height}px` }}
      onPointerDown={(e) => {
        if (mode !== 'veff' || (e.pointerType === 'mouse' && e.button !== 0)) return;
        dragging.current = true;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        fromPointer(e);
      }}
      onPointerMove={(e) => { if (dragging.current) fromPointer(e); }}
      onPointerUp={(e) => { dragging.current = false; const el = e.currentTarget as HTMLElement; if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId); }}
      onPointerCancel={() => { dragging.current = false; }}
    />
  );
}

export function OrbitView({ app }: { readonly app: AppServices }) {
  const selection = useReadable(app.selection);
  const [whatIf, setWhatIf] = useState<WhatIf>(NO_WHAT_IF);
  const [modeChoice, setModeChoice] = useState<PlotMode | null>(null);
  const [state, setState] = useState<OrbitState | null>(null);
  const whatIfRef = useRef(whatIf);
  whatIfRef.current = whatIf;
  const subject = useRef<string | null>(null);
  const ids = { verdict: `${useId()}-verdict` };

  useEffect(() => {
    let last = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const run = (): void => {
      last = performance.now();
      const snap = app.snapshot.peek();
      if (!snap) { setState(null); return; }
      const index = subjectIndex(snap, app.selection.peek());
      const id = index >= 0 ? snap.meta[index]!.id : null;
      if (id !== subject.current) {
        // A new body: its own constants, its own default plot.
        subject.current = id;
        if (whatIfRef.current !== NO_WHAT_IF) { whatIfRef.current = NO_WHAT_IF; setWhatIf(NO_WHAT_IF); }
        setModeChoice(null);
      }
      setState(analyseOrbit(snap, index, whatIfRef.current));
    };
    run();
    const stop = app.snapshot.subscribe(() => {
      if (performance.now() - last >= THROTTLE_MS) run();
      else if (timer === null) timer = setTimeout(() => { timer = null; run(); }, THROTTLE_MS);
    });
    return () => { stop(); if (timer !== null) clearTimeout(timer); };
  }, [app, selection, whatIf]);

  if (!state) return <p class="ob-text">Waiting for the simulation.</p>;
  if (state.status !== 'ok') return <p class="ob-text">{state.message}</p>;
  const o = state;
  const mode = modeChoice ?? o.defaultMode;
  const M = o.hole.mass;
  const chi = M > 0 ? o.hole.a / M : 0;
  const frame = o.frames.veff;
  const span = Math.max(1e-300, 0.5 * (frame.yHi - frame.yLo));
  const eFraction = whatIf.energy === null ? 0 : Math.min(1, Math.max(-1, (whatIf.energy - o.live.energy) / span));
  const lScale = whatIf.lScale ?? 1;
  const lMag = Math.hypot(o.live.lz, Math.sqrt(Math.max(0, o.live.carter)));
  const canApply = o.changed && o.analysis.verdict !== 'forbidden' && o.analysis.verdict !== 'inside' && o.liveAnalysis.verdict !== 'inside';
  const verdict = verdictText(o, app.format);

  const apply = (): void => {
    const snap = app.snapshot.peek();
    if (!snap) return;
    const index = subjectIndex(snap, app.selection.peek());
    const tb = index >= 0 ? twoBodyOf(snap, index) : null;
    const raw = tb ? constantsOf(tb.x, tb.v, tb.hole) : null;
    if (!tb || !raw) return;
    const sol = velocityFor(tb.x, tb.v, tb.hole, targetConstants(raw, whatIf), 1e-11);
    if (!sol) {
      app.caption('No velocity at this point gives that orbit. Try a smaller change.');
      return;
    }
    const vel = sceneVelocity(tb, sol.v);
    app.edit('Change the orbit', { type: 'editBody', id: snap.meta[index]!.id, patch: { vel } });
    app.caption(`${o.name} now has the new orbit. Undo puts the old one back.`);
    whatIfRef.current = NO_WHAT_IF;
    setWhatIf(NO_WHAT_IF);
  };

  return (
    <div class="ob">
      <p class="ob-head">
        <span><strong>{o.name}</strong> about {o.primaryName}{o.primaryKind === 'blackhole' ? `, spin ${chi.toFixed(3)}` : ''}</span>
        <span class="ob-badge" data-verdict={o.analysis.verdict}>{VERDICT_TITLE[o.analysis.verdict]}</span>
      </p>
      <span class="ek-sr" aria-live="polite">{`${o.name}: ${VERDICT_TITLE[o.analysis.verdict]}${o.changed ? ', what if' : ''}`}</span>
      <div class="ob-plot">
        <OrbitPlot o={o} mode={mode} label={plotSummary(o, mode, app.format)} describedBy={ids.verdict} onEnergy={(energy) => setWhatIf({ ...whatIf, energy })} />
      </div>
      <ul class="ob-legend" aria-hidden="true">
        {o.markers.map((m) => (
          <li key={m.key} data-key={m.key}>{MARKER_SWATCH[m.key] ? <OverlaySwatch overlay={MARKER_SWATCH[m.key]!} /> : <span class="ob-swatch" />}{m.label}</li>
        ))}
        <li data-key="energy"><span class="ob-swatch" />{mode === 'veff' ? 'Energy' : 'R = 0'}</li>
        <li data-key="allowed"><span class="ob-swatch" />Where it can be</li>
      </ul>
      <p id={ids.verdict} class="ob-verdict">{verdict}</p>
      {!o.planar && <p class="ob-note">The orbit is tilted against the spin, so the special radii marked are the equatorial ones and the curve holds Carter's constant fixed.</p>}
      <Segmented label="What the plot shows" value={mode} options={MODES} onChange={(m) => setModeChoice(m)} />

      <PanelSection title="What if">
        <Slider
          label="Energy"
          min={-1}
          max={1}
          value={eFraction}
          digits={3}
          valueText={(f) => `E = ${energyText(o.live.energy + f * span)}`}
          onChange={(f) => setWhatIf({ ...whatIf, energy: f === 0 ? null : o.live.energy + f * span })}
        />
        <Slider
          label="Angular momentum"
          min={0}
          max={2}
          value={lScale}
          digits={3}
          disabled={!(lMag > 1e-6 * M)}
          valueText={(k) => `${((k * lMag) / M).toPrecision(4)} M, ${Math.round(k * 100)} percent of now`}
          onChange={(k) => setWhatIf({ ...whatIf, lScale: k === 1 ? null : k })}
        />
        <p class="ob-note">{mode === 'veff' ? 'Drag on the plot to move the energy line. ' : ''}Nothing in the scene changes until you apply it.</p>
        <div class="ob-row">
          <Button variant="primary" disabled={!canApply} onClick={apply}>Apply to {o.name}</Button>
          <Button disabled={!o.changed} onClick={() => setWhatIf(NO_WHAT_IF)}>Back to the real orbit</Button>
        </div>
      </PanelSection>

      <PanelSection title={o.changed ? 'Numbers, what if' : 'Numbers'}>
        <DataList label={`Orbit of ${o.name}`}>
          {readoutRows(o, app.format).map((row) => <DataRow key={row.label} label={row.label} value={row.value} note={row.note} />)}
        </DataList>
        <p class="ob-note">Two bodies only: {o.primaryName} and {o.name}; every other pull is left out. Times are a distant clock's.</p>
        <Button variant="quiet" icon="notes" onClick={() => app.openNote('orbit-explorer')}>How to read this</Button>
      </PanelSection>
    </div>
  );
}
