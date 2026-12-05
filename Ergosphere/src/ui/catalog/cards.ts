// What a card of the catalog shows for a known black hole, worked out from the data alone (plan
// T18): the line under its name, the three values on its face, every measured value behind the
// expander with its status and source, and the full citations. Also the grouping by kind and
// the search by name. Pure: the components only draw what these functions return, and the
// tests check these.
//
// The one thing to know before changing anything: a card never states a number of its own. A
// value is `formatMeasured` of a `Measured` from src/data, a quantity nobody measured is the
// data's own note in the data's own words, and a field added to `KnownHole` shows up here only
// when it is given a label below; the test that counts rows against the data fails until it is.
import { type DataSource, source } from '../../data/sources';
import { type Companion, type DisruptionRecord, type HoleKind, type KnownHole, type Measured, type MeasuredStatus, type MergerComponent } from '../../data/types';
import { type SourceLink, STATUS_LABEL, formatMeasured, hrefOf, linksOf, shortCite } from './measured';

export interface ValueRow {
  /** Unique within the card: the path of the value in the hole's record ("companion.mass"). */
  readonly key: string;
  readonly label: string;
  /** The formatted value, or the data's own words when there is none ("Not measured"). */
  readonly value: string;
  /** Null when there is no value. */
  readonly status: MeasuredStatus | null;
  readonly statusLabel: string | null;
  /** What a careful reader must know, from the data. */
  readonly note: string | null;
  /** Short citation and its address; null when there is no value. */
  readonly cite: string | null;
  readonly href: string | null;
  readonly sourceKey: string | null;
  /** The value itself, for the tests. */
  readonly measured: Measured | null;
}

export interface RowGroup {
  readonly title: string;
  /** One line under the title: what the group describes. */
  readonly about: string | null;
  readonly rows: readonly ValueRow[];
}

export interface Citation {
  readonly key: string;
  /** Authors and year in full. */
  readonly who: string;
  /** Title, then journal or site. */
  readonly what: string;
  readonly links: readonly SourceLink[];
}

export interface HoleCard {
  readonly id: string;
  readonly name: string;
  readonly kind: HoleKind;
  /** One sentence of what it is: the first of the data's blurb. */
  readonly line: string;
  /** The rest of the blurb, or null. */
  readonly more: string | null;
  readonly aka: readonly string[];
  /** Mass, distance and spin, for the card's face. */
  readonly headline: readonly ValueRow[];
  /** Every measured value of the record, grouped. */
  readonly groups: readonly RowGroup[];
  readonly citations: readonly Citation[];
  /** Id of the note that explains how the mass was found. */
  readonly methodNote: string;
}

function rowOf(key: string, label: string, m: Measured): ValueRow {
  const src = source(m.source);
  return {
    key,
    label,
    value: formatMeasured(m),
    status: m.status,
    statusLabel: STATUS_LABEL[m.status],
    note: m.note ?? null,
    cite: shortCite(src),
    href: hrefOf(src),
    sourceKey: m.source,
    measured: m,
  };
}

/**
 * The first clause of the data's note on a missing value, as the value's text: "Not measured",
 * "Not recorded here". The data's words are used so that the card claims no more than the
 * data does: "no measurement was read for this build" must not become "nobody measured it".
 */
export function absentHeadline(note: string | undefined): string {
  const clause = (note ?? '').split(/[.:]/)[0]!.trim();
  return clause.length > 0 && clause.length <= 28 && /^(Not|No)\b/.test(clause) ? clause : 'No value';
}

function absentRow(key: string, label: string, note: string | undefined): ValueRow {
  return { key, label, value: absentHeadline(note), status: null, statusLabel: null, note: note ?? null, cite: null, href: null, sourceKey: null, measured: null };
}

/** A row whose note opens with a second remark from the data: the plain summary before the detail. */
function withNote(row: ValueRow, summary: string | undefined): ValueRow {
  if (!summary) return row;
  return { ...row, note: row.note ? `${summary} ${row.note}` : summary };
}

/**
 * A hole's name as it reads inside a sentence: a name the data writes as a phrase ("The black
 * hole in Omega Centauri") loses its capital, a proper name ("TON 618") is left alone.
 */
