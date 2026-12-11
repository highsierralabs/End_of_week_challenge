import { MIN_TIME, MAX_TIME, PLANETS, type Planet, type View } from '../contracts.ts';
export interface Observation {
  time: number;
  planet: Planet;
  view: View;
}
export const editionTitle = 'The Observer’s Atlas';
export function observationHash(o: Observation) {
  return (
    '#' +
    new URLSearchParams({
      at: new Date(o.time).toISOString(),
      world: o.planet,
      orbits: o.view,
    }).toString()
  );
}
export function readObservation(hash: string): Observation | null {
  if (hash.length > 500 || !hash.startsWith('#')) return null;
  const p = new URLSearchParams(hash.slice(1)),
    iso = p.get('at') ?? '',
    planet = p.get('world') as Planet,
    view = p.get('orbits');
  if (
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(iso) ||
    !PLANETS.includes(planet) ||
    !(view === 'all' || view === 'inner')
  )
    return null;
  const time = Date.parse(iso);
  if (
    !Number.isFinite(time) ||
    time < MIN_TIME ||
    time > MAX_TIME ||
    new Date(time).toISOString() !== iso
  )
    return null;
  return { time, planet, view: view === 'inner' && PLANETS.indexOf(planet) > 3 ? 'all' : view };
}
export { xmlText as escapeXML } from '../press-credits/index.ts';
export function lineWrap(text: string, width: number, lines: number) {
  const out: string[] = [];
  let line = '';
  for (const word of text.trim().replace(/\s+/g, ' ').split(' ')) {
    const w = word.length > width ? word.slice(0, width - 1) + '…' : word;
    const next = line ? line + ' ' + w : w;
    if (next.length > width) {
      out.push(line);
      line = w;
    } else line = next;
    if (out.length === lines) {
      out[lines - 1] = out[lines - 1].slice(0, width - 1).trimEnd() + '…';
      return out;
    }
  }
  if (line) out.push(line);
  return out;
}
