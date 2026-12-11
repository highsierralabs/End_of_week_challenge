import { DAY, MIN_TIME, MAX_TIME } from '../contracts.ts';
export function shortestTurn(a: number, b: number) {
  return ((((b - a + 540) % 360) + 360) % 360) - 180;
}
export function dialTime(start: number, turn: number) {
  return Math.max(MIN_TIME, Math.min(MAX_TIME, start + (turn / 360) * 365.2422 * DAY));
}
export function point(radius: number, longitude: number) {
  const a = (longitude * Math.PI) / 180;
  return [320 + radius * Math.cos(a), 320 - radius * Math.sin(a)];
}
export function ringPath(r: number, start: number, end: number) {
  const a = point(r, start),
    b = point(r, end);
  return `M${a.join(' ')} A${r} ${r} 0 ${Math.abs(end - start) > 180 ? 1 : 0} ${end > start ? 0 : 1} ${b.join(' ')}`;
}
export function minGap(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
) {
  return Math.max(Math.abs(a.x - b.x) - (a.w + b.w) / 2, Math.abs(a.y - b.y) - (a.h + b.h) / 2);
}
