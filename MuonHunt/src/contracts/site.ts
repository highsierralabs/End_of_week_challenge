// FROZEN contract (plan T00). Site data lives in src/sites (plan T03).
import type { Body, Vec3 } from './geometry';

export interface Pad {
  id: string;
  label: string;
  /** the middle of the detector's lower plane, m */
  position: Vec3;
  /** the heading and tilt offered when a detector is placed here */
  azimuthDeg: number;
  tiltDeg: number;
  kind: 'chamber' | 'passage' | 'ground';
}

export type SiteId = 'block' | 'pyramid' | 'cone' | 'mine' | 'vault';

export interface SiteDef {
  id: SiteId;
  name: string;
  /** one line for menus */
  blurb: string;
  /** metres above sea level, for the sky */
  altitudeM: number;
  /** The structure the visitor knows: hosts first, then known voids and features. A later body
   *  overrides an earlier one. Everything not inside a body is air. */
  known: Body[];
  pads: Pad[];
  /** The box the 3D reconstruction covers and claims must lie in. */
  analysis: { min: Vec3; max: Vec3; voxelM: number };
  /** the opening camera: orbit target, distance, and angles in degrees (azimuth from +x
   *  towards +z; elevation above the horizon) */
  view: { target: Vec3; distance: number; azimuthDeg: number; elevationDeg: number };
}
