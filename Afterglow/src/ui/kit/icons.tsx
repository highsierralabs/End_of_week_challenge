// The studio's icon set: original line icons drawn for Afterglow on a 24-unit grid in one style
// (1.75 stroke, round caps and joins). Transport glyphs and small dots are filled with the same
// colour so they hold their weight at 16 px.
//
// Before changing it: icons are decoration, always aria-hidden; the button that holds one
// carries the accessible name. Keep new icons on the same grid and stroke, inside a 2-unit
// margin, or they will look heavier or smaller than their neighbours in a toolbar.

import './icons.css';

interface Part {
  d: string;
  /** Filled shapes (also stroked, so corners stay round). */
  fill?: boolean;
}

const s = (d: string): Part => ({ d });
const F = (d: string): Part => ({ d, fill: true });
const dot = (x: number, y: number, r = 1.4): Part => F(`M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`);
const ring = (x: number, y: number, r: number): Part => s(`M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`);

export const ICONS = {
  play: [F('M8 5.5v13l10-6.5z')],
  pause: [F('M7 5.5h3v13H7z'), F('M14 5.5h3v13h-3z')],
  stop: [F('M6.5 6.5h11v11h-11z')],
  record: [F('M6 12a6 6 0 1 0 12 0a6 6 0 1 0 -12 0z')],
  loop: [s('M4 12.5V11a4 4 0 0 1 4-4h11'), s('M16 4l3 3-3 3'), s('M20 11.5V13a4 4 0 0 1-4 4H5'), s('M8 20l-3-3 3-3')],
  undo: [s('M9 13.5L4.5 9 9 4.5'), s('M4.5 9h10a5 5 0 0 1 0 10H11')],
  redo: [s('M15 13.5L19.5 9 15 4.5'), s('M19.5 9h-10a5 5 0 0 0 0 10H13')],
  plus: [s('M12 5v14'), s('M5 12h14')],
  minus: [s('M5 12h14')],
  close: [s('M6.5 6.5l11 11'), s('M17.5 6.5l-11 11')],
  check: [s('M5 12.5l4.5 4.5L19 7.5')],
  menu: [s('M4 7h16'), s('M4 12h16'), s('M4 17h16')],
  more: [dot(6, 12, 1.5), dot(12, 12, 1.5), dot(18, 12, 1.5)],
  share: [ring(17.5, 5.5, 2.5), ring(6.5, 12, 2.5), ring(17.5, 18.5, 2.5), s('M8.7 10.7l6.6-3.9'), s('M8.7 13.3l6.6 3.9')],
  download: [s('M12 4v11'), s('M7.5 10.5L12 15l4.5-4.5'), s('M5 19.5h14')],
  link: [s('M10.5 13.5a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 0 0-5-5l-1 1'), s('M13.5 10.5a3.5 3.5 0 0 0-5 0l-3 3a3.5 3.5 0 0 0 5 5l1-1')],
  video: [s('M3.5 7.5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z'), s('M14.5 10.5l6-3.5v10l-6-3.5')],
  song: [s('M4 6h6'), s('M13 6h7'), s('M4 12h3'), s('M10 12h10'), s('M4 18h10'), s('M17 18h3')],
  grid: [s('M4.5 4.5h6v6h-6z'), s('M13.5 4.5h6v6h-6z'), s('M4.5 13.5h6v6h-6z'), F('M13.5 13.5h6v6h-6z')],
  piano: [s('M3.5 5.5h17v13h-17z'), s('M9.2 13.5v5'), s('M14.8 13.5v5'), F('M7.6 5.5h3.2v8H7.6z'), F('M13.2 5.5h3.2v8h-3.2z')],
  sliders: [s('M4 6.5h16'), s('M4 12h16'), s('M4 17.5h16'), F('M9 4.5h3v4H9z'), F('M14 10h3v4h-3z'), F('M6 15.5h3v4H6z')],
  mixer: [s('M6 4v16'), s('M12 4v16'), s('M18 4v16'), F('M4 13h4v3H4z'), F('M10 7h4v3h-4z'), F('M16 10h4v3h-4z')],
  wave: [s('M3 12c1.5-6 4.5-6 6 0s4.5 6 6 0 4.5-6 6 0')],
  sparkle: [s('M10 4.5c.6 4 2 5.4 6 6-4 .6-5.4 2-6 6-.6-4-2-5.4-6-6 4-.6 5.4-2 6-6z'), s('M18 3.5v4'), s('M16 5.5h4'), s('M18.5 16v3'), s('M17 17.5h3')],
  dice: [s('M5 6a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z'), dot(9, 9), dot(15, 9), dot(12, 12), dot(9, 15), dot(15, 15)],
  lock: [s('M6 11.5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1z'), s('M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5')],
  unlock: [s('M6 11.5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1z'), s('M8.5 10.5V8a3.5 3.5 0 0 1 6.8-1.2')],
  mute: [s('M4 9.5h3l4.5-4v13l-4.5-4H4z'), s('M15.5 9.5l5 5'), s('M20.5 9.5l-5 5')],
  solo: [s('M4.5 15.5V12a7.5 7.5 0 0 1 15 0v3.5'), s('M4.5 14h3v5.5h-3z'), s('M16.5 14h3v5.5h-3z')],
  trash: [s('M4.5 7h15'), s('M9.5 7V4.5h5V7'), s('M6.5 7l1 12.5h9l1-12.5'), s('M10.5 10.5v5.5'), s('M13.5 10.5v5.5')],
  copy: [s('M9 9.5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z'), s('M15 8.5V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h3.5')],
  chevronLeft: [s('M14.5 5.5L8 12l6.5 6.5')],
  chevronRight: [s('M9.5 5.5L16 12l-6.5 6.5')],
  chevronUp: [s('M5.5 14.5L12 8l6.5 6.5')],
  chevronDown: [s('M5.5 9.5L12 16l6.5-6.5')],
  expand: [s('M4.5 9.5v-5h5'), s('M14.5 4.5h5v5'), s('M19.5 14.5v5h-5'), s('M9.5 19.5h-5v-5')],
  help: [ring(12, 12, 8.5), s('M9.6 9.6a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.6'), dot(12, 16.8, 1)],
  settings: [ring(12, 12, 3), s('M12 3.5v3'), s('M12 17.5v3'), s('M3.5 12h3'), s('M17.5 12h3'), s('M6 6l2.1 2.1'), s('M15.9 15.9L18 18'), s('M6 18l2.1-2.1'), s('M15.9 8.1L18 6')],
} satisfies Record<string, Part[]>;

export type IconName = keyof typeof ICONS;
export const ICON_NAMES = Object.keys(ICONS) as IconName[];

export interface IconProps {
  name: IconName;
  /** CSS px; default 18. */
  size?: number;
  class?: string;
}

export function Icon({ name, size = 18, class: cls }: IconProps) {
  const parts: Part[] = ICONS[name];
  return (
    <svg class={`ag-icon ${cls ?? ''}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {parts.map((p, i) => (
        <path key={i} d={p.d} class={p.fill ? 'ag-icon__fill' : undefined} />
      ))}
    </svg>
  );
}