export function nameInSentence(name: string): string {
  return /^The\s/.test(name) ? `t${name.slice(1)}` : name;
}

const present = <T,>(x: T | null | undefined): x is T => x !== null && x !== undefined;

function companionRows(c: Companion): ValueRow[] {
  return [
    c.mass && rowOf('companion.mass', 'Mass', c.mass),
    c.radius && rowOf('companion.radius', 'Radius', c.radius),
    c.teff && rowOf('companion.teff', 'Temperature', c.teff),
    c.semiMajorAxis && rowOf('companion.semiMajorAxis', 'Orbit size', c.semiMajorAxis),
    // A period seen from the Earth is stretched by the expansion of the universe; the label says so.
    c.period && rowOf('companion.period', c.periodIsObserved ? 'Orbit period, as seen from the Earth' : 'Orbit period', c.period),
    c.eccentricity && rowOf('companion.eccentricity', 'Eccentricity', c.eccentricity),
  ].filter(present);
}

/** The title of the companion's group: a second black hole (OJ 287) is not called a star. */
export function companionTitle(c: Companion): string {
  return c.kind === 'blackhole' ? 'Its companion black hole' : 'Its companion star';
}

/**
 * The star a tidal disruption tore at, as the fit to the event's light gives it. The polytropic
 * index is not a row: it is a modelling choice with no source, and the data's description of
 * the star already says what it is.
 */
function disruptionRows(d: DisruptionRecord): ValueRow[] {
  return [
    rowOf('disruption.starMass', 'Mass of the star', d.starMass),
    // The label stays short enough not to wrap on a phone; what the number is goes first in its note.
    withNote(rowOf('disruption.beta', 'How close it passed', d.beta), 'The distance at which the star comes apart, divided by its closest approach: above about 1, all of it comes apart.'),
    d.impactParameter && rowOf('disruption.impactParameter', 'How fully it was torn apart', d.impactParameter),
    rowOf('disruption.starRadius', 'Radius of the star', d.starRadius),
    rowOf('disruption.starTeff', 'Temperature of the star', d.starTeff),
  ].filter(present);
}

function componentRows(path: string, which: string, c: MergerComponent): ValueRow[] {
  return [
    rowOf(`${path}.mass`, `Mass of ${which}`, c.mass),
    c.spin ? rowOf(`${path}.spin`, `Spin of ${which}`, c.spin) : absentRow(`${path}.spin`, `Spin of ${which}`, c.spinNote),
  ];
}

const sameValue = (a: Measured, b: Measured): boolean =>
  a.value === b.value && a.plus === b.plus && a.minus === b.minus && a.unit === b.unit && a.source === b.source && a.status === b.status;

const KIND_WORDS: Readonly<Record<HoleKind, { readonly mass: string; readonly spin: string }>> = {
  stellar: { mass: 'Mass', spin: 'Spin' },
  intermediate: { mass: 'Mass', spin: 'Spin' },
  supermassive: { mass: 'Mass', spin: 'Spin' },
  // For a merger the record's own mass and spin are those of the hole that was left.
  merger: { mass: 'Final mass', spin: 'Final spin' },
};

/** Splits the blurb after its first sentence. A full stop inside a number ("5.6 day") is not an end. */
function splitBlurb(blurb: string): { readonly line: string; readonly more: string | null } {
  const end = /\.\s+(?=[A-Z])/.exec(blurb);
  if (!end) return { line: blurb, more: null };
  return { line: blurb.slice(0, end.index + 1), more: blurb.slice(end.index + end[0].length) };
}

/** Everything a card shows for one hole. */
export function holeCard(hole: KnownHole): HoleCard {
  const words = KIND_WORDS[hole.kind];
  const mass = rowOf('mass', words.mass, hole.mass);
  const distance = rowOf('distance', 'Distance', hole.distance);
  const spin = hole.spin ? withNote(rowOf('spin', words.spin, hole.spin), hole.spinNote) : absentRow('spin', words.spin, hole.spinNote);

  const own: ValueRow[] = [
    mass,
    spin,
    distance,
    hole.redshift && rowOf('redshift', 'Redshift', hole.redshift),
    hole.inclination && rowOf('inclination', 'Inclination', hole.inclination),
    hole.accretion && rowOf('accretion', 'Brightness over the Eddington limit', hole.accretion),
  ].filter(present);

  const groups: RowGroup[] = [{ title: hole.kind === 'merger' ? 'The hole that was left' : 'The black hole', about: null, rows: own }];
  if (hole.companion) {
    groups.push({ title: companionTitle(hole.companion), about: hole.companion.description, rows: companionRows(hole.companion) });
  }
  if (hole.disruption) {
    groups.push({ title: 'The star it tore at', about: hole.disruption.description, rows: disruptionRows(hole.disruption) });
  }
  if (hole.merger) {
    const g = hole.merger;
    const shown = own.map((r) => r.measured).filter(present);
    const rows = [
      ...componentRows('merger.primary', 'the first hole', g.primary),
      ...componentRows('merger.secondary', g.secondary.kind === 'neutron-star' ? 'the neutron star' : 'the second hole', g.secondary),
      rowOf('merger.effectiveSpin', 'Effective spin of the pair', g.effectiveSpin),
      rowOf('merger.remnant.mass', 'Final mass', g.remnant.mass),
      rowOf('merger.remnant.spin', 'Final spin', g.remnant.spin),
      g.radiatedEnergy && rowOf('merger.radiatedEnergy', 'Energy sent out as waves', g.radiatedEnergy),
      g.peakLuminosity && rowOf('merger.peakLuminosity', 'Peak power of the waves', g.peakLuminosity),
      g.peakStrain && rowOf('merger.peakStrain', 'Peak strain at the detectors', g.peakStrain),
      rowOf('merger.redshift', 'Redshift', g.redshift),
      // A value already shown above, digit for digit and from the same source, is not repeated.
    ].filter(present).filter((r) => !r.measured || !shown.some((s) => sameValue(s, r.measured!)));
    groups.push({ title: 'The merger', about: 'The two holes before they merged, and what the waves carried.', rows });
  }

  const keys: string[] = [];
  for (const g of groups) for (const r of g.rows) if (r.sourceKey && !keys.includes(r.sourceKey)) keys.push(r.sourceKey);
  const citations = keys.map((key): Citation => {
    const s: DataSource = source(key);
    return { key, who: `${s.authors} ${s.year}`, what: `${s.title}. ${s.where}.`, links: linksOf(s) };
  });

  const { line, more } = splitBlurb(hole.blurb);
  return { id: hole.id, name: hole.name, kind: hole.kind, line, more, aka: hole.aka, headline: [mass, distance, spin], groups, citations, methodNote: `data-${hole.method}` };
}

export interface HoleGroup {
  readonly kind: HoleKind;
  readonly title: string;
  readonly about: string;
  readonly holes: readonly KnownHole[];
}

const GROUPS: readonly { readonly kind: HoleKind; readonly title: string; readonly about: string }[] = [
  { kind: 'stellar', title: 'Stellar black holes', about: 'Left behind by massive stars.' },
  { kind: 'intermediate', title: 'Intermediate-mass black holes', about: 'Between the stellar ones and the giants.' },
  { kind: 'supermassive', title: 'Supermassive black holes', about: 'The giants at the centres of galaxies.' },
  { kind: 'merger', title: 'Mergers', about: 'Pairs of holes heard merging, through their gravitational waves.' },
];

/** Letters and digits only, lower case: "Cygnus X-1" and "cygnus x1" then agree. */
const plain = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

/** The words of a search, each reduced to letters and digits. Empty for a blank search. */
export function searchWords(query: string): string[] {
  return query.trim().split(/\s+/).map(plain).filter(Boolean);
}

/** True when every word of the search is found in one of the given names. A blank search matches everything. */
export function matchesNames(names: readonly string[], query: string): boolean {
  const words = searchWords(query);
  if (!words.length) return true;
  const hay = names.map(plain).join(' ');
  return words.every((w) => hay.includes(w));
}

/** The holes whose name, or another name they go by, matches the search, grouped by kind in a fixed order. */
export function groupHoles(holes: readonly KnownHole[], query = ''): HoleGroup[] {
  const hits = holes.filter((h) => matchesNames([h.name, ...h.aka], query));
  return GROUPS.map((g) => ({ ...g, holes: hits.filter((h) => h.kind === g.kind) })).filter((g) => g.holes.length > 0);
}
