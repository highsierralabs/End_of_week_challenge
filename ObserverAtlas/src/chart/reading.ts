import type { Planet } from '../contracts.ts';
import { fullDate } from './engrave.ts';
import type { Motion, Station } from './model.ts';

const clock = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'UTC',
});
export const timeStamp = (t: number) => fullDate.format(t) + ' at ' + clock.format(t) + ' UTC';
export function motionName(motion: Motion) {
  if (motion === 'station') return 'Near station';
  return motion === 'direct' ? 'Direct · eastward' : 'Retrograde · westward';
}
export function motionNote(planet: Planet, motion: Motion, station?: Station) {
  if (station)
    return `${planet} turns ${station.after === 'direct' ? 'east' : 'west'} in ecliptic longitude on ${timeStamp(station.time)}.`;
  if (motion === 'retrograde') {
    return planet === 'Mercury' || planet === 'Venus'
      ? `${planet} overtakes Earth on its inner orbit. Our line of sight swings west along the ecliptic.`
      : `As Earth overtakes ${planet}, our line of sight swings west along the ecliptic.`;
  }
  return `${planet} advances east in ecliptic longitude as seen from Earth. The stars provide a fixed reference.`;
}
export function rateText(rate: number) {
  const amount = Math.abs(rate);
  return (rate < 0 ? '−' : '+') + amount.toFixed(amount < 0.01 ? 3 : 2) + '°/day';
}
