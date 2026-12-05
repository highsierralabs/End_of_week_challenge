// The size strip of the catalog (plan T18): how wide each known hole's horizon is, placed on a
// logarithmic scale beside lengths a visitor knows, and the sentence that compares the chosen
// hole with the nearest of them. Pure; the component only draws what `sizeStrip` returns.
//
// The one thing to know before changing anything: every width here is for a hole that does not
// spin, 4 G M / c^2 across, because most of the catalog's spins are not measured and a strip
// that mixed measured and guessed spins would compare unlike things. A spinning hole's horizon
// is smaller, down to half. The strip and the note 'catalog-sizes' (src/ui/notes/notes.ts) both
// say so; change one and change the other. The familiar lengths come from the data and the unit
// contract, except the city, which is a round figure and is labelled as one.
import { AU_M, R_SUN_M, SIM_LENGTH_M } from '../../contracts/units';
import { planet } from '../../data/solarsystem';
import { type KnownHole, inSimUnits } from '../../data/types';
import { horizonRadius } from '../../physics/kerr/radii';
import { nameInSentence } from './cards';

/** Width of the stand-in for a large city, in km. A round figure for scale, not a measurement. */
export const CITY_KM = 30;

export interface SizeReference {
  readonly id: string;
  /** Short label under the strip. */
  readonly label: string;
  /** How it reads inside a sentence: "the Sun", "a large city". */
  readonly phrase: string;
  /** Width in km: a diameter. */
  readonly km: number;
}

const AU_KM = AU_M / 1e3;

/** The lengths a horizon is held against, smallest first. Widths: twice a radius, or twice an orbit's semi-major axis. */
export function sizeReferences(): SizeReference[] {
  return [
    { id: 'city', label: 'City', phrase: 'a large city', km: CITY_KM },
    // Mean radius from JPL's physical parameters, through the data.
    { id: 'earth', label: 'Earth', phrase: 'the Earth', km: 2 * planet('earth').meanRadius.value },
    // IAU 2015 Resolution B3 nominal solar radius, from the unit contract.
    { id: 'sun', label: 'Sun', phrase: 'the Sun', km: (2 * R_SUN_M) / 1e3 },
    // Semi-major axes at J2000 from JPL's approximate elements, through the data.
    { id: 'mercury-orbit', label: 'Mercury’s orbit', phrase: 'Mercury’s orbit', km: 2 * planet('mercury').elements.a.at * AU_KM },
    { id: 'neptune-orbit', label: 'Neptune’s orbit', phrase: 'Neptune’s orbit', km: 2 * planet('neptune').elements.a.at * AU_KM },
  ];
}

/** Width of the horizon of a hole of this mass that does not spin, in km: twice the horizon radius of plan T02. */
export function horizonWidthKm(hole: KnownHole): number {
  const mass = inSimUnits(hole.mass);
  return (2 * horizonRadius({ mass, a: 0 }) * SIM_LENGTH_M) / 1e3;
}

/** The same width at the spin the data gives, or null when the data gives none. */
export function spunWidthKm(hole: KnownHole): number | null {
  if (!hole.spin) return null;
  const mass = inSimUnits(hole.mass);
  const chi = Math.min(1, Math.max(0, hole.spin.value));
  return (2 * horizonRadius({ mass, a: chi * mass }) * SIM_LENGTH_M) / 1e3;
}

/** One more sentence for a hole whose spin the data gives: how wide its horizon is with that spin. */
export function spunSentence(hole: KnownHole): string | null {
  const km = spunWidthKm(hole);
  if (km === null || !hole.spin) return null;
  // A lower limit on the spin is an upper limit on the width.
  return hole.spin.status === 'lower-limit'
    ? `With a spin of at least ${hole.spin.value}, it is at most about ${aboutKm(km)} across.`
    : `With its spin of ${hole.spin.value}, it is about ${aboutKm(km)} across.`;
}

