import {
  AstroTime,
  Body,
  C_AUDAY,
  GeoVector,
  HelioVector,
  RotateVector,
  Rotation_EQJ_EQD,
  Vector,
} from 'astronomy-engine';
import { DAY, MAX_TIME, MIN_TIME } from '../contracts.ts';
export const RAD = Math.PI / 180,
  AU_KM = 149_597_870.7,
  EQUATOR = 60_268,
  POLAR = 54_364,
  OUTER = 136_770;
export type SightLine = 'earth' | 'sun';
export const zones = [
  {
    name: 'C ring',
    inner: 74491,
    outer: 91975,
    ink: '#b3aba1',
    description: 'The translucent inner main ring. The globe can show through this paper wash.',
  },
  {
    name: 'B ring',
    inner: 91975,
    outer: 117500,
    ink: '#dfc990',
    description: 'The broad, dense B ring reaches the inner boundary of the Cassini Division.',
  },
  {
    name: 'Cassini Division',
    inner: 117500,
    outer: 122050,
    ink: '#807466',
    description: 'A much less dense interval between B and A, crossed by faint ringlets.',
  },
  {
    name: 'A ring',
    inner: 122050,
    outer: OUTER,
    ink: '#b6ac88',
    description: 'The outer main ring. The narrow Encke Gap cuts through its outer part.',
  },
] as const;
export interface Aspect {
  time: number;
  earth: number;
  sun: number;
  pole: number;
  au: number;
  disc: number;
  ring: number;
  minor: number;
  elongation: number;
}
const clamp = (n: number) => Math.min(1, Math.max(-1, n));
const dot = (a: Vector, b: Vector) => a.x * b.x + a.y * b.y + a.z * b.z;
export function poleAt(t: AstroTime) {
  const T = t.tt / 36525,
    ra = (40.589 - 0.036 * T) * RAD,
    dec = (83.537 - 0.004 * T) * RAD;
  return new Vector(Math.cos(ra) * Math.cos(dec), Math.sin(ra) * Math.cos(dec), Math.sin(dec), t);
}
function directions(time: number) {
  const t = new AstroTime(new Date(time)),
    geo = GeoVector(Body.Saturn, t, false),
    au = geo.Length(),
    emission = t.AddDays(-au / C_AUDAY);
  const pole = poleAt(emission),
    helio = HelioVector(Body.Saturn, emission);
  return {
    t,
    geo,
    pole,
    au,
    earth: -Math.asin(clamp(dot(geo, pole) / au)) / RAD,
    sun: -Math.asin(clamp(dot(helio, pole) / helio.Length())) / RAD,
  };
}
export const angularDiameter = (radius: number, au: number) =>
  ((2 * Math.asin(radius / (au * AU_KM))) / RAD) * 3600;
export function elevationPair(time: number) {
  const { earth, sun } = directions(time);
  return { earth, sun };
}
export const opening = (degrees: number) => Math.abs(Math.sin(degrees * RAD));
export function aspect(time: number): Aspect {
  const { t, earth, sun, au, pole } = directions(time);
  const rotation = Rotation_EQJ_EQD(t),
    astrometric = GeoVector(Body.Saturn, t, true),
    geo = RotateVector(rotation, astrometric),
    p = RotateVector(rotation, pole);
  const ra = Math.atan2(geo.y, geo.x),
    dec = Math.atan2(geo.z, Math.hypot(geo.x, geo.y));
  const east = -p.x * Math.sin(ra) + p.y * Math.cos(ra);
  const north =
    -p.x * Math.sin(dec) * Math.cos(ra) - p.y * Math.sin(dec) * Math.sin(ra) + p.z * Math.cos(dec);
  const solar = GeoVector(Body.Sun, t, true),
    elongation =
      Math.acos(clamp(dot(solar, astrometric) / (solar.Length() * astrometric.Length()))) / RAD;
  const ring = angularDiameter(OUTER, au);
  return {
    time,
    earth,
    sun,
    pole: (Math.atan2(east, north) / RAD + 360) % 360,
    au,
    disc: angularDiameter(EQUATOR, au),
    ring,
    minor: ring * opening(earth),
    elongation,
  };
}
export const globeAxis = (B: number) =>
  Math.hypot(POLAR * Math.cos(B * RAD), EQUATOR * Math.sin(B * RAD)) / EQUATOR;
export function horizonLatitude(geodetic: number) {
  return Math.atan(Math.tan(geodetic * RAD) * (POLAR / EQUATOR) ** 2) / RAD;
}
export function crossing(time: number, who: SightLine, dir: 1 | -1): number | null {
  const limit = dir > 0 ? MAX_TIME : MIN_TIME;
  const bound = (t: number) => Math.max(MIN_TIME, Math.min(MAX_TIME, t));
  let a = bound(time + dir * 3600000),
    last = directions(a)[who];
  while (a !== limit) {
    const days = Math.abs(last) > 2 ? 10 : 1,
      b = bound(a + dir * days * DAY),
      next = directions(b)[who];
    if (next >= 0 !== last >= 0) {
      let lo = Math.min(a, b),
        hi = Math.max(a, b),
        loPositive = (dir > 0 ? last : next) >= 0;
      while (hi - lo > 60_000) {
        const mid = (lo + hi) / 2;
        if (directions(mid)[who] >= 0 === loPositive) lo = mid;
        else hi = mid;
      }
      return Math.round((lo + hi) / 2);
    }
    a = b;
    last = next;
  }
  return null;
}
export function calendarWindow(time: number, close: boolean) {
  const span = (close ? 180 : Math.round(29.46 * 365.2425)) * DAY;
  const start =
    Math.round(Math.max(MIN_TIME, Math.min(MAX_TIME - span, time - span / 2)) / DAY) * DAY;
  return { start, end: start + span };
}
