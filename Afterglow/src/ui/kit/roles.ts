// Track-role colours for views: the names a visitor reads, the inline style that gives a subtree a
// role's hue, and the resolved colour values for canvas drawing.
//
// Before changing it: the colours themselves live only in theme.css. This file refers to them by
// token name (`--role-<role>`, `-dim`, `-glow`), so a new role needs a block there first, and the
// pure helpers here must stay free of DOM access so Node tests can import them.

import { TRACK_ROLES, type TrackRole } from '../../contracts';

/** What a visitor reads for each role. Sentence case. */
export const ROLE_LABELS: Readonly<Record<TrackRole, string>> = {
  drums: 'Drums',
  bass: 'Bass',
  chords: 'Chords',
  arp: 'Arp',
  lead: 'Lead',
  pad: 'Pad',
  keys: 'Keys',
  fx: 'FX',
};

/** Colour tones that are not track roles: the global accent and three status tones. */
export const STATUS_TONES = ['accent', 'ok', 'warn', 'danger'] as const;
export type StatusTone = (typeof STATUS_TONES)[number];

/** Anything a control can be coloured by: a track role or a status tone. */
export type Tone = TrackRole | StatusTone;

export function isRole(tone: string): tone is TrackRole {
  return (TRACK_ROLES as readonly string[]).includes(tone);
}

/** The base token name of a tone, without `--`: `role-drums`, `accent`, `warn`. */
export function toneToken(tone: Tone): string {
  return isRole(tone) ? `role-${tone}` : tone;
}

/** The custom properties that make a subtree take a tone's hue. */
export type HueStyle = {
  '--hue': string;
  '--hue-dim': string;
  '--hue-glow': string;
};

/**
 * Inline style that colours a subtree by a track role (or a status tone): every kit control
 * inside it takes that hue. `<div style={roleStyle('bass')}>`. The `data-role` attribute does
 * the same from CSS.
 */
export function roleStyle(tone: Tone): HueStyle {
  const t = toneToken(tone);
  return { '--hue': `var(--${t})`, '--hue-dim': `var(--${t}-dim)`, '--hue-glow': `var(--${t}-glow)` };
}

/** The same style, or an empty object when no tone is given. */
export function toneStyle(tone: Tone | undefined): Partial<HueStyle> {
  return tone ? roleStyle(tone) : {};
}

/** A token's resolved value, for canvas drawing: readToken('--s2') gives '#11101b'. */
export function readToken(name: string, el: Element = document.documentElement): string {
  return getComputedStyle(el).getPropertyValue(name).trim();
}

/** A role's three colours, resolved for canvas drawing. Call after theme.css has loaded. */
export function roleColors(tone: Tone, el: Element = document.documentElement): { base: string; dim: string; glow: string } {
  const t = toneToken(tone);
  const style = getComputedStyle(el);
  const get = (n: string) => style.getPropertyValue(n).trim();
  return { base: get(`--${t}`), dim: get(`--${t}-dim`), glow: get(`--${t}-glow`) };
}
