// Cloth woven double width, opened out. On the loom it is two layers, one above the other, joined
// by the weft at one selvedge only. Off the loom the bottom layer turns over at that edge and the
// cloth lies flat at twice the width of the loom: the bottom layer's ends, in reverse order, beside
// the top layer's, and seen from its other side, so over and under are exchanged for it.

import { type Draft, liftMasks, maskOf } from './draft';
import { type HangReport } from './fabric';

/** The opened-out cloth as a single-layer draft (a liftplan), or null if this is not double width. */
export function unfoldDoubleWidth(d: Draft, report: HangReport): Draft | null {
  const v = report.verdict;
  if (v.kind !== 'two' || (v.joined !== 'left' && v.joined !== 'right')) return null;
  const [top, bottom] = v.layers;
  if (!top || !bottom) return null;
  // Each layer's ends must be on shafts of their own, so its lifts can be told apart.
  const topShafts = maskOf([...new Set(top.ends.map((e) => d.threading[e]!))]);
  const botShafts = maskOf([...new Set(bottom.ends.map((e) => d.threading[e]!))]);
  if (topShafts & botShafts) return null;
  const order = v.joined === 'left' ? [...[...bottom.ends].reverse(), ...top.ends] : [...top.ends, ...[...bottom.ends].reverse()];
  const masks = liftMasks(d);
  const n = Math.min(top.picks.length, bottom.picks.length);
  const liftplan: number[][] = [];
  const weft: number[] = [];
  for (let k = 0; k < n; k++) {
    const t = top.picks[k]!, b = bottom.picks[k]!;
    // Top layer as it lies; bottom layer turned over: its ends that were down now lie on top.
    const m = ((masks[t]! & topShafts) | (~masks[b]! & botShafts)) >>> 0;
    const lift: number[] = [];
    for (let s = 0; s < 32; s++) if (m & (1 << s)) lift.push(s);
    liftplan.push(lift);
    weft.push(d.weft[t]!);
  }
  return {
    ...structuredClone(d),
    name: `${d.name}, opened out`,
    treadles: 0, tieup: [], treadling: [], liftplan,
    threading: order.map((e) => d.threading[e]!),
    warp: order.map((e) => d.warp[e]!),
    weft,
    // Each layer had half the ends and half the picks of the cloth on the loom.
    epc: d.epc / 2,
    ppc: d.ppc / 2,
  };
}
