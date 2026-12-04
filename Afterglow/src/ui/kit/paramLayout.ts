// How a ParamSpec table becomes panels of controls: which control draws each parameter, and the
// groups in panel order. Pure, so Node tests cover it; ParamGroup.tsx draws what this decides.
//
// Before changing it: instrument panels (T16) and presets depend on group order being the order
// of first appearance in the table (params.ts says so), so never sort the groups.

import { type ParamSpec } from '../../contracts';

export type ParamControl = 'knob' | 'toggle' | 'segmented' | 'select';

/** Enums with at most this many options, and short names, become a segmented control. */
export const SEGMENTED_MAX_OPTIONS = 4;
export const SEGMENTED_MAX_CHARS = 18;

/** The control that draws a parameter. */
export function controlFor(spec: ParamSpec): ParamControl {
  if (spec.curve === 'bool') return 'toggle';
  if (spec.curve === 'enum') {
    const options = spec.options ?? [];
    const chars = options.reduce((n, o) => n + o.length, 0);
    return options.length > 0 && options.length <= SEGMENTED_MAX_OPTIONS && chars <= SEGMENTED_MAX_CHARS ? 'segmented' : 'select';
  }
  return 'knob';
}

export interface ParamGroupSpec {
  group: string;
  specs: ParamSpec[];
}

/** The table split into its groups, in order of first appearance; specs keep their order. */
export function groupParams(specs: readonly ParamSpec[]): ParamGroupSpec[] {
  const out: ParamGroupSpec[] = [];
  const byName = new Map<string, ParamGroupSpec>();
  for (const spec of specs) {
    let g = byName.get(spec.group);
    if (!g) {
      g = { group: spec.group, specs: [] };
      byName.set(spec.group, g);
      out.push(g);
    }
    g.specs.push(spec);
  }
  return out;
}

/**
 * The accessible name of a control in a group: "Filter" + "Cutoff" gives "Filter cutoff". A
 * label that starts with an abbreviation ("LFO rate") keeps its capitals.
 */
export function controlName(prefix: string, label: string): string {
  const l = /^[A-Z][a-z]/.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label;
  return prefix ? `${prefix} ${l}` : label;
}
