// The kit's icons, drawn here as SVG paths on a 24 unit grid (plan T12). No icon font, no
// library, no image files. `PanelDef.icon` and `ToolDef.icon` name one of these.
//
// The one thing to know before changing anything: an icon is decoration and is hidden from
// screen readers; the control it sits in carries the accessible name. A path that starts with
// "f:" is filled, every other path is a stroked line, and both take the text colour, so an
// icon is coloured by the control around it and never by a literal here.
import './controls.css';

const PATHS = {
  play: ['f:M8 5.2v13.6l11-6.8z'],
  pause: ['f:M7 5h3.6v14H7zM13.4 5H17v14h-3.6z'],
  step: ['f:M6 5.2v13.6l9.5-6.8z', 'M18.2 5.5v13'],
  orbit: ['f:M12 9.4a2.6 2.6 0 1 0 0 5.2a2.6 2.6 0 1 0 0-5.2z', 'M4.21 16.5a9 4.2 -30 1 0 15.58-9a9 4.2 -30 1 0-15.58 9z', 'f:M19.2 6.1a1.6 1.6 0 1 0 0 3.2a1.6 1.6 0 1 0 0-3.2z'],
  fly: ['M3.8 11.2 20.2 3.8l-7.4 16.4-2.3-6.7z', 'M10.5 13.5 20.2 3.8'],
  ship: ['M12 3c3 2.4 4.4 5.8 4.4 9.6v3.6H7.6v-3.6C7.6 8.8 9 5.4 12 3z', 'M7.6 12.6 5 16v3l2.6-1.6M16.4 12.6 19 16v3l-2.6-1.6', 'M10.4 18.6v2.2M13.6 18.6v2.2', 'M12 8.6a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3z'],
  throw: ['f:M7 14a3 3 0 1 0 0 6a3 3 0 1 0 0-6z', 'M10 14 19.5 4.5', 'M13.5 4.5h6v6'],
  layers: ['M12 3.6 3.6 8 12 12.4 20.4 8z', 'M3.6 12 12 16.4 20.4 12', 'M3.6 16 12 20.4 20.4 16'],
  notes: ['M6.4 3.5h8.2l3 3v14H6.4z', 'M14.4 3.6V7h3.2', 'M9.2 11h5.6M9.2 14h5.6M9.2 17h3.4'],
  sound: ['M4 9.6h3l4.4-3.8v12.4L7 14.4H4z', 'M14.8 9.2a4 4 0 0 1 0 5.6', 'M17.4 6.6a7.6 7.6 0 0 1 0 10.8'],
  mute: ['M4 9.6h3l4.4-3.8v12.4L7 14.4H4z', 'M15.4 9.4l5.2 5.2M20.6 9.4l-5.2 5.2'],
  wave: ['M2.5 12q1.5-3 3 0t3 0q1.5-7 3 0t3 0q1.5-12 3 0t3 0'],
  plus: ['M12 5v14M5 12h14'],
  minus: ['M5 12h14'],
  trash: ['M4.5 7h15', 'M9.5 7V4.4h5V7', 'M6.4 7l1 12.6h9.2l1-12.6', 'M10 10.6v6M14 10.6v6'],
  link: ['M10.2 13.8a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1.3 1.3', 'M13.8 10.2a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1.3-1.3'],
  undo: ['M8.6 5 4.6 9l4 4', 'M4.6 9H14a5.5 5.5 0 0 1 0 11H9'],
  redo: ['M15.4 5l4 4-4 4', 'M19.4 9H10a5.5 5.5 0 0 0 0 11h5'],
  close: ['M6 6l12 12M18 6 6 18'],
  chevron: ['M6.5 9.5 12 15l5.5-5.5'],
  check: ['M5 12.6 10 17.6 19 7'],
  info: ['M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17z', 'M12 11v5.6', 'M12 7.5v.4'],
  alert: ['M12 4.2 21 19.5H3z', 'M12 10v4.6', 'M12 16.9v.3'],
  help: ['M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17z', 'M9.6 9.6a2.5 2.5 0 1 1 3.7 2.2c-.8.5-1.3 1-1.3 2', 'M12 16.7v.3'],
  settings: ['M4 7h8.6M17.4 7H20M4 12h2.6M11.4 12H20M4 17h10.6M19.4 17h.6', 'M15 4.8a2.2 2.2 0 1 0 0 4.4a2.2 2.2 0 1 0 0-4.4zM9 9.8a2.2 2.2 0 1 0 0 4.4a2.2 2.2 0 1 0 0-4.4zM17 14.8a2.2 2.2 0 1 0 0 4.4a2.2 2.2 0 1 0 0-4.4z'],
  catalog: ['M5.5 4.5h11a2 2 0 0 1 2 2v13h-11a2 2 0 0 1-2-2z', 'M5.5 17.5a2 2 0 0 1 2-2h11', 'M9 8.5h6'],
  reset: ['M19 12a7 7 0 1 1-2.05-4.95', 'M17 3.4v3.7h-3.7'],
  copy: ['M9 9h10.5v11.5H9z', 'M5 15V4.5h10'],
  target: ['M12 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10z', 'M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3'],
  search: ['M10.8 4.4a6.4 6.4 0 1 0 0 12.8a6.4 6.4 0 1 0 0-12.8z', 'M15.5 15.5 20 20'],
  more: ['f:M6 10.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3zM12 10.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3zM18 10.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3z'],
  hole: ['f:M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8z', 'M3.54 15.08a9 2.8 -20 1 0 16.92-6.16a9 2.8 -20 1 0-16.92 6.16z'],
  star: ['M12 3.4l2.1 6.5 6.5 2.1-6.5 2.1-2.1 6.5-2.1-6.5-6.5-2.1 6.5-2.1z'],
  planet: ['M12 6.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11z', 'M7.2 13.9c-3 1.6-4.6 3-4.2 3.9.6 1.3 5.4.2 10.8-2.5s9.2-5.9 8.6-7.2c-.4-.9-2.5-.7-5.4.3'],
  probe: ['M12 8.2 15.8 12 12 15.8 8.2 12z', 'M14.6 9.4 18.6 5.4', 'M16.6 3.6l3.8 3.8', 'M9.4 14.6 5.4 18.6'],
  // Rev 7 (visitor QA): so that no two tabs or tools share a picture.
  flag: ['M6 20.5V3.8', 'M6 4.4h11.6l-2.6 4.2 2.6 4.2H6'],
  camera: ['M3.8 8.2h3.6l1.7-2.6h5.8l1.7 2.6h3.6v11H3.8z', 'M12 10.2a3.4 3.4 0 1 0 0 6.8a3.4 3.4 0 1 0 0-6.8z'],
  pointer: ['M6.2 3.6 18 12.4l-5.2.9 3 5.9-2.4 1.2-3-5.9-4.2 3.3z'],
  expand: ['M14 4.5h5.5V10', 'M19.5 4.5 13.6 10.4', 'M10 19.5H4.5V14', 'M4.5 19.5l5.9-5.9'],
  shrink: ['M19.5 10.5H14V5', 'M14 10.5 19.9 4.6', 'M4.5 13.5H10V19', 'M10 13.5 4.1 19.4'],
} as const satisfies Record<string, readonly string[]>;

export type IconName = keyof typeof PATHS;

export const ICON_NAMES = Object.keys(PATHS) as readonly IconName[];

/** True when `name` is one of the kit's icons: a panel may name one that does not exist. */
export function isIconName(name: string | null | undefined): name is IconName {
  return typeof name === 'string' && Object.prototype.hasOwnProperty.call(PATHS, name);
}

export interface IconProps {
  /** One of `ICON_NAMES`. A name that is not in the set draws nothing. */
  name: IconName | (string & {});
  class?: string;
}

/** One icon at the theme's icon size, in the text colour around it. */
export function Icon({ name, class: cls }: IconProps) {
  if (!isIconName(name)) return null;
  const paths: readonly string[] = PATHS[name];
  return (
    <svg class={cls ? `ek-icon ${cls}` : 'ek-icon'} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {paths.map((d) => (d.startsWith('f:') ? <path class="ek-icon__fill" d={d.slice(2)} /> : <path d={d} />))}
    </svg>
  );
}
