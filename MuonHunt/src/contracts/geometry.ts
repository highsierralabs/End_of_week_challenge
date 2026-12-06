// FROZEN contract (plan T00). Change only through a decision recorded in plans/T00-foundation.md.
// Axes: x east, y up, z south. Metres. Origin at ground level under the middle of the site.

export type Vec3 = [number, number, number];

/** A box; yaw turns it about +y (radians), then pitch tilts it about its local x axis
 *  (positive pitch raises the local +z end). */
export interface BoxShape { kind: 'box'; center: Vec3; size: Vec3; yaw?: number; pitch?: number }
/** A square pyramid, base centred at `base`, apex straight above it. */
export interface PyramidShape { kind: 'pyramid'; base: Vec3; halfWidth: number; height: number }
/** A truncated cone with a vertical axis (radiusTop may be 0). */
export interface FrustumShape { kind: 'frustum'; base: Vec3; radiusBottom: number; radiusTop: number; height: number }
/** The upper half (above base.y) of an ellipsoid centred at `base`. */
export interface DomeShape { kind: 'dome'; base: Vec3; radii: Vec3 }
export interface EllipsoidShape { kind: 'ellipsoid'; center: Vec3; radii: Vec3 }
/** A capped cylinder from a to b. */
export interface CylinderShape { kind: 'cylinder'; a: Vec3; b: Vec3; radius: number }

export type Shape = BoxShape | PyramidShape | FrustumShape | DomeShape | EllipsoidShape | CylinderShape;

export type MaterialId =
  | 'air' | 'sand' | 'limestone' | 'granite' | 'scoria' | 'basalt'
  | 'rock' | 'concrete' | 'ore' | 'lead' | 'uranium';

/** One solid of a model. In any list of bodies a LATER body overrides an earlier one where they
 *  overlap, so a chamber is an air body listed after the stone that holds it. */
export interface Body { id: string; shape: Shape; material: MaterialId; label?: string }
