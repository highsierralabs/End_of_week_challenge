// FmDiagram: the FM synth's chosen algorithm drawn as a small tree of its four operators, from
// FM_ALGORITHMS (one-based operator numbers). Carriers sit on the output bus at the bottom, each
// modulator above what it modulates; operator 4 carries the feedback loop. Every operator is a
// button that chooses which operator the panel shows below, and its fill shows its level.
//
// Before changing it: positions come from fmLayout in helpers.ts (tested); lines are an SVG
// stretched over the box with non-scaling strokes, the operators are HTML buttons placed in
// percentages on top, so both scale together with the panel's width.

import { FM_ALGORITHMS } from '../../dsp/fm';
import { fmLayout } from './helpers';

export interface FmDiagramProps {
  algo: number;
  /** Operator levels 0..1 by operator number - 1. */
  levels: readonly number[];
  feedback: number;
  selected: number;
  onSelect: (op: number) => void;
}

/** Height of one row of operators, and of the output bus below them, in CSS px. */
const ROW = 50;
const BUS = 26;

export function FmDiagram({ algo, levels, feedback, selected, onSelect }: FmDiagramProps) {
  const def = FM_ALGORITHMS[Math.max(0, Math.min(FM_ALGORITHMS.length - 1, Math.round(algo)))]!;
  const layout = fmLayout(def);
  // At least two rows, so choosing a flat algorithm does not collapse the box.
  const rows = Math.max(2, layout.rows);
  const height = rows * ROW + BUS;
  const yOf = (row: number) => height - BUS - row * ROW - ROW / 2;
  const at = new Map(layout.nodes.map((n) => [n.op, n]));
  const carriers = layout.nodes.filter((n) => n.carrier);
  const busY = height - BUS / 2;
  const minX = Math.min(...carriers.map((c) => c.x));
  const maxX = Math.max(...carriers.map((c) => c.x));

  return (
    <div class="agp-fm" style={{ height: `${height}px` }}>
      <svg class="agp-fm__lines" viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" aria-hidden="true">
        {layout.edges.map(([from, to]) => {
          const a = at.get(from)!;
          const b = at.get(to)!;
          return <line key={`${from}-${to}`} class="agp-fm__edge" x1={a.x * 100} y1={yOf(a.row)} x2={b.x * 100} y2={yOf(b.row)} vector-effect="non-scaling-stroke" />;
        })}
        {carriers.map((c) => (
          <line key={`out-${c.op}`} class="agp-fm__edge agp-fm__edge--out" x1={c.x * 100} y1={yOf(0)} x2={c.x * 100} y2={busY} vector-effect="non-scaling-stroke" />
        ))}
        <line class="agp-fm__bus" x1={minX * 100} y1={busY} x2={Math.max(maxX * 100, 92)} y2={busY} vector-effect="non-scaling-stroke" />
      </svg>
      <span class="agp-fm__out" style={{ top: `${busY}px` }} aria-hidden="true">Out</span>
      {layout.nodes.map((n) => {
        const level = Math.max(0, Math.min(1, levels[n.op - 1] ?? 0));
        return (
          <button
            type="button"
            key={n.op}
            class={`agp-fm__op ${n.carrier ? 'agp-fm__op--carrier' : ''}`}
            style={{ left: `${n.x * 100}%`, top: `${yOf(n.row)}px`, '--level': level }}
            aria-pressed={selected === n.op}
            aria-label={`Operator ${n.op}, ${n.carrier ? 'carrier' : 'modulator'}`}
            title={`Operator ${n.op}: ${n.carrier ? 'heard' : 'shapes the tone of the one below'}`}
            onClick={() => onSelect(n.op)}
          >
            <span class="agp-fm__fill" aria-hidden="true" />
            {n.op === 4 && <span class="agp-fm__loop" style={{ opacity: 0.3 + 0.7 * Math.max(0, Math.min(1, feedback)) }} aria-hidden="true" />}
            <span class="agp-fm__num">{n.op}</span>
          </button>
        );
      })}
    </div>
  );
}
