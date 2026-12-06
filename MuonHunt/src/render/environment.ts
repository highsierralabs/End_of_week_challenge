// The light and air every material shares: the low western sun, the dusk sky gradient and the haze.
// Materials hold references to these uniform objects, so one change reaches all of them.
import { Color, Vector3, type Texture } from 'three';
import { createNoiseTexture } from './glsl';

export const SUN_ELEVATION_DEG = 5.6;

export interface Environment {
  uSunDir: { value: Vector3 };
  uTime: { value: number };
  uSunColor: { value: Color };
  uSkyAmbient: { value: Color };
  uBounce: { value: Color };
  /** haze per metre */
  uHaze: { value: number };
  /** the noise the shaders read */
  uNoise: { value: Texture };
}

export function createEnvironment(): Environment {
  return {
    uSunDir: { value: new Vector3(-1, 0.1, 0).normalize() },
    uTime: { value: 0 },
    uSunColor: { value: new Color('#ffa862').multiplyScalar(2.6) },
    uSkyAmbient: { value: new Color('#505ab0').multiplyScalar(0.64) },
    uBounce: { value: new Color('#8a4c3c').multiplyScalar(0.34) },
    uHaze: { value: 0.0004 },
    uNoise: { value: createNoiseTexture() },
  };
}

/**
 * Point the sun for a site. It stays in the western sky (our azimuth 150 to 212 degrees, measured
 * from +x towards +z) and, within that, sits behind and to one side of the opening view.
 */
export function aimSun(env: Environment, viewAzimuthDeg: number): number {
  const lo = 150;
  const hi = 212;
  const wanted = [viewAzimuthDeg + 180 - 23, viewAzimuthDeg + 180 + 23].map((a) => ((a % 360) + 360) % 360);
  const off = (a: number) => (a < lo ? lo - a : a > hi ? a - hi : 0);
  const best = off(wanted[0]!) <= off(wanted[1]!) ? wanted[0]! : wanted[1]!;
  const az = (Math.min(hi, Math.max(lo, best)) * Math.PI) / 180;
  const el = (SUN_ELEVATION_DEG * Math.PI) / 180;
  env.uSunDir.value.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
  return (az * 180) / Math.PI;
}