function grouped(x: number): string {
  return String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** A length in km to two digits, in words a visitor reads at a glance: "53 km", "13,000 km", "25 million km". */
export function aboutKm(km: number): string {
  if (!Number.isFinite(km) || km <= 0) return 'no length';
  const two = (x: number): number => Number(x.toPrecision(2));
  if (km < 999.5e3) return `${grouped(two(km))} km`;
  if (km < 999.5e6) return `${two(km / 1e6)} million km`;
  if (km < 999.5e9) return `${two(km / 1e9)} billion km`;
  return `${grouped(two(km / 1e12))} trillion km`;
}

/** "about 18 times the width of the Sun", against the widest reference that is not wider than `km`. */
export function comparison(km: number, references: readonly SizeReference[]): string {
  const smaller = references.filter((r) => r.km <= km);
  const ref = smaller[smaller.length - 1] ?? references[0];
  if (!ref) return '';
  const ratio = km / ref.km;
  if (ratio < 0.95) return `about ${Number((ratio * 100).toPrecision(2))} percent of the width of ${ref.phrase}`;
  if (ratio < 1.15) return `about the width of ${ref.phrase}`;
  return `about ${grouped(Number(ratio.toPrecision(2)))} times the width of ${ref.phrase}`;
}

export interface StripMark {
  readonly id: string;
  readonly label: string;
  readonly km: number;
  /** Place along the strip, 0 at the left end to 1 at the right. */
  readonly x: number;
}

export interface StripModel {
  /** The ends of the strip, as powers of ten of km. */
  readonly lo: number;
  readonly hi: number;
  /** Where each whole power of ten falls. */
  readonly decades: readonly { readonly power: number; readonly x: number }[];
  readonly references: readonly StripMark[];
  readonly holes: readonly (StripMark & { readonly selected: boolean })[];
  /** The chosen hole in one sentence, or null when none is chosen. */
  readonly sentence: string | null;
}

/** Room left beyond the smallest and largest mark, in powers of ten. */
const PAD_DECADES = 0.4;

/** The strip for these holes, with `selectedId` picked out. */
export function sizeStrip(holes: readonly KnownHole[], selectedId: string | null): StripModel {
  const refs = sizeReferences();
  const widths = holes.map((h) => ({ hole: h, km: horizonWidthKm(h) }));
  const logs = [...refs.map((r) => r.km), ...widths.map((w) => w.km)].map((km) => Math.log10(km));
  const lo = Math.min(...logs) - PAD_DECADES;
  const hi = Math.max(...logs) + PAD_DECADES;
  const place = (km: number): number => (Math.log10(km) - lo) / (hi - lo);
  const decades: { power: number; x: number }[] = [];
  for (let p = Math.ceil(lo); p <= Math.floor(hi); p++) decades.push({ power: p, x: (p - lo) / (hi - lo) });
  const chosen = widths.find((w) => w.hole.id === selectedId) ?? null;
  return {
    lo,
    hi,
    decades,
    references: refs.map((r) => ({ id: r.id, label: r.label, km: r.km, x: place(r.km) })),
    holes: widths.map((w) => ({ id: w.hole.id, label: w.hole.name, km: w.km, x: place(w.km), selected: w.hole.id === selectedId })),
    sentence: chosen
      ? [`Without spin, the horizon of ${nameInSentence(chosen.hole.name)} is about ${aboutKm(chosen.km)} across: ${comparison(chosen.km, refs)}.`, spunSentence(chosen.hole)].filter(Boolean).join(' ')
      : null,
  };
}

/**
 * The known hole the open scene shows, for the strip to compare first (visitor QA 3: it compared
 * the first hole of the table, Sagittarius A*, while TON 618 was open): the heaviest black hole in
 * the snapshot whose id is a known hole's (a catalog scene names its hole by the table's id). Null
 * when the scene shows none of them.
 */
export function openKnownHole(holes: readonly { readonly id: string }[], meta: readonly { readonly id: string; readonly kind: string }[] | null | undefined, massOf: (index: number) => number): string | null {
  if (!meta) return null;
  const known = new Set(holes.map((h) => h.id));
  let best: string | null = null;
  let bestMass = -Infinity;
  meta.forEach((m, i) => {
    if (m.kind !== 'blackhole' || !known.has(m.id)) return;
    const mass = massOf(i);
    if (best === null || mass > bestMass) {
      best = m.id;
      bestMass = mass;
    }
  });
  return best;
}