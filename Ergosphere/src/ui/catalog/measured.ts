// How a measured value of the data (src/data) becomes the text a visitor reads: the number with
// its uncertainty and its unit in words, the words for its status, and the short name and web
// address of its source (plan T18).
//
// The one thing to know before changing anything: nothing here may change a number. A value is
// only divided by a power of ten that the words then give back ("million", "x 10^56"), and
// padded with zeros to the decimals of its own uncertainty, as its paper prints it. The card
// never states a number of its own: every digit a visitor sees in the catalog went through
// `formatMeasured`, and tests/ui/catalog compares the two.
import { type DataSource } from '../../data/sources';
import { type DataUnit, type Measured, type MeasuredStatus } from '../../data/types';

const MINUS = '−';
const PLUS_MINUS = '±';
const TIMES = '×';
const SUPERSCRIPTS = '⁰¹²³⁴⁵⁶⁷⁸⁹';

/** What a visitor reads after the number, for each unit of the data. */
const UNIT_WORDS: Readonly<Record<DataUnit, string>> = {
  '1': '',
  msun: 'solar masses',
  rsun: 'solar radii',
  K: 'K',
  pc: 'parsecs',
  kpc: 'thousand parsecs',
  Mpc: 'million parsecs',
  Gpc: 'billion parsecs',
  au: 'au',
  km: 'km',
  arcsec: 'arcseconds',
  deg: 'degrees',
  d: 'days',
  yr: 'years',
  'epoch-yr': '',
  'km3/s2': 'km³/s²',
  'erg/s': 'erg/s',
};

/** Float noise from a division by a power of ten is far below twelve digits; the data has at most nine. */
const tidy = (x: number): number => Number(x.toPrecision(12));

/** Digits after the decimal point in the shortest way to write `x`. */
function decimalsOf(x: number): number {
  const s = String(tidy(Math.abs(x)));
  if (s.includes('e')) {
    const [mantissa, exponent] = s.split('e') as [string, string];
    const own = mantissa.includes('.') ? mantissa.length - mantissa.indexOf('.') - 1 : 0;
    return Math.max(0, own - Number(exponent));
  }
  return s.includes('.') ? s.length - s.indexOf('.') - 1 : 0;
}

/** `x` with exactly `decimals` digits after the point; whole numbers of five digits or more are grouped in threes. */
function fixed(x: number, decimals: number): string {
  const body = tidy(Math.abs(x)).toFixed(Math.min(decimals, 12));
  const grouped = decimals === 0 && body.length >= 5 ? body.replace(/\B(?=(\d{3})+$)/g, ',') : body;
  return x < 0 ? `${MINUS}${grouped}` : grouped;
}

function superscript(exponent: number): string {
  let out = exponent < 0 ? '⁻' : '';
  for (const ch of String(Math.abs(exponent))) out += SUPERSCRIPTS[Number(ch)];
  return out;
}

interface Scale {
  /** What the value and its uncertainties are divided by. */
  readonly by: number;
  /** A word before the unit ("million"), or empty. */
  readonly word: string;
  /** A power of ten after the number, or null. */
  readonly exponent: number | null;
}

/** Large masses are counted in millions or billions of Suns; other very large or small values get a power of ten. */
function scaleOf(m: Measured): Scale {
  const size = Math.abs(m.value);
  if (m.unit === 'msun') {
    if (size >= 1e9) return { by: 1e9, word: 'billion', exponent: null };
    if (size >= 1e6) return { by: 1e6, word: 'million', exponent: null };
    return { by: 1, word: '', exponent: null };
  }
  if (size !== 0 && (size >= 1e6 || size < 1e-3)) {
    const exponent = Math.floor(Math.log10(size));
    return { by: 10 ** exponent, word: '', exponent };
  }
  return { by: 1, word: '', exponent: null };
}

/**
 * A measured value as text: "4.297 ± 0.012 million solar masses", "16.8 (+0.8, −0.7) million
 * parsecs", "at least 0.9985", "(3.6 ± 0.4) × 10⁵⁶ erg/s". A two-sided uncertainty is written
 * upper first, as papers do. A lower limit says "at least".
 */
