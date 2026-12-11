import type { Planet } from '../contracts.ts';

export const radians = Math.PI / 180;

export interface Specimen {
  radius: number; // mean, volume-equivalent radius in km
  tilt: number; // inclination in degrees at J2000, frozen for the paper model
  node: number; // ascending node longitude, degrees J2000
  wash: string;
  pencil: string;
}

export const specimens: Readonly<Record<Planet, Specimen>> = {
  Mercury: {
    radius: 2439.4,
    tilt: 7.00497902,
    node: 48.33076593,
    wash: '#aeaa97',
    pencil: '#645e50',
  },
  Venus: {
    radius: 6051.8,
    tilt: 3.39467605,
    node: 76.67984255,
    wash: '#dab96c',
    pencil: '#816230',
  },
  Earth: { radius: 6371.0084, tilt: 0, node: 0, wash: '#90b0aa', pencil: '#395b61' },
  Mars: { radius: 3389.5, tilt: 1.84969142, node: 49.55953891, wash: '#c98058', pencil: '#873f2b' },
  Jupiter: {
    radius: 69911,
    tilt: 1.30439695,
    node: 100.47390909,
    wash: '#d9b48a',
    pencil: '#885236',
  },
  Saturn: {
    radius: 58232,
    tilt: 2.48599187,
    node: 113.66242448,
    wash: '#d6bf82',
    pencil: '#796736',
  },
  Uranus: {
    radius: 25362,
    tilt: 0.77263783,
    node: 74.01692503,
    wash: '#a6c5b8',
    pencil: '#497974',
  },
  Neptune: {
    radius: 24622,
    tilt: 1.77004347,
    node: 131.78422574,
    wash: '#7b9db7',
    pencil: '#34556d',
  },
};

export function fractionAt(angle: number): number {
  return (1 + Math.cos(Math.min(180, Math.max(0, angle)) * radians)) / 2;
}

export function angleFromFraction(fraction: number): number {
  return Math.acos(Math.max(-1, Math.min(1, 2 * fraction - 1))) / radians;
}

export function percentLit(fraction: number): string {
  if (fraction > 0.9995 && fraction < 1) return '>99.9%';
  if (fraction > 0 && fraction < 0.0005) return '<0.1%';
  return `${(fraction * 100).toFixed(1)}%`;
}

/** Shadow on a circular projected disc. Light comes from the right of the plate. */
export function shadowPath(angle: number): string {
  if (angle <= 0) return '';
  // The terminator is a projected semicircle with horizontal radius |cos(alpha)|.
  // The left limb runs top to bottom. The terminator closes bottom to top.
  const cos = Math.cos(angle * radians);
  const closing =
    Math.abs(cos) < 1e-7 ? 'L 0 -1' : `A ${Math.abs(cos).toFixed(8)} 1 0 0 ${cos > 0 ? 1 : 0} 0 -1`;
  return `M 0 -1 A 1 1 0 0 0 0 1 ${closing} Z`;
}

export function wrap(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}

/** Position around a circular orbit, measured from the ascending node. */
export function argumentFromLongitude(longitude: number, node: number, tilt: number): number {
  const difference = (longitude - node) * radians;
  return wrap(
    Math.atan2(Math.sin(difference) / Math.cos(tilt * radians), Math.cos(difference)) / radians,
  );
}

export function latitudeAt(argument: number, tilt: number): number {
  return Math.asin(Math.sin(argument * radians) * Math.sin(tilt * radians)) / radians;
}

export function diameterRatio(a: Planet, b: Planet): number {
  return specimens[a].radius / specimens[b].radius;
}

export function ratioText(n: number): string {
  const three = Number(n.toPrecision(3));
  if (Math.floor(three) !== Math.floor(n)) {
    const four = Number(n.toPrecision(4));
    return (
      (Math.floor(four) !== Math.floor(n) ? '≈' : '') +
      four.toLocaleString('en-US', { maximumSignificantDigits: 4 })
    );
  }
  return three.toLocaleString('en-US', { maximumSignificantDigits: 3 });
}
