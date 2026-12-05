// File names for photos and clips (plan T32): the scene's name, the simulation time since the
// scene was opened, and the wall-clock time the file was made, as a name every system accepts.
// Pure, tested in Node.
//
// The one thing to know before changing anything: the name is made only of ASCII letters,
// digits, hyphens, dots and plus signs, at most about 120 characters, because Windows, Android
// and the browsers' download dialogs each refuse or rewrite something else.

/** A scene's name as part of a file name: lower case, words joined by hyphens, accents dropped. */
export function slug(text: string, fallback = 'scene'): string {
  const plain = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\*/g, '-star')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return plain || fallback;
}

const UNITS: readonly (readonly [number, string])[] = [
  [31_557_600, 'y'],
  [86_400, 'd'],
  [3600, 'h'],
  [60, 'min'],
  [1, 's'],
  [1e-3, 'ms'],
];

/** Simulation seconds as a short tag: "t+3.2d", "t+45s", "t+0s". */
export function timeTag(seconds: number): string {
  const s = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  if (s === 0) return 't+0s';
  const unit = UNITS.find(([size]) => s >= size) ?? UNITS[UNITS.length - 1]!;
  const value = s / unit[0];
  const text = value >= 1e5 ? value.toExponential(1).replace('+', '') : String(Number(value.toPrecision(3)));
  return `t+${text}${unit[1]}`;
}

/** Wall-clock time as 20261205-142233, in the visitor's own time zone. */
export function stamp(date: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
}

export function photoFileName(scene: string, simSeconds: number, date: Date, width: number, height: number): string {
  return `ergosphere-${slug(scene)}-${timeTag(simSeconds)}-${stamp(date)}-${width}x${height}.png`;
}

export function clipFileName(scene: string, simSeconds: number, date: Date, extension = 'webm'): string {
  return `ergosphere-${slug(scene)}-${timeTag(simSeconds)}-${stamp(date)}.${extension}`;
}
