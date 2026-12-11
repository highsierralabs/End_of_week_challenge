// The one fixed camera: a view-projection matrix, the field of view by aspect ratio, and the ray from a
// pointer position to a plane of constant z.

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

const EYE: Point3 = { x: 0, y: 20, z: 260 };
const LOOK: Point3 = { x: 0, y: 56, z: 0 };
const NEAR = 5;
const FAR = 1200;
const TAN_HALF_LANDSCAPE = Math.tan((20 * Math.PI) / 180);
const TAN_HALF_MAX = Math.tan((31 * Math.PI) / 180);

export interface Camera {
  /** Column-major view-projection matrix. */
  readonly viewProj: Float32Array;
  readonly eye: Point3;
  /** Unit vectors of the camera's right and up axes in world space. */
  readonly right: Point3;
  readonly up: Point3;
  /** Tangent of half the vertical field of view. */
  tanHalfY: number;
  aspect: number;
  /** Height of the true horizon on screen, 0 at the bottom edge and 1 at the top. */
  horizon: number;
  /** Half width in metres that the flock may roam so that it stays in view. */
  boundsX: number;
  setAspect(aspect: number): void;
  /** Pointer position in the canvas, 0..1 from the left and from the top, to the world plane z = planeZ. */
  pointerToWorld(fx: number, fy: number, planeZ: number, out: Point3): Point3;
}

export function createCamera(): Camera {
  // Camera basis; the eye and the look point are fixed, so it is computed once.
  let fx = LOOK.x - EYE.x;
  let fy = LOOK.y - EYE.y;
  let fz = LOOK.z - EYE.z;
  const fl = Math.hypot(fx, fy, fz);
  fx /= fl;
  fy /= fl;
  fz /= fl;
  // right = forward x worldUp(0,1,0)
  let rx = -fz;
  const ry = 0;
  let rz = fx;
  const rl = Math.hypot(rx, rz);
  rx /= rl;
  rz /= rl;
  // up = right x forward
  const ux = ry * fz - rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy - ry * fx;
  const pitchTan = fy / Math.hypot(fx, fz);

  const camera: Camera = {
    viewProj: new Float32Array(16),
    eye: EYE,
    right: { x: rx, y: ry, z: rz },
    up: { x: ux, y: uy, z: uz },
    tanHalfY: TAN_HALF_LANDSCAPE,
    aspect: 16 / 9,
    horizon: 0.3,
    boundsX: 150,
    setAspect(aspect: number): void {
      camera.aspect = aspect;
      // Wide screens keep 40 degrees; narrower ones widen the view so the flock still fits.
      const t = Math.min(TAN_HALF_MAX, TAN_HALF_LANDSCAPE * Math.max(1, 1.5 / aspect));
      camera.tanHalfY = t;
      camera.horizon = 0.5 - (0.5 * pitchTan) / t;
      camera.boundsX = Math.max(30, Math.min(150, 0.55 * fl * t * aspect));

      const tx = -(rx * EYE.x + ry * EYE.y + rz * EYE.z);
      const ty = -(ux * EYE.x + uy * EYE.y + uz * EYE.z);
      const tz = fx * EYE.x + fy * EYE.y + fz * EYE.z;
      const sx = 1 / (t * aspect);
      const sy = 1 / t;
      const a = (FAR + NEAR) / (NEAR - FAR);
      const b = (2 * FAR * NEAR) / (NEAR - FAR);
      // viewProj = projection * view, written out. View rows are (r, tx), (u, ty), (-f, tz).
      const m = camera.viewProj;
      m[0] = sx * rx;
      m[1] = sy * ux;
      m[2] = a * -fx;
      m[3] = fx;
      m[4] = sx * ry;
      m[5] = sy * uy;
      m[6] = a * -fy;
      m[7] = fy;
      m[8] = sx * rz;
      m[9] = sy * uz;
      m[10] = a * -fz;
      m[11] = fz;
      m[12] = sx * tx;
      m[13] = sy * ty;
      m[14] = a * tz + b;
      m[15] = -tz;
    },
    pointerToWorld(px: number, py: number, planeZ: number, out: Point3): Point3 {
      const nx = (px * 2 - 1) * camera.tanHalfY * camera.aspect;
      const ny = (1 - py * 2) * camera.tanHalfY;
      const dx = fx + rx * nx + ux * ny;
      const dy = fy + ry * nx + uy * ny;
      const dz = fz + rz * nx + uz * ny;
      const s = dz < -1e-4 ? (planeZ - EYE.z) / dz : 0;
      out.x = EYE.x + dx * s;
      out.y = EYE.y + dy * s;
      out.z = planeZ;
      return out;
    },
  };
  camera.setAspect(camera.aspect);
  return camera;
}
