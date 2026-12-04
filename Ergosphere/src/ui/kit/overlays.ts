// The fixed look of the science overlays: one colour and one dash pattern each (plan T12). The
// overlay render layer (T16) draws with these; the editor (T15) shows them as swatches. No DOM.
//
// The one thing to know before changing anything: the colours are also tokens in theme.css
// (--ov-*), and tests/ui/kit/theme.test.ts fails when the two disagree. The colours are six of
// the eight of Okabe and Ito's "Color Universal Design" palette (M. Okabe and K. Ito, 2008,
// "Color Universal Design: how to make figures and presentations that are friendly to
// colorblind people"), which was chosen to be told apart with any colour vision deficiency,
// plus a neutral. The dash patterns are a second cue that needs no colour vision at all: no two
// are alike, so do not make two alike.
import { type OverlaySettings } from '../../contracts/scene';

/** The overlays that are lines with a meaning; trails, labels, the grid and the spin axis are not. */
export type OverlayKey = Extract<keyof OverlaySettings, 'horizon' | 'ergosphere' | 'photonOrbit' | 'isco' | 'tidalRadius' | 'orbitPaths'> | 'alert';

export interface OverlayStyle {
  /** What a visitor reads beside the switch. */
  readonly label: string;
  /** sRGB, as '#rrggbb'. */
  readonly colour: string;
  /** The same colour as sRGB components from 0 to 1 (not linear light: convert before shading). */
  readonly rgb: readonly [number, number, number];
  /** Lengths of dash, gap, dash, gap... in CSS pixels at a line width of 1.5; empty is solid. */
  readonly dash: readonly number[];
  /** The CSS token holding the colour. */
  readonly token: string;
}

function style(label: string, colour: string, dash: readonly number[], token: string): OverlayStyle {
  const n = Number.parseInt(colour.slice(1), 16);
  return { label, colour, rgb: [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255], dash, token };
}

export const OVERLAY_STYLES: Readonly<Record<OverlayKey, OverlayStyle>> = {
  horizon: style('Event horizon', '#cc79a7', [], '--ov-horizon'),
  ergosphere: style('Ergosphere', '#56b4e9', [7, 4], '--ov-ergosphere'),
  photonOrbit: style('Photon orbit', '#f0e442', [2, 4], '--ov-photon-orbit'),
  isco: style('Innermost stable orbit', '#009e73', [14, 4], '--ov-isco'),
  tidalRadius: style('Tidal radius', '#e69f00', [9, 3, 2, 3], '--ov-tidal-radius'),
  orbitPaths: style('Orbit paths', '#d9dce3', [12, 3, 2, 3, 2, 3], '--ov-orbit-paths'),
  /** A tidal radius that lies inside the horizon: the star is swallowed whole. Short even dashes. */
  alert: style('Tidal radius inside the horizon', '#d55e00', [4, 2], '--ov-alert'),
};

export const OVERLAY_KEYS = Object.keys(OVERLAY_STYLES) as readonly OverlayKey[];
