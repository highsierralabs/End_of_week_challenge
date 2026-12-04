// Contract: how a controllable number is described. Instruments, the effects rack and the mixer
// each publish a table of these; the panels are drawn from the tables, presets are records keyed
// by `id`, and a missing key means the default. Frozen (see music.ts).

export type ParamCurve = 'lin' | 'exp' | 'int' | 'bool' | 'enum';
export type ParamUnit = '' | 'Hz' | 'ms' | 's' | 'dB' | '%' | 'st' | 'ct' | 'x' | 'steps';

export interface ParamSpec {
  /** Stable key, dotted by group: "filter.cutoff", "kick.decay", "delay.feedback". */
  readonly id: string;
  /** Short label for the control, 12 characters or fewer. */
  readonly label: string;
  /** Panel the control is drawn in: "Oscillators", "Filter", "Kick". Order of first appearance is panel order. */
  readonly group: string;
  readonly min: number;
  readonly max: number;
  readonly def: number;
  /** lin and exp are continuous (exp needs min > 0); int steps by 1; bool is 0 or 1; enum indexes `options`. */
  readonly curve: ParamCurve;
  readonly unit?: ParamUnit;
  /** Names for an enum's values; max = options.length - 1. */
  readonly options?: readonly string[];
  /** One sentence for a tooltip. */
  readonly hint?: string;
}

/** Value to knob position 0..1. */
export function toNorm(spec: ParamSpec, value: number): number {
  const v = Math.min(spec.max, Math.max(spec.min, value));
  if (spec.max === spec.min) return 0;
  if (spec.curve === 'exp') return Math.log(v / spec.min) / Math.log(spec.max / spec.min);
  return (v - spec.min) / (spec.max - spec.min);
}

/** Knob position 0..1 to value; stepped curves are rounded. */
export function fromNorm(spec: ParamSpec, norm: number): number {
  const n = Math.min(1, Math.max(0, norm));
  if (spec.curve === 'exp') return spec.min * Math.pow(spec.max / spec.min, n);
  const v = spec.min + n * (spec.max - spec.min);
  return spec.curve === 'lin' ? v : Math.round(v);
}

/** Clamp, and round the stepped curves. NaN becomes the default. */
export function clampParam(spec: ParamSpec, value: number): number {
  if (!Number.isFinite(value)) return spec.def;
  const v = Math.min(spec.max, Math.max(spec.min, value));
  return spec.curve === 'lin' || spec.curve === 'exp' ? v : Math.round(v);
}

/** The value of a parameter in a record, or its default. */
export function paramValue(spec: ParamSpec, values: Readonly<Record<string, number>> | undefined): number {
  const v = values?.[spec.id];
  return v === undefined ? spec.def : clampParam(spec, v);
}

/** Text for a readout: "440 Hz", "-6.0 dB", "Saw". */
export function formatParam(spec: ParamSpec, value: number): string {
  if (spec.curve === 'enum') return spec.options?.[Math.round(value)] ?? String(Math.round(value));
  if (spec.curve === 'bool') return value >= 0.5 ? 'On' : 'Off';
  const abs = Math.abs(value);
  const digits = spec.curve === 'int' ? 0 : abs >= 100 ? 0 : abs >= 10 ? 1 : 2;
  const text = value.toFixed(digits);
  return spec.unit ? `${text} ${spec.unit}` : text;
}

/**
 * The mixer strip of one track. Its parameter ids are "mix.<field>", so a strip is set through
 * the same fast path as an instrument parameter: setParam(trackId, 'mix.gain', -6).
 */
export const MIX_PARAMS: readonly ParamSpec[] = [
  { id: 'mix.gain', label: 'Level', group: 'Strip', min: -60, max: 6, def: -6, curve: 'lin', unit: 'dB', hint: 'Track level. -60 dB is silence.' },
  { id: 'mix.pan', label: 'Pan', group: 'Strip', min: -1, max: 1, def: 0, curve: 'lin', hint: 'Left to right.' },
  { id: 'mix.mute', label: 'Mute', group: 'Strip', min: 0, max: 1, def: 0, curve: 'bool' },
  { id: 'mix.solo', label: 'Solo', group: 'Strip', min: 0, max: 1, def: 0, curve: 'bool' },
  { id: 'mix.lowCut', label: 'Low cut', group: 'Strip', min: 20, max: 1000, def: 20, curve: 'exp', unit: 'Hz', hint: 'Removes lows below this frequency.' },
  { id: 'mix.chorus', label: 'Chorus', group: 'Sends', min: 0, max: 1, def: 0, curve: 'lin', hint: 'Send to the chorus.' },
  { id: 'mix.delay', label: 'Delay', group: 'Sends', min: 0, max: 1, def: 0, curve: 'lin', hint: 'Send to the tape delay.' },
  { id: 'mix.reverb', label: 'Reverb', group: 'Sends', min: 0, max: 1, def: 0, curve: 'lin', hint: 'Send to the reverb.' },
  { id: 'mix.duck', label: 'Pump', group: 'Sends', min: 0, max: 1, def: 0, curve: 'lin', hint: 'How far the kick pushes this track down.' },
];

/**
 * Effects parameters the engine owns itself. They live in Song.fx beside the rack's own
 * (FxRack.params); the rack ignores ids it does not know.
 */
export const ENGINE_FX_PARAMS: readonly ParamSpec[] = [
  { id: 'duck.release', label: 'Pump time', group: 'Pump', min: 0.25, max: 2, def: 1, curve: 'lin', unit: 'x', hint: 'How long the pump takes to recover, in beats.' },
  { id: 'duck.depth', label: 'Pump depth', group: 'Pump', min: 0, max: 1, def: 0.8, curve: 'lin', hint: 'How far a full pump pushes a track down.' },
];
