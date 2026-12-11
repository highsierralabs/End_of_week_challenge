import { PLANETS, type Astronomy, type Planet } from '../contracts.ts';
import { specimens } from '../cabinet/geometry.ts';

export type World = Planet | 'Sun';
export type Anchor = 'route' | 'earth';
export interface Setting {
  anchor: Anchor;
  value: number;
}
export const AU = 149_597_870_700; // exact metres, IAU 2012 Resolution B2
export const SOLAR_DIAMETER = 1_391_400_000; // twice the IAU nominal solar radius, metres
export const EARTH_DIAMETER = 2000 * specimens.Earth.radius;
export const numbers = ['☉', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
export const worlds: readonly World[] = ['Sun', ...PLANETS];
export interface Station {
  world: World;
  au: number;
  mark: number;
  diameter: number;
  gap: number;
}
export interface Walk {
  stations: Station[];
  scale: number;
  end: number;
  low: number;
  high: number;
}
export function buildWalk(astro: Astronomy, time: number, setting: Setting): Walk {
  if (!Number.isFinite(setting.value) || setting.value <= 0)
    throw new RangeError('Choose a positive finite scale.');
  const radii = PLANETS.map((p) => astro.orbit(p, time).radius);
  const endpoint = radii[radii.length - 1] * AU;
  const scale =
    setting.anchor === 'route' ? setting.value / endpoint : setting.value / (1000 * EARTH_DIAMETER);
  let previous = 0;
  const stations = worlds.map((world, i) => {
    const au = i === 0 ? 0 : radii[i - 1];
    const mark = au * AU * scale;
    const diameter = (world === 'Sun' ? SOLAR_DIAMETER : specimens[world].radius * 2000) * scale;
    const gap = mark - previous;
    previous = mark;
    return { world, mark, diameter, au, gap };
  });
  const low = Math.min(...stations.map((s) => s.mark - s.diameter / 2));
  const high = Math.max(...stations.map((s) => s.mark + s.diameter / 2));
  if (
    !Number.isFinite(high) ||
    stations.some((s) => !Number.isFinite(s.diameter) || s.diameter <= 0)
  )
    throw new RangeError('Scale outside the measuring range.');
  return { scale, stations, low, high, end: stations[8].mark };
}

export function settingValue(walk: Walk, anchor: Anchor): number {
  return anchor === 'route' ? walk.end : walk.stations[3].diameter * 1000;
}

export function significant(n: number, digits = 3): string {
  return n.toLocaleString('en-US', { maximumSignificantDigits: digits });
}
export function length(m: number, digits = 3): string {
  if (m === 0) return '0 m';
  const a = Math.abs(m);
  const [factor, unit] =
    a >= 1000
      ? ([1000, 'km'] as const)
      : a >= 1
        ? ([1, 'm'] as const)
        : a >= 0.01
          ? ([0.01, 'cm'] as const)
          : a >= 0.001
            ? ([0.001, 'mm'] as const)
            : a >= 1e-6
              ? ([1e-6, 'µm'] as const)
              : ([1e-9, 'nm'] as const);
  return significant(m / factor, digits) + ' ' + unit;
}
export type Lens = 'route' | 'inner' | 'disc';
export function windowSpan(walk: Walk, lens: Lens, caliperSpan: number): number {
  if (lens === 'route') return (walk.high - walk.low) * 1.12;
  if (lens === 'inner') return (walk.stations[4].mark - walk.low) * 1.15;
  return caliperSpan;
}
export function tickInterval(span: number, width: number): number {
  const target = span / Math.max(2, Math.floor(width / 96));
  const base = 10 ** Math.floor(Math.log10(target));
  return ([1, 2, 5, 10].find((x) => x * base >= target) ?? 10) * base;
}
export const earthBead: Setting = { anchor: 'earth', value: 1 };
export const dateStamp = (time: number) =>
  new Date(time)
    .toISOString()
    .replace('T', ' ')
    .replace(/( 00:00:00)?\.000Z$|Z$/, '');