export function formatMeasured(m: Measured): string {
  const scale = scaleOf(m);
  const value = m.value / scale.by;
  const plus = m.plus === undefined ? undefined : m.plus / scale.by;
  const minus = m.minus === undefined ? undefined : m.minus / scale.by;
  // The value is padded to the decimals of its uncertainty, so 32.70 ± 0.82 reads as printed.
  const decimals = Math.max(decimalsOf(value), plus === undefined ? 0 : decimalsOf(plus), minus === undefined ? 0 : decimalsOf(minus));
  let number = fixed(value, decimals);
  let spread = '';
  if (plus !== undefined && minus !== undefined) {
    spread = plus === minus ? ` ${PLUS_MINUS} ${fixed(plus, decimals)}` : ` (+${fixed(plus, decimals)}, ${MINUS}${fixed(minus, decimals)})`;
  } else if (plus !== undefined) spread = ` (+${fixed(plus, decimals)})`;
  else if (minus !== undefined) spread = ` (${MINUS}${fixed(minus, decimals)})`;
  number += spread;
  if (scale.exponent !== null) number = `${spread ? `(${number})` : number} ${TIMES} 10${superscript(scale.exponent)}`;
  const words = [scale.word, UNIT_WORDS[m.unit]].filter(Boolean).join(' ');
  const text = words ? `${number} ${words}` : number;
  return m.status === 'lower-limit' ? `at least ${text}` : text;
}

/** The status of a value in a visitor's words. */
export const STATUS_LABEL: Readonly<Record<MeasuredStatus, string>> = {
  measured: 'measured',
  'model-dependent': 'model-dependent',
  'lower-limit': 'lower limit',
  assumed: 'assumed',
  unverified: 'unverified',
};

/** One sentence for each status, after the definitions in src/data/types.ts. */
export const STATUS_MEANING: Readonly<Record<MeasuredStatus, string>> = {
  measured: 'Read off the sky, with a stated uncertainty.',
  'model-dependent': 'Follows from a measurement only through a model, which the note names.',
  'lower-limit': 'The true value is at least this.',
  assumed: 'Chosen by the source or by this build, not measured.',
  unverified: 'Not yet checked against its source.',
};

export interface SourceLink {
  /** "DOI", "arXiv" or "Web page". */
  readonly label: string;
  readonly href: string;
}

/** Every address a source gives, the journal's first. A note's `Source` and a data source both fit. */
export function linksOf(source: { readonly doi?: string; readonly arxiv?: string; readonly url?: string }): SourceLink[] {
  const out: SourceLink[] = [];
  if (source.doi) out.push({ label: 'DOI', href: `https://doi.org/${source.doi}` });
  if (source.arxiv) out.push({ label: 'arXiv', href: `https://arxiv.org/abs/${source.arxiv}` });
  if (source.url) out.push({ label: 'Web page', href: source.url });
  return out;
}

/** The one address a citation beside a value links to: the DOI, else arXiv, else the page. */
export function hrefOf(source: { readonly doi?: string; readonly arxiv?: string; readonly url?: string }): string | null {
  return linksOf(source)[0]?.href ?? null;
}

const INITIALS = /^(?:[A-Z]\.[-\s]?)+$/;
/** A collaboration's name longer than this gives way to the first author in its brackets. */
const LONG_NAME = 40;

/** "Miller-Jones et al." from "Miller-Jones, J. C. A., Bahramian, A., et al."; null when the text names no person. */
function people(names: string): string | null {
  const parts = names.split(/,\s*/).filter(Boolean);
  if (!parts.some((p) => INITIALS.test(p))) return null;
  const surnames = parts.filter((p) => !INITIALS.test(p) && !/^et al\.?$/.test(p));
  if (!surnames.length) return null;
  const more = /et al/.test(names) || surnames.length > 2;
  return more || surnames.length === 1 ? `${surnames[0]}${more ? ' et al.' : ''}` : `${surnames[0]} and ${surnames[1]}`;
}

/**
 * A source's authors and year as a citation short enough to sit beside a value: "GRAVITY
 * Collaboration 2022", "Miller-Jones et al. 2021", "Ramirez and Allende Prieto 2011". The
 * bibliography writes people as "Surname, I. N." and puts the people behind a collaboration in
 * brackets after its name. A very long collaboration name is cited by its first author, as
 * the field does: "Abbott et al. 2016" for the LIGO and Virgo collaborations.
 */
export function shortCite(source: Pick<DataSource, 'authors' | 'year'>): string {
  const bracket = source.authors.indexOf(' (');
  const names = (bracket > 0 ? source.authors.slice(0, bracket) : source.authors).trim();
  const inBrackets = bracket > 0 ? source.authors.slice(bracket + 2).replace(/\)\s*$/, '') : '';
  const who = people(names) ?? (names.length > LONG_NAME ? people(inBrackets) : null) ?? names;
  return `${who} ${source.year}`;
}
