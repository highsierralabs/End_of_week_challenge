// The palette swatches: one small chip per visualizer palette, drawn in that palette's own
// colours, chosen like radio buttons (one tab stop, arrow keys move the choice).
//
// Before changing: the chips' colours are the palettes' data (src/viz/palettes.ts), not theme
// colours: a swatch must show what the scene will look like. Everything around them uses tokens.

import { type TargetedKeyboardEvent } from 'preact';
import { useRef } from 'preact/hooks';
import { PALETTES } from '../../viz';

function rgb(c: readonly [number, number, number]): string {
  return `rgb(${Math.round(c[0] * 255)} ${Math.round(c[1] * 255)} ${Math.round(c[2] * 255)})`;
}

export interface PalettePickerProps {
  value: number;
  onChange: (index: number) => void;
  label?: string;
}

export function PalettePicker({ value, onChange, label = 'Scene colours' }: PalettePickerProps) {
  const group = useRef<HTMLDivElement>(null);
  const move = (i: number): void => {
    const n = PALETTES.length;
    const next = ((i % n) + n) % n;
    onChange(next);
    group.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
  };
  const onKeyDown = (e: TargetedKeyboardEvent<HTMLDivElement>): void => {
    const map: Record<string, number> = { ArrowRight: value + 1, ArrowDown: value + 1, ArrowLeft: value - 1, ArrowUp: value - 1, Home: 0, End: PALETTES.length - 1 };
    const to = map[e.key];
    if (to === undefined) return;
    e.preventDefault();
    move(to);
  };
  return (
    <div ref={group} class="ag-swatches" role="radiogroup" aria-label={label} onKeyDown={onKeyDown}>
      {PALETTES.map((p, i) => (
        <button
          key={p.id}
          type="button"
          role="radio"
          class="ag-swatch"
          aria-checked={i === value}
          aria-label={p.label}
          title={p.label}
          tabIndex={i === value ? 0 : -1}
          onClick={() => onChange(i)}
          style={{ '--sw-bg': rgb(p.background), '--sw-a': rgb(p.primary), '--sw-b': rgb(p.secondary), '--sw-c': rgb(p.accent), '--sw-h': rgb(p.horizon) }}
        >
          <span class="ag-swatch__chip" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
