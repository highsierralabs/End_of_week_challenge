// The size strip (plan T18): the horizons of the known holes on one logarithmic line, beside a
// city, the Earth, the Sun and two orbits, with the chosen hole picked out and put in a
// sentence.
//
// The one thing to know before changing anything: the strip itself is a picture for the eye
// (role "img"); everything it says is also in the sentence under it, which is ordinary text.
// The marks of the stellar holes fall within a few pixels of each other, so they are not
// buttons: a hole is chosen with the menu above the strip, or by opening its card. Places along
// the strip are fractions from sizes.ts, set as percentages; no length is computed here.
import { type KnownHole } from '../../data/types';
import { Button, Select } from '../kit';
import { type StripMark, sizeStrip } from './sizes';

/** Which way a label hangs from its mark, so the ones near an end stay inside the strip. */
const alignOf = (x: number): 'start' | 'middle' | 'end' => (x < 0.14 ? 'start' : x > 0.86 ? 'end' : 'middle');

const at = (mark: { readonly x: number }) => ({ left: `${(mark.x * 100).toFixed(3)}%` });

export interface SizeStripProps {
  holes: readonly KnownHole[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Present when the note on how the strip is drawn exists: opens it. */
  onNote?: () => void;
}

export function SizeStrip({ holes, selectedId, onSelect, onNote }: SizeStripProps) {
  if (!holes.length) return null;
  const model = sizeStrip(holes, selectedId);
  const chosen: (StripMark & { readonly selected: boolean }) | undefined = model.holes.find((h) => h.selected);
  return (
    <div class="ct-size">
      <Select
        label="Compare"
        value={selectedId ?? holes[0]!.id}
        onChange={onSelect}
        options={holes.map((h) => ({ value: h.id, label: h.name }))}
      />
      <div
        class="ct-strip"
        role="img"
        aria-label={`The width of each known hole’s horizon on a scale where each tick is ten times the one before, beside ${model.references.map((r) => r.label).join(', ')}.`}
      >
        <div class="ct-strip__axis" />
        {model.decades.map((d) => <i key={d.power} class="ct-strip__decade" style={at(d)} />)}
        {model.holes.filter((h) => !h.selected).map((h) => <i key={h.id} class="ct-strip__hole" style={at(h)} />)}
        {chosen && (
          <>
            <i class="ct-strip__hole ct-strip__hole--chosen" style={at(chosen)} />
            <span class="ct-strip__name" data-align={alignOf(chosen.x)} style={at(chosen)}>{chosen.label}</span>
          </>
        )}
        {model.references.map((r, i) => (
          <span key={r.id} class="ct-strip__ref" data-row={i % 2 === 0 ? '1' : '2'} data-align={alignOf(r.x)} style={at(r)}>
            <i class="ct-strip__stem" />
            <span class="ct-strip__label">{r.label}</span>
          </span>
        ))}
      </div>
      {model.sentence && <p class="ct-text" data-testid="size-sentence">{model.sentence}</p>}
      <p class="ct-fine">
        Each tick is ten times the one before. Every hole is drawn as if it did not spin; spin makes a horizon smaller, down to half.
      </p>
      {onNote && (
        <div class="ct-actions">
          <Button variant="quiet" icon="notes" onClick={onNote}>How the strip is drawn</Button>
        </div>
      )}
    </div>
  );
}
