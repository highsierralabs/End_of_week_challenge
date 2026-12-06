// Number formatting for the evidence pages (plan T08). Pure.

const SUP: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵',
  '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻',
};

/** An integer as superscript characters: 12 -> "12" in raised type. */
export function superscript(n: number): string {
  return String(n).replace(/./g, (ch) => SUP[ch] ?? ch);
}

/** x to this many significant digits, without an exponent when the number is of everyday size. */
export function sig(x: number, digits = 3): string {
  if (!Number.isFinite(x)) return 'n/a';
  if (x === 0) return '0';
  const a = Math.abs(x);
  if (a >= 1e6 || a < 1e-3) return sci(x, digits);
  const text = x.toPrecision(digits);
  return text.includes('e') ? String(Number(text)) : text;
}

/** Scientific notation: 2.59 x 10^-3 with raised digits. */
export function sci(x: number, digits = 3): string {
  if (!Number.isFinite(x)) return 'n/a';
  if (x === 0) return '0';
  const [mantissa, exponent] = x.toExponential(digits - 1).split('e') as [string, string];
  return Number(exponent) === 0 ? mantissa : `${mantissa} × 10${superscript(Number(exponent))}`;
}

/** 2.59 +- 0.19 x 10^-3: a value and its error written over one power of ten. */
export function withError(value: number, error: number, digits = 2): string {
  const exponent = Math.floor(Math.log10(Math.abs(value)));
  const scale = 10 ** exponent;
  const text = `${(value / scale).toFixed(digits)} ± ${(error / scale).toFixed(digits)}`;
  return exponent === 0 ? text : `(${text}) × 10${superscript(exponent)}`;
}

/** A signed number with a real minus sign: +0.05, -0.12. */
export function signed(x: number, digits = 2): string {
  if (!Number.isFinite(x)) return 'n/a';
  const text = Math.abs(x).toFixed(digits);
  return `${x < 0 ? '−' : '+'}${text}`;
}

/** A relative difference as a signed percentage: ratio 1.074 -> "+7.4 %". */
export function percentDifference(ratio: number, digits = 1): string {
  return `${signed((ratio - 1) * 100, digits)} %`;
}

/** A plain minus sign instead of the hyphen, for negative numbers in text and tables. */
export function minus(x: number, digits = 3): string {
  const text = sig(x, digits);
  return text.startsWith('-') ? `−${text.slice(1)}` : text;
}

/** A count with thin grouping: 6 230 000. */
export function count(x: number): string {
  return Math.round(x).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function millions(x: number, digits = 2): string {
  return `${(x / 1e6).toFixed(digits)} million`;
}
