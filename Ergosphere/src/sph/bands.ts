// How a heavy pass of the fluid (density, forces) is cut into bands of rows and spread over
// frames when one frame's budget does not hold all of it (plan T22). Pure bookkeeping, tested in
// Node; the drawing is the caller's (`gfx.drawTiled(bands, draw, band, 1)`).
//
// The one thing to know before changing anything: a pass keeps the band count it started with
// until it is finished. The count follows the measured cost of the pass, and the cost estimate
// moves between frames; a pass resumed at band k of a different count would skip or repeat rows
// (Rev 2, 2026-12-05, review finding 2: 4 bands became 3 and 1,280 particles kept stale numbers).
import { tileCount } from '../gfx/tiles';

/** A band of a heavy pass is sized to take about this long, so that no draw call comes near the 50 ms limit. */
export const TILE_MS = 10;

/** Bands for a pass expected to take `ms`: about one per TILE_MS, at least one, at most one per row. */
export function tilesOf(ms: number, rows: number): number {
  return tileCount(rows, Math.ceil((Number.isFinite(ms) && ms > 0 ? ms : 0) / TILE_MS));
}

/** One pass in progress: the next band to draw and the count fixed when the pass started (0: not started). */
export interface BandPass {
  band: number;
  bands: number;
}

export function createBandPass(): BandPass {
  return { band: 0, bands: 0 };
}

/**
 * Draw the bands of `pass` that the budget allows, at least one per call when nothing was drawn
 * yet in this frame (`budget.did`). `passMs` sets the band count only when the pass starts; each
 * band is charged `passMs / bands`, or `flatCost` when given. True when the pass is finished.
 */
export function drawBands(pass: BandPass, rows: number, passMs: number, budget: { left: number; did: number }, draw: (band: number, bands: number) => void, flatCost?: number): boolean {
  if (!(pass.bands > 0)) {
    pass.bands = tilesOf(passMs, rows);
    pass.band = 0;
  }
  const cost = flatCost ?? (Number.isFinite(passMs) && passMs > 0 ? passMs / pass.bands : 0);
  while (pass.band < pass.bands) {
    if (budget.did > 0 && budget.left < cost) return false;
    draw(pass.band, pass.bands);
    pass.band++;
    budget.left -= cost;
    budget.did++;
  }
  return true;
}
