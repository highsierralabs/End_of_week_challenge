// Cloth physics for the drape stage. Once the cloth is cut off the loom it is laid over something
// and left to fall into shape: a scarf hangs over a rail, a runner lies along a table and falls
// over its ends, and a cushion is two pieces sewn into a bag and stuffed.
//
// MODEL
// A regular grid of nu x nv particles per sheet: u runs across the cloth (the weft), v along it
// (the warp). Position-based dynamics in small substeps (XPBD with one pass per substep: Macklin,
// Storey, Lu, Terdiman, Chentanez and Mueller, "Small steps in physics simulation", 2019).
//   * Threads. Every row and every column is a chain of distance constraints, and each chain is
//     solved as one linearised system by a tridiagonal (Thomas) solve. Plain Gauss-Seidel PBD acts
//     like springs of stiffness m/h^2 (h the substep), so the top link of a hanging chain of n
//     particles stretches by about n g h^2, several per cent for a scarf; the line solve leaves
//     only the stretch the material has (`stretch`, N/m). Under compression the threads give way
//     (`compression`, far softer: woven cloth buckles). A thread under high tension is solved a
//     second time and the substep count follows the tension (see solveLines and substepsFor):
//     one Gauss-Newton step treats the geometric stiffness of a taut thread explicitly.
//   * Shear: tension-only diagonal springs. Bending: the second difference x[i-1] - 2 x[i] +
//     x[i+1] along rows and columns (curvature ~ |d| / l^2), linear and isometry invariant.
//   * Contacts: signed-distance colliders, the cloth thickness as margin. In the thread solves a
//     particle touching a collider may not move along its normal (inward travel is booked as the
//     load the collider bears), so the weight of the hanging cloth reaches the rail through the
//     threads. Coulomb friction then cuts each contact's tangential travel by up to mu times that
//     load (Macklin, Mueller, Chentanez and Kim, "Unified particle physics", 2014), and a second
//     thread pass, holding the loaded contacts, lets the free cloth settle onto them.
//   * Cushion: two sheets sharing their edge particles (each kept in both sheets and welded), and
//     one global volume constraint with a springy stuffing, so the bag fills like a cushion.
// Deterministic: fixed solve order, no clocks, no randomness, nothing but + - * / and sqrt in the
// step (which IEEE 754 rounds exactly), so the same start repeats bit for bit.
// Units: metres, kilograms, seconds. Y is up, gravity -9.81 m/s^2.
//
// API
//   new Cloth(options, place)      options: { nu, nv, width, length, sheets?, maxSubstep?, ...Material }
//                                  place(u, v, sheet) => [x, y, z], u and v in [0, 1]
//   cloth.pos                      Float32Array, xyz per particle, rewritten by every step()
//   cloth.step(dt)                 advance dt seconds in substeps of at most maxSubstep (1/240 s),
//                                  shorter ones while the cloth is taut or moving fast
//   cloth.pin(i, x, y, z), cloth.unpin(i), cloth.index(k, j, sheet)
//   cloth.addCollider(c)           plane(y), sphere(c, r), roundedBox(c, half, r), capsule(a, b, r)
//   cloth.normals(), cloth.uv(), cloth.indices(sheet?)
//   cloth.setVolumeTarget(v, compliance?), cloth.volume()
//   settle(cloth, seconds, dt?)    fixed-dt stepping
//   scarfOverRail(o), runnerOnTable(o), cushion(o)        ready scenes, settled by settle()
//   maxStretch, maxSpeed, kineticEnergy, enclosedVolume, catenaryCheck      the physical checks
//
// RENDERING
//   Vertex i of the mesh is particle i: position cloth.pos, normal cloth.normals() (one shared
//   array, refreshed on each call), uv cloth.uv(). Particle index = sheet * nu * nv + j * nu + k for
//   column k (u = k / (nu - 1)) and row j (v = j / (nv - 1)).
//   Winding: every triangle is counter-clockwise seen from the side the face normal dPdu x dPdv
//   points to (three.js front faces). The scenes place the cloth so that this side, the face of
//   the cloth as it lay on the loom, is up on the table and outward on the rail.
//   Cushion: sheet 0 is the front (top), sheet 1 the back; both have face out and their own uv
//   over [0, 1]. cloth.indices() lists the front's triangles first, then the back's, each block
//   cloth.trianglesPerSheet triangles long; cloth.indices(0) and cloth.indices(1) give each alone.
//   In three.js: geometry.addGroup(0, 3 * T, 0); geometry.addGroup(3 * T, 3 * T, 1). The seam
//   particles are duplicated (one copy per sheet) and coincide after every step.

export type Vec3 = readonly [number, number, number];

/** The cloth as a material. Physical units; see DEFAULT_MATERIAL for typical values. */
export interface Material {
  /** Areal density, kg per square metre. */
  mass: number;
  /** Tensile stiffness of warp and weft per unit width, N/m. Infinity makes them inextensible. */
  stretch: number;
  /**
   * In-plane stiffness of warp and weft against being shortened, N/m. Woven cloth gives way to
   * compression by buckling its yarns, so this is far below `stretch`; it lets a cushion cover
   * gather at its seams. Infinity treats compression like tension.
   */
  compression: number;
  /**
   * In-plane shear stiffness, N/m: the stiffness of each cell's tension-only diagonal springs (the
   * shear modulus is half of it). 0 leaves shear free.
   */
  shear: number;
  /** Flexural rigidity per unit width, N m. 0 is a cloth with no bending stiffness. */
  bend: number;
  /** Velocity damping rate, 1/s (air drag and internal friction together). */
  damping: number;
  /** Coulomb friction coefficient against colliders. */
  friction: number;
  /** Collision margin, metres: the distance the particles keep from a collider's surface. */
  thickness: number;
}

/** A medium-weight handwoven cotton or fine wool. Bending length (bend / (mass g))^(1/3) = 2.7 cm. */
export const DEFAULT_MATERIAL: Readonly<Material> = Object.freeze({
  mass: 0.25,
  stretch: 5000,
  compression: 500,
  shear: 50,
  bend: 5e-5,
  damping: 1,
  friction: 0.5,
  thickness: 0.002,
});

export interface ClothOptions extends Partial<Material> {
  /** Particles across (u) and along (v), each at least 2. */
  nu: number;
  nv: number;
  /** Cloth size in metres: width across (u), length along (v). */
  width: number;
  length: number;
  /** 1 for a flat piece, 2 for a bag (front and back welded along all four edges). */
  sheets?: 1 | 2;
  /** Longest internal substep, seconds. Default 1/240 (four substeps per 60 Hz frame). */
  maxSubstep?: number;
}

/** Initial placement: where the cloth point (u, v) of the given sheet starts, in metres. */
export type Placement = (u: number, v: number, sheet: number) => Vec3;

export type Collider =
  | { readonly kind: 'plane'; readonly y: number }
  | { readonly kind: 'sphere'; readonly centre: Vec3; readonly radius: number }
  | { readonly kind: 'box'; readonly centre: Vec3; readonly half: Vec3; readonly radius: number }
  | { readonly kind: 'capsule'; readonly a: Vec3; readonly b: Vec3; readonly radius: number };

/** Infinite ground: everything above y = height. */
export function plane(height = 0): Collider {
  return { kind: 'plane', y: height };
}

export function sphere(centre: Vec3, radius: number): Collider {
  return { kind: 'sphere', centre, radius: Math.max(0, radius) };
}

/** Axis-aligned box spanning centre +- half, its edges and corners rounded to the given radius. */
export function roundedBox(centre: Vec3, half: Vec3, radius = 0): Collider {
  const r = Math.max(0, Math.min(radius, half[0], half[1], half[2]));
  return { kind: 'box', centre, half, radius: r };
}

/** Segment a-b swept by a sphere: a rod, a rail, a cylinder with round ends. */
export function capsule(a: Vec3, b: Vec3, radius: number): Collider {
  return { kind: 'capsule', a, b, radius: Math.max(0, radius) };
}

const GRAVITY = -9.81;
/**
 * Mobility a contact particle keeps in the thread solves. First pass: NORMAL_GIVE along the
 * normal (the rest is held back: inward travel booked as load on the collider, outward travel as
 * pull, and a contact pulled off on balance is let go in the next substep), full mobility along
 * the surface. Second pass, after friction: HELD_GIVE in every direction for loaded contacts, so
 * the free cloth settles onto where friction left them. Not zero, which keeps the systems regular.
 */
const NORMAL_GIVE = 0.02, HELD_GIVE = 0.002;
/** Thread load K' = T h^2 / (m l) above which a thread is solved twice (see solveLines). */
const RESOLVE = 0.25;
/** Largest thread load K' the substep count allows (see Cloth.substepsFor). */
const KMAX = 0.4;
/** Largest travel per substep, as a share of the shortest thread link (see Cloth.substepsFor). */
const CFL = 0.25;
/** Strain over which a thread's compliance eases from tension to compression. */
const SOFTEN = 0.005;
/** Contact flags, per particle per substep. */
const TOUCHING = 1, LOADED = 2, MOVED = 4;
/** A contact that friction or the closing collision pass moved less than this (m) needs no second pass. */
const SETTLED = 1e-6;
/** A safety clamp, m/s. Nothing in a drape moves this fast. */
const MAX_SPEED = 40;
const TINY = 1e-12;

function finite(x: number, name: string): number {
  if (!Number.isFinite(x)) throw new RangeError(`${name} must be a finite number`);
  return x;
}

export class Cloth {
  readonly nu: number;
  readonly nv: number;
  readonly sheets: number;
  /** Particles in all sheets. */
  readonly count: number;
  readonly width: number;
  readonly length: number;
  readonly material: Readonly<Material>;
  readonly maxSubstep: number;
  /** Triangles in one sheet: 2 (nu - 1) (nv - 1). */
  readonly trianglesPerSheet: number;
  /** Rendering positions, xyz per particle, rewritten by every step(). Read-only for callers. */
  readonly pos: Float32Array;
  /** Velocities, m/s, xyz per particle. */
  readonly vel: Float64Array;
  /** Particle masses, kg (pinned particles keep theirs here). */
  readonly mass: Float64Array;
  /** Simulated time, seconds. */
  time = 0;
  /** Diagnostics: the substeps the last step() took, and the largest thread load K' in it. */
  substepsUsed = 0;
  peakTension = 0;
  private lastDt = 0;

  private readonly x: Float64Array; // positions at the start of a substep
  private readonly p: Float64Array; // positions being solved
  private readonly w: Float64Array; // inverse masses, 0 when pinned
  private readonly target: Float64Array; // pin targets
  private readonly pinned: Uint8Array;
  private readonly du: number;
  private readonly dv: number;
  private readonly rowAlpha: Float64Array; // thread compliance, per row j and per column k
  private readonly colAlpha: Float64Array;
  private readonly rowAlphaC: Float64Array; // the same in compression
  private readonly colAlphaC: Float64Array;
  private readonly rowBendAlpha: Float64Array;
  private readonly colBendAlpha: Float64Array;
  private readonly bendOn: boolean;
  private readonly shearA: Int32Array;
  private readonly shearB: Int32Array;
  private readonly shearRest: number;
  private readonly shearAlpha: number;
  private readonly weldA: Int32Array;
  private readonly weldB: Int32Array;
  private readonly partner: Int32Array; // the other copy of a seam particle, or -1
  private readonly wLine: Float64Array; // inverse masses as the thread solves see them
  private readonly tri: Uint32Array;
  // contacts, per particle, per substep
  private readonly contact: Uint8Array; // TOUCHING | LOADED | MOVED flags, or 0
  private readonly lift: Uint8Array; // pulled off its collider in the last substep
  private readonly cn: Float64Array; // contact normal
  private readonly cDepth: Float64Array; // inward travel taken by the collider this substep (load)
  private readonly cPull: Float64Array; // outward travel held back this substep
  private readonly cPush: Float64Array; // travel pushed out by the collision pass after the threads
  private closing = false; // that pass is running
  private readonly cBest: Float64Array; // deepest single penetration this substep
  // line-solve scratch
  private readonly twice: Uint8Array; // per thread: solved twice (see solveLines)
  private readonly ln: Float64Array; // link directions
  private readonly lcp: Float64Array; // Thomas coefficients
  private readonly ldp: Float64Array;
  // volume
  private volGoal = 0;
  private volNow = 0;
  private volRate = 0;
  private volAlpha = 0;
  private grad: Float64Array | null = null;
  // rendering
  private nAcc: Float64Array | null = null;
  private nBuf: Float32Array | null = null;
  private readonly colliderList: Collider[] = [];

  constructor(options: ClothOptions, place: Placement) {
    const nu = Math.floor(options.nu), nv = Math.floor(options.nv);
    if (!(nu >= 2 && nv >= 2)) throw new RangeError('Cloth needs nu >= 2 and nv >= 2');
    if (!(options.width > 0 && options.length > 0)) throw new RangeError('Cloth needs a positive width and length');
    const d = DEFAULT_MATERIAL;
    const mat: Material = {
      mass: options.mass ?? d.mass,
      stretch: options.stretch ?? d.stretch,
      compression: options.compression ?? d.compression,
      shear: options.shear ?? d.shear,
      bend: options.bend ?? d.bend,
      damping: options.damping ?? d.damping,
      friction: options.friction ?? d.friction,
      thickness: options.thickness ?? d.thickness,
    };
    if (!(mat.mass > 0) || !Number.isFinite(mat.mass)) throw new RangeError('mass must be positive');
    if (!(mat.stretch > 0) || !(mat.compression > 0)) {
      throw new RangeError('stretch and compression must be positive (Infinity for unyielding)');
    }
    if (!(mat.shear >= 0) || !(mat.bend >= 0) || !(mat.damping >= 0) || !(mat.friction >= 0) || !(mat.thickness >= 0)) {
      throw new RangeError('shear, bend, damping, friction and thickness must be >= 0');
    }
    this.material = Object.freeze(mat);
    this.nu = nu;
    this.nv = nv;
    this.sheets = options.sheets === 2 ? 2 : 1;
    this.width = options.width;
    this.length = options.length;
    this.maxSubstep = options.maxSubstep !== undefined && options.maxSubstep > 0 ? options.maxSubstep : 1 / 240;
    const per = nu * nv, n = per * this.sheets;
    this.count = n;
    const du = this.width / (nu - 1), dv = this.length / (nv - 1);
    this.du = du;
    this.dv = dv;

    this.x = new Float64Array(3 * n);
    this.p = new Float64Array(3 * n);
    this.vel = new Float64Array(3 * n);
    this.w = new Float64Array(n);
    this.mass = new Float64Array(n);
    this.target = new Float64Array(3 * n);
    this.pinned = new Uint8Array(n);
    this.contact = new Uint8Array(n);
    this.lift = new Uint8Array(n);
    this.cn = new Float64Array(3 * n);
    this.cDepth = new Float64Array(n);
    this.cPull = new Float64Array(n);
    this.cPush = new Float64Array(n);
    this.cBest = new Float64Array(n).fill(-1);
    const edgeU = (k: number) => (k === 0 || k === nu - 1 ? 0.5 : 1);
    const edgeV = (j: number) => (j === 0 || j === nv - 1 ? 0.5 : 1);
    for (let s = 0; s < this.sheets; s++) {
      for (let j = 0; j < nv; j++) {
        for (let k = 0; k < nu; k++) {
          const i = s * per + j * nu + k;
          const q = place(k / (nu - 1), j / (nv - 1), s);
          this.x[3 * i] = finite(q[0], 'placement x');
          this.x[3 * i + 1] = finite(q[1], 'placement y');
          this.x[3 * i + 2] = finite(q[2], 'placement z');
          const m = mat.mass * du * dv * edgeU(k) * edgeV(j);
          this.mass[i] = m;
          this.w[i] = 1 / m;
        }
      }
    }
    this.p.set(this.x);

    // Thread compliance: a column link (length dv) is a strip of width du of a material with
    // tensile stiffness E (N/m), so k = E du / dv; edge strips are half as wide.
    // In compression the same strips have stiffness `compression` instead.
    const E = mat.stretch, Ec = mat.compression;
    this.rowAlpha = new Float64Array(nv);
    this.colAlpha = new Float64Array(nu);
    this.rowAlphaC = new Float64Array(nv);
    this.colAlphaC = new Float64Array(nu);
    for (let j = 0; j < nv; j++) {
      this.rowAlpha[j] = Number.isFinite(E) ? du / (E * dv * edgeV(j)) : 0;
      this.rowAlphaC[j] = Number.isFinite(Ec) ? du / (Ec * dv * edgeV(j)) : 0;
    }
    for (let k = 0; k < nu; k++) {
      this.colAlpha[k] = Number.isFinite(E) ? dv / (E * du * edgeU(k)) : 0;
      this.colAlphaC[k] = Number.isFinite(Ec) ? dv / (Ec * du * edgeU(k)) : 0;
    }
    // Bending: energy B/2 kappa^2 per area, kappa = |d| / h^2, over a strip h long and w wide gives
    // k = B w / h^3 for the vector constraint d.
    const B = mat.bend;
    this.bendOn = B > 0;
    this.rowBendAlpha = new Float64Array(nv);
    this.colBendAlpha = new Float64Array(nu);
    if (this.bendOn) {
      for (let j = 0; j < nv; j++) this.rowBendAlpha[j] = Number.isFinite(B) ? (du * du * du) / (B * dv * edgeV(j)) : 0;
      for (let k = 0; k < nu; k++) this.colBendAlpha[k] = Number.isFinite(B) ? (dv * dv * dv) / (B * du * edgeU(k)) : 0;
    }
    // Shear: two tension-only diagonal springs per cell, each of stiffness `shear` (compliance
    // 1 / shear). Shearing a square cell stretches one of them, so the shear modulus is shear / 2.
    const shearOn = mat.shear > 0;
    const cells = (nu - 1) * (nv - 1) * this.sheets;
    this.shearA = new Int32Array(shearOn ? 2 * cells : 0);
    this.shearB = new Int32Array(shearOn ? 2 * cells : 0);
    this.shearRest = Math.sqrt(du * du + dv * dv);
    this.shearAlpha = shearOn && Number.isFinite(mat.shear) ? 1 / mat.shear : 0;
    if (shearOn) {
      let c = 0;
      for (let s = 0; s < this.sheets; s++) {
        for (let j = 0; j < nv - 1; j++) {
          for (let k = 0; k < nu - 1; k++) {
            const a = s * per + j * nu + k;
            this.shearA[c] = a; this.shearB[c] = a + nu + 1; c++;
            this.shearA[c] = a + 1; this.shearB[c] = a + nu; c++;
          }
        }
      }
    }
    // Seams: the back sheet is laid face down, mirrored in u, so its particle (k, j) sits on the
    // front's (nu - 1 - k, j).
    const welds: number[] = [];
    if (this.sheets === 2) {
      for (let j = 0; j < nv; j++) {
        for (let k = 0; k < nu; k++) {
          if (j !== 0 && j !== nv - 1 && k !== 0 && k !== nu - 1) continue;
          welds.push(j * nu + (nu - 1 - k), per + j * nu + k);
        }
      }
    }
    this.weldA = new Int32Array(welds.length / 2);
    this.weldB = new Int32Array(welds.length / 2);
    this.partner = new Int32Array(n).fill(-1);
    for (let i = 0; i < welds.length / 2; i++) {
      const a = welds[2 * i]!, b = welds[2 * i + 1]!;
      this.weldA[i] = a;
      this.weldB[i] = b;
      this.partner[a] = b;
      this.partner[b] = a;
    }
    this.wLine = new Float64Array(n);
    for (let i = 0; i < n; i++) this.updateLineMobility(i);
    // Triangles, the quads split along alternating diagonals (a checkerboard), so every vertex
    // has a symmetric fan of 8 or 4 triangles: the vertex normals and the volume gradient then
    // have no sideways bias on a curved sheet. Each is wound with normal dPdu x dPdv.
    this.trianglesPerSheet = 2 * (nu - 1) * (nv - 1);
    this.tri = new Uint32Array(3 * this.trianglesPerSheet * this.sheets);
    let t = 0;
    for (let s = 0; s < this.sheets; s++) {
      for (let j = 0; j < nv - 1; j++) {
        for (let k = 0; k < nu - 1; k++) {
          const a = s * per + j * nu + k, b = a + 1, c = a + nu, e = c + 1;
          if (((k + j) & 1) === 0) {
            this.tri[t++] = a; this.tri[t++] = b; this.tri[t++] = c;
            this.tri[t++] = b; this.tri[t++] = e; this.tri[t++] = c;
          } else {
            this.tri[t++] = a; this.tri[t++] = b; this.tri[t++] = e;
            this.tri[t++] = a; this.tri[t++] = e; this.tri[t++] = c;
          }
        }
      }
    }
    const longest = Math.max(nu, nv);
    this.twice = new Uint8Array(this.sheets * (nu + nv));
    this.ln = new Float64Array(3 * longest);
    this.lcp = new Float64Array(longest);
    this.ldp = new Float64Array(longest);
    this.pos = new Float32Array(3 * n);
    this.weld();
    this.x.set(this.p);
    this.sync();
  }

  /** Particle index of column k (across, u) and row j (along, v) of a sheet. */
  index(k: number, j: number, sheet = 0): number {
    return sheet * this.nu * this.nv + j * this.nu + k;
  }

  /** Hold particle i at (x, y, z). A moving pin is followed smoothly over the next step. */
  pin(i: number, x: number, y: number, z: number): void {
    if (!(i >= 0 && i < this.count)) throw new RangeError('pin: no such particle');
    this.pinned[i] = 1;
    this.w[i] = 0;
    this.updateLineMobility(i);
    this.target[3 * i] = finite(x, 'pin x');
    this.target[3 * i + 1] = finite(y, 'pin y');
    this.target[3 * i + 2] = finite(z, 'pin z');
    this.vel[3 * i] = this.vel[3 * i + 1] = this.vel[3 * i + 2] = 0;
  }

  unpin(i: number): void {
    if (!(i >= 0 && i < this.count)) throw new RangeError('unpin: no such particle');
    this.pinned[i] = 0;
    this.w[i] = 1 / this.mass[i]!;
    this.updateLineMobility(i);
  }

  isPinned(i: number): boolean {
    return this.pinned[i] === 1;
  }

  addCollider(c: Collider): void {
    this.colliderList.push(c);
  }

  get colliders(): readonly Collider[] {
    return this.colliderList;
  }

  /**
   * Hold the enclosed volume (m^3) of a closed bag at `volume`, reached from the present volume
   * over `ramp` seconds. `compliance` (m^3 per N/m^2, i.e. m^5/N) makes the filling springy;
   * 0 is incompressible stuffing. Only meaningful for sheets = 2.
   */
  setVolumeTarget(volume: number, compliance = 0, ramp = 0.5): void {
    if (this.sheets !== 2) throw new Error('setVolumeTarget: only a two-sheet bag encloses a volume');
    this.volGoal = Math.max(0, finite(volume, 'volume'));
    this.volNow = this.volume();
    this.volRate = ramp > 0 ? Math.abs(this.volGoal - this.volNow) / ramp : Infinity;
    this.volAlpha = Math.max(0, compliance);
    if (!this.grad) this.grad = new Float64Array(3 * this.count);
  }

  /** The volume target being held, m^3 (0 when there is none). */
  get volumeTarget(): number {
    return this.volGoal;
  }

  /** Enclosed volume of the closed mesh (both sheets), m^3, by the divergence theorem. */
  volume(): number {
    return enclosedVolume(this.x, this.tri);
  }

  /**
   * Advance dt seconds in equal substeps: at least ceil(dt / maxSubstep), more while the cloth is
   * taut or deforming fast (see substepsFor), at most 8 times as many.
   */
  step(dt: number): void {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    const n = this.substepsFor(dt);
    const h = dt / n;
    this.peakTension = 0;
    for (let s = 0; s < n; s++) this.substep(h, n - s);
    this.time += dt;
    this.substepsUsed = n;
    this.lastDt = dt;
    this.sync();
  }

  /**
   * The substep count for a step of dt. The thread solves are Gauss-Newton steps, exact to first
   * order, and they lean on two limits. (1) The thread load K' = T h^2 / (m l) (tension T, particle
   * mass m, link length l), which grows as h^2: a second solve keeps a thread stable up to about
   * KMAX, so from the last step's peak load the count is raised until K' stays under it (a
   * catenary pinned 1.98 m apart with 2 m of strip needs 5 substeps per frame, not 4). (2) The
   * linearisation: no two neighbours may close or part by more than CFL of a link per substep.
   */
  substepsFor(dt: number): number {
    const base = Math.max(1, Math.ceil(dt / this.maxSubstep - 1e-9));
    // Neighbours' relative speed: a cloth falling or swinging as a whole strains no thread.
    const v = this.vel, { nu, nv } = this, per = nu * nv;
    let v2 = 0;
    for (let s = 0; s < this.sheets; s++) {
      for (let j = 0; j < nv; j++) {
        for (let k = 0; k < nu; k++) {
          const a = 3 * (s * per + j * nu + k);
          if (k + 1 < nu) {
            const x = v[a + 3]! - v[a]!, y = v[a + 4]! - v[a + 1]!, z = v[a + 5]! - v[a + 2]!, d = x * x + y * y + z * z;
            if (d > v2) v2 = d;
          }
          if (j + 1 < nv) {
            const b = a + 3 * nu;
            const x = v[b]! - v[a]!, y = v[b + 1]! - v[a + 1]!, z = v[b + 2]! - v[a + 2]!, d = x * x + y * y + z * z;
            if (d > v2) v2 = d;
          }
        }
      }
    }
    let need = Math.ceil((Math.sqrt(v2) * dt) / (CFL * Math.min(this.du, this.dv)) - 1e-9);
    // Thread load K' grows as h^2: from the last step's peak, the count that keeps it under KMAX.
    if (this.substepsUsed > 0 && this.peakTension > 0) {
      const hPrev = this.lastDt / this.substepsUsed;
      need = Math.max(need, Math.ceil((dt / hPrev) * Math.sqrt(this.peakTension / KMAX) - 1e-9));
    }
    return Math.min(8 * base, Math.max(base, need));
  }

  /**
   * Make the start consistent: project threads, seams and colliders without dynamics, then zero
   * the velocities. The scenes call it after placing the cloth.
   */
  relax(iterations = 12): void {
    this.p.set(this.x);
    const h = this.maxSubstep, ih2 = 1 / (h * h);
    for (let it = 0; it < iterations; it++) {
      this.resetContacts();
      this.solveLines(ih2, false);
      this.weld();
      this.collide();
      this.weld();
    }
    this.resetContacts();
    this.lift.fill(0);
    this.x.set(this.p);
    this.vel.fill(0);
    this.sync();
  }

  /** Smooth vertex normals (area weighted, per sheet), unit length. The same array every call. */
  normals(): Float32Array {
    const n = this.count;
    if (!this.nAcc) this.nAcc = new Float64Array(3 * n);
    if (!this.nBuf) this.nBuf = new Float32Array(3 * n);
    const acc = this.nAcc, out = this.nBuf, x = this.x, tri = this.tri;
    acc.fill(0);
    for (let t = 0; t < tri.length; t += 3) {
      const a = 3 * tri[t]!, b = 3 * tri[t + 1]!, c = 3 * tri[t + 2]!;
      const ux = x[b]! - x[a]!, uy = x[b + 1]! - x[a + 1]!, uz = x[b + 2]! - x[a + 2]!;
      const vx = x[c]! - x[a]!, vy = x[c + 1]! - x[a + 1]!, vz = x[c + 2]! - x[a + 2]!;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      acc[a] = acc[a]! + nx; acc[a + 1] = acc[a + 1]! + ny; acc[a + 2] = acc[a + 2]! + nz;
      acc[b] = acc[b]! + nx; acc[b + 1] = acc[b + 1]! + ny; acc[b + 2] = acc[b + 2]! + nz;
      acc[c] = acc[c]! + nx; acc[c + 1] = acc[c + 1]! + ny; acc[c + 2] = acc[c + 2]! + nz;
    }
    for (let i = 0; i < 3 * n; i += 3) {
      const nx = acc[i]!, ny = acc[i + 1]!, nz = acc[i + 2]!;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (l > 0) { out[i] = nx / l; out[i + 1] = ny / l; out[i + 2] = nz / l; }
      else { out[i] = 0; out[i + 1] = 1; out[i + 2] = 0; }
    }
    return out;
  }

  /** Texture coordinates, (u, v) per particle, each sheet over [0, 1]. A new array. */
  uv(): Float32Array {
    const out = new Float32Array(2 * this.count);
    const { nu, nv } = this;
    for (let s = 0; s < this.sheets; s++) {
      for (let j = 0; j < nv; j++) {
        for (let k = 0; k < nu; k++) {
          const i = s * nu * nv + j * nu + k;
          out[2 * i] = k / (nu - 1);
          out[2 * i + 1] = j / (nv - 1);
        }
      }
    }
    return out;
  }

  /** Triangle indices (a new array): all sheets, front first, or one sheet's alone. */
  indices(sheet?: number): Uint32Array {
    if (sheet === undefined) return this.tri.slice();
    if (!(sheet >= 0 && sheet < this.sheets)) throw new RangeError('indices: no such sheet');
    const len = 3 * this.trianglesPerSheet;
    return this.tri.slice(sheet * len, (sheet + 1) * len);
  }

  /** Rest length of the threads between neighbouring particles: [across (u), along (v)]. */
  spacing(): [number, number] {
    return [this.du, this.dv];
  }

  /** Copy of the double-precision positions (the simulation state), xyz per particle. */
  positions(): Float64Array {
    return this.x.slice();
  }

  // ---- the step ----------------------------------------------------------------------------

  private substep(h: number, remaining: number): void {
    this.predict(h, remaining);
    const hasColliders = this.colliderList.length > 0;
    const ih2 = 1 / (h * h);
    if (this.shearA.length) this.solveShear(ih2);
    if (this.bendOn) this.solveBend(ih2);
    if (hasColliders) {
      this.resetContacts();
      this.collide();
      // A contact the threads pulled away from its collider in the last substep is free in this
      // substep's first thread pass (it is still kept outside the collider).
      const cf = this.contact, lift = this.lift;
      for (let i = 0; i < this.count; i++) if (lift[i]) cf[i] = 0;
    }
    if (this.volGoal > 0) this.solveVolume(h, ih2);
    const seams = this.weldA.length > 0;
    if (seams) this.weld();
    this.solveLines(ih2, false);
    if (seams) this.weld();
    if (hasColliders) {
      this.closing = true;
      this.collide();
      this.closing = false;
      this.friction();
      // Friction moved contacts back along the surface; let the threads through loaded contacts
      // settle onto them, holding those nearly still, then keep everything outside the colliders.
      this.solveLines(ih2, true);
      if (seams) this.weld();
      this.collide();
    }
    if (seams) this.weld();
    this.integrate(h);
  }

  private resetContacts(): void {
    this.contact.fill(0);
    this.cDepth.fill(0);
    this.cPull.fill(0);
    this.cPush.fill(0);
    this.cBest.fill(-1);
  }

  private predict(h: number, remaining: number): void {
    const x = this.x, p = this.p, v = this.vel, w = this.w, tg = this.target, pin = this.pinned;
    const gh = GRAVITY * h;
    for (let i = 0; i < this.count; i++) {
      const a = 3 * i;
      if (pin[i]) {
        const f = 1 / remaining;
        p[a] = x[a]! + (tg[a]! - x[a]!) * f;
        p[a + 1] = x[a + 1]! + (tg[a + 1]! - x[a + 1]!) * f;
        p[a + 2] = x[a + 2]! + (tg[a + 2]! - x[a + 2]!) * f;
      } else if (w[i]! > 0) {
        const vy = v[a + 1]! + gh;
        v[a + 1] = vy;
        p[a] = x[a]! + v[a]! * h;
        p[a + 1] = x[a + 1]! + vy * h;
        p[a + 2] = x[a + 2]! + v[a + 2]! * h;
      }
    }
  }

  private integrate(h: number): void {
    const x = this.x, p = this.p, v = this.vel;
    const ih = 1 / h, damp = 1 / (1 + this.material.damping * h);
    const pin = this.pinned, max2 = MAX_SPEED * MAX_SPEED;
    const cf = this.contact, cn = this.cn, rest = -2 * GRAVITY * h;
    for (let i = 0; i < this.count; i++) {
      const a = 3 * i;
      let vx = (p[a]! - x[a]!) * ih, vy = (p[a + 1]! - x[a + 1]!) * ih, vz = (p[a + 2]! - x[a + 2]!) * ih;
      if (!pin[i]) { vx *= damp; vy *= damp; vz *= damp; }
      if (cf[i]) {
        // Resting contact: no bounce slower than gravity adds in two substeps.
        const nx = cn[a]!, ny = cn[a + 1]!, nz = cn[a + 2]!, vn = vx * nx + vy * ny + vz * nz;
        if (vn > 0 && vn < rest) { vx -= vn * nx; vy -= vn * ny; vz -= vn * nz; }
      }
      const s2 = vx * vx + vy * vy + vz * vz;
      if (s2 > max2) { const f = MAX_SPEED / Math.sqrt(s2); vx *= f; vy *= f; vz *= f; }
      v[a] = vx; v[a + 1] = vy; v[a + 2] = vz;
      x[a] = p[a]!; x[a + 1] = p[a + 1]!; x[a + 2] = p[a + 2]!;
    }
  }

  private sync(): void {
    const x = this.x, out = this.pos;
    for (let i = 0; i < x.length; i++) out[i] = x[i]!;
  }

  /**
   * Each row and column of each sheet: one exact linearised solve per thread. In a bag the seam
   * particles are shared: each sheet's threads move them with the pair's combined mass, and the
   * sheets are taken in turn (front, copy the seam to the back, back, copy it to the front).
   */
  private solveLines(ih2: number, held: boolean): void {
    const { nu, nv } = this, per = nu * nv;
    // A Gauss-Newton step leaves out a thread's geometric stiffness (tension over link length), so
    // on its own it treats sideways waves on a taut thread explicitly: linearised about the
    // equilibrium the zigzag mode maps by e' = (1 - K)(e + u h), u' h = e' - e, whose eigenvalues
    // (1 - K) +- sqrt(K (K - 1)) leave the unit disc for K > 4/3, with K = 4 T h^2 / (m l): a
    // single solve is stable for K' = T h^2 / (m l) < 1/3. A thread whose solve reports K' (as
    // w |lambda| / l) above RESOLVE is solved a second time, re-linearised, which brings it close
    // to the exact, implicit projection. It starts taking the second solve above RESOLVE and stops
    // below RESOLVE / 2, so a thread near the threshold does not flip from substep to substep.
    const twice = this.twice;
    for (let s = 0; s < this.sheets; s++) {
      const base = s * per, li = s * (nu + nv);
      for (let j = 0; j < nv; j++) {
        const a = this.rowAlpha[j]! * ih2, c = this.rowAlphaC[j]! * ih2, at = base + j * nu;
        const t = this.solveLine(at, 1, nu, this.du, a, c, held);
        if (!held) twice[li + j] = t > RESOLVE ? 1 : t < 0.5 * RESOLVE ? 0 : twice[li + j]!;
        if (!held && twice[li + j]) this.solveLine(at, 1, nu, this.du, a, c, held);
      }
      for (let k = 0; k < nu; k++) {
        const a = this.colAlpha[k]! * ih2, c = this.colAlphaC[k]! * ih2, at = base + k, idx = li + nv + k;
        const t = this.solveLine(at, nu, nv, this.dv, a, c, held);
        if (!held) twice[idx] = t > RESOLVE ? 1 : t < 0.5 * RESOLVE ? 0 : twice[idx]!;
        if (!held && twice[idx]) this.solveLine(at, nu, nv, this.dv, a, c, held);
      }
      if (this.sheets === 2) this.copySeam(s === 0);
    }
    if (this.sheets === 2) {
      // The seam threads are shared by both sheets and were last moved by the cross threads that
      // end on them: solve them once more (in the held pass too, loaded or not), then hand the
      // seam to the back.
      this.solveLine(0, 1, nu, this.du, this.rowAlpha[0]! * ih2, this.rowAlphaC[0]! * ih2, held, true);
      this.solveLine((nv - 1) * nu, 1, nu, this.du, this.rowAlpha[nv - 1]! * ih2, this.rowAlphaC[nv - 1]! * ih2, held, true);
      this.solveLine(0, nu, nv, this.dv, this.colAlpha[0]! * ih2, this.colAlphaC[0]! * ih2, held, true);
      this.solveLine(nu - 1, nu, nv, this.dv, this.colAlpha[nu - 1]! * ih2, this.colAlphaC[nu - 1]! * ih2, held, true);
      this.copySeam(true);
    }
  }

  /** Copy the seam positions front to back (or back to front). */
  private copySeam(toBack: boolean): void {
    const p = this.p, A = toBack ? this.weldA : this.weldB, B = toBack ? this.weldB : this.weldA;
    for (let c = 0; c < A.length; c++) {
      const a = 3 * A[c]!, b = 3 * B[c]!;
      p[b] = p[a]!; p[b + 1] = p[a + 1]!; p[b + 2] = p[a + 2]!;
    }
  }

  /** Inverse masses for the thread solves: a seam copy moves with its pair's combined mass. */
  private updateLineMobility(i: number): void {
    const j = this.partner[i]!, wi = this.w[i]!;
    if (j < 0) { this.wLine[i] = wi; return; }
    const wj = this.w[j]!, wc = wi > 0 && wj > 0 ? (wi * wj) / (wi + wj) : 0;
    this.wLine[i] = wc;
    this.wLine[j] = wc;
  }

  /**
   * One thread: particles start, start + stride, ... (count of them), links of rest length
   * `rest`, compliance aT in tension and aC in compression (both already divided by h^2), each
   * link taking the one its present length calls for. Solves (J W J^T + aT) dl = -C, a tridiagonal
   * system, by the Thomas algorithm, and moves the particles by W J^T dl. W is the diagonal of
   * inverse masses, except at contacts: in the first pass a contact keeps only NORMAL_GIVE of its
   * mobility along the normal (W = w (I - (1 - NORMAL_GIVE) c c^T)); in the second (`held`) pass it
   * keeps HELD_GIVE in every direction, and threads that touch nothing are skipped.
   */
  private solveLine(
    start: number, stride: number, count: number, rest: number, aT: number, aC: number, held: boolean, always = false,
  ): number {
    const p = this.p, w = this.wLine, cf = this.contact, cn = this.cn;
    const ln = this.ln, cp = this.lcp, dp = this.ldp;
    const nl = count - 1, s3 = 3 * stride, soft = 1 / (SOFTEN * rest);
    let any = 0;
    for (let q = 0, i = start; q < count; q++, i += stride) any |= cf[i]!;
    // Held pass: only threads through a contact that friction or the collider has moved.
    if (held && !always && !(any & MOVED)) return 0;
    if (!(held ? any & LOADED : any)) return this.solvePlain(start, stride, count, rest, aT, aC);
    const BLOCK = 1 - NORMAL_GIVE;
    // Link 0: direction n and violation C.
    let nx = 0, ny = 0, nz = 0, C = 0;
    {
      const a = 3 * start, b = a + s3;
      const dx = p[b]! - p[a]!, dy = p[b + 1]! - p[a + 1]!, dz = p[b + 2]! - p[a + 2]!;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (len > TINY) { const il = 1 / len; nx = dx * il; ny = dy * il; nz = dz * il; }
      C = len - rest;
    }
    ln[0] = nx; ln[1] = ny; ln[2] = nz;
    // Forward elimination, computing link k + 1 as it goes. Row k of the system:
    // diag n_k.W0.n_k + n_k.W1.n_k + aT, coupling to row k + 1: -n_k.W1.n_{k+1}.
    // A first-pass contact's a.W.b = w (a.b - BLOCK (a.c)(b.c)); a held one's is HELD_GIVE w a.b.
    let sub = 0, prevC = 0, prevD = 0;
    let i0 = start, w0 = held && cf[i0]! & LOADED ? HELD_GIVE * w[i0]! : w[i0]!;
    for (let k = 0; k < nl; k++) {
      const i1 = i0 + stride, m1 = cf[i1]!;
      const w1 = held && m1 & LOADED ? HELD_GIVE * w[i1]! : w[i1]!;
      const nn = nx * nx + ny * ny + nz * nz;
      let q0 = w0 * nn, q1 = w1 * nn;
      if (!held && cf[i0] && w0 > 0) {
        const c = 3 * i0, an = nx * cn[c]! + ny * cn[c + 1]! + nz * cn[c + 2]!;
        q0 -= w0 * BLOCK * an * an;
      }
      let cx = 0, cy = 0, cz = 0, an1 = 0;
      const touching = !held && m1 !== 0 && w1 > 0;
      if (touching) {
        const c = 3 * i1;
        cx = cn[c]!; cy = cn[c + 1]!; cz = cn[c + 2]!;
        an1 = nx * cx + ny * cy + nz * cz;
        q1 -= w1 * BLOCK * an1 * an1;
      }
      let off = 0, mx = 0, my = 0, mz = 0, Cn = 0;
      if (k + 1 < nl) {
        const a = 3 * i1, b = a + s3;
        const dx = p[b]! - p[a]!, dy = p[b + 1]! - p[a + 1]!, dz = p[b + 2]! - p[a + 2]!;
        const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (len > TINY) { const il = 1 / len; mx = dx * il; my = dy * il; mz = dz * il; }
        Cn = len - rest;
        const o = 3 * k + 3;
        ln[o] = mx; ln[o + 1] = my; ln[o + 2] = mz;
        let m = nx * mx + ny * my + nz * mz;
        if (touching) m -= BLOCK * an1 * (mx * cx + my * cy + mz * cz);
        off = -w1 * m;
      }
      // Compliance: aT in tension, easing into aC over the first SOFTEN of compression (a hard
      // switch at zero strain lets a link chatter between the two from one substep to the next).
      const a = C >= 0 ? aT : aT + (aC - aT) * Math.min(1, -C * soft);
      const denom = q0 + q1 + a - sub * prevC;
      let c = 0, dd = 0;
      if (denom > TINY * (w0 + w1 + 1)) {
        const id = 1 / denom;
        c = off * id;
        dd = (-C - sub * prevD) * id;
      }
      cp[k] = c; dp[k] = dd;
      prevC = c; prevD = dd; sub = off;
      nx = mx; ny = my; nz = mz; C = Cn; i0 = i1; w0 = w1;
    }
    // Back substitution, moving particle k + 1 as soon as l_k and l_{k+1} are known:
    // dp_q = W_q (n_{q-1} l_{q-1} - n_q l_q).
    let next = 0, tension = 0; // l_{k+1}; the largest w |l_k|
    for (let k = nl - 1; k >= -1; k--) {
      const lk = k >= 0 ? dp[k]! - cp[k]! * next : 0;
      const q = k + 1, i = start + q * stride;
      let wi = w[i]!;
      const tk = (lk < 0 ? -lk : lk) * wi;
      if (tk > tension) tension = tk;
      if (wi !== 0) {
        let gx = 0, gy = 0, gz = 0;
        if (k >= 0) { const b = 3 * k; gx = ln[b]! * lk; gy = ln[b + 1]! * lk; gz = ln[b + 2]! * lk; }
        if (q < nl) { const b = 3 * q; gx -= ln[b]! * next; gy -= ln[b + 1]! * next; gz -= ln[b + 2]! * next; }
        if (held) {
          if (cf[i]! & LOADED) wi *= HELD_GIVE;
        } else if (cf[i]) {
          this.hold(i, wi * gx, wi * gy, wi * gz);
          next = lk;
          continue;
        }
        const a = 3 * i;
        p[a] = p[a]! + wi * gx; p[a + 1] = p[a + 1]! + wi * gy; p[a + 2] = p[a + 2]! + wi * gz;
      }
      next = lk;
    }
    tension /= rest;
    if (tension > this.peakTension) this.peakTension = tension;
    return tension;
  }

  /** solveLine for a thread that touches nothing (the common case): the same solve, no contacts. */
  private solvePlain(start: number, stride: number, count: number, rest: number, aT: number, aC: number): number {
    const p = this.p, w = this.wLine, ln = this.ln, cp = this.lcp, dp = this.ldp;
    const nl = count - 1, s3 = 3 * stride, soft = 1 / (SOFTEN * rest);
    let nx = 0, ny = 0, nz = 0, C = 0;
    {
      const a = 3 * start, b = a + s3;
      const dx = p[b]! - p[a]!, dy = p[b + 1]! - p[a + 1]!, dz = p[b + 2]! - p[a + 2]!;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (len > TINY) { const il = 1 / len; nx = dx * il; ny = dy * il; nz = dz * il; }
      C = len - rest;
    }
    ln[0] = nx; ln[1] = ny; ln[2] = nz;
    let sub = 0, prevC = 0, prevD = 0, a1 = 3 * start, w0 = w[start]!;
    for (let k = 0; k < nl; k++) {
      a1 += s3;
      const w1 = w[a1 / 3]!;
      const nn = nx * nx + ny * ny + nz * nz;
      let off = 0, mx = 0, my = 0, mz = 0, Cn = 0;
      if (k + 1 < nl) {
        const b = a1 + s3;
        const dx = p[b]! - p[a1]!, dy = p[b + 1]! - p[a1 + 1]!, dz = p[b + 2]! - p[a1 + 2]!;
        const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (len > TINY) { const il = 1 / len; mx = dx * il; my = dy * il; mz = dz * il; }
        Cn = len - rest;
        const o = 3 * k + 3;
        ln[o] = mx; ln[o + 1] = my; ln[o + 2] = mz;
        off = -w1 * (nx * mx + ny * my + nz * mz);
      }
      const a = C >= 0 ? aT : aT + (aC - aT) * Math.min(1, -C * soft);
      const denom = (w0 + w1) * nn + a - sub * prevC;
      let c = 0, dd = 0;
      if (denom > TINY * (w0 + w1 + 1)) {
        const id = 1 / denom;
        c = off * id;
        dd = (-C - sub * prevD) * id;
      }
      cp[k] = c; dp[k] = dd;
      prevC = c; prevD = dd; sub = off;
      nx = mx; ny = my; nz = mz; C = Cn; w0 = w1;
    }
    let next = 0, tension = 0;
    for (let k = nl - 1; k >= -1; k--) {
      const lk = k >= 0 ? dp[k]! - cp[k]! * next : 0;
      const q = k + 1, i = start + q * stride, wi = w[i]!;
      const tk = (lk < 0 ? -lk : lk) * wi;
      if (tk > tension) tension = tk;
      if (wi !== 0) {
        let gx = 0, gy = 0, gz = 0;
        if (k >= 0) { const b = 3 * k; gx = ln[b]! * lk; gy = ln[b + 1]! * lk; gz = ln[b + 2]! * lk; }
        if (q < nl) { const b = 3 * q; gx -= ln[b]! * next; gy -= ln[b + 1]! * next; gz -= ln[b + 2]! * next; }
        const a = 3 * i;
        p[a] = p[a]! + wi * gx; p[a + 1] = p[a + 1]! + wi * gy; p[a + 2] = p[a + 2]! + wi * gz;
      }
      next = lk;
    }
    tension /= rest;
    if (tension > this.peakTension) this.peakTension = tension;
    return tension;
  }

  /**
   * Move contact particle i by (dx, dy, dz) as far as its contact allows: all but NORMAL_GIVE of
   * the normal travel is held back, inward travel booked as load on the collider (for friction),
   * outward travel as pull. Held travel is never handed back in the same substep: the solve
   * counted the particle as held, and replaying its travel would add energy. A contact pulled off
   * on balance is let go in the next substep instead (see friction()).
   */
  private hold(i: number, dx: number, dy: number, dz: number): void {
    const p = this.p, cn = this.cn, a = 3 * i;
    const ux = cn[a]!, uy = cn[a + 1]!, uz = cn[a + 2]!;
    const held = (1 - NORMAL_GIVE) * (dx * ux + dy * uy + dz * uz);
    if (held < 0) this.cDepth[i] = this.cDepth[i]! - held;
    else this.cPull[i] = this.cPull[i]! + held;
    p[a] = p[a]! + dx - held * ux; p[a + 1] = p[a + 1]! + dy - held * uy; p[a + 2] = p[a + 2]! + dz - held * uz;
  }

  private solveShear(ih2: number): void {
    const p = this.p, w = this.w, A = this.shearA, Bv = this.shearB;
    const rest = this.shearRest, aT = this.shearAlpha * ih2;
    for (let c = 0; c < A.length; c++) {
      const i0 = A[c]!, i1 = Bv[c]!;
      const w0 = w[i0]!, w1 = w[i1]!;
      const denom = w0 + w1 + aT;
      if (!(denom > 0)) continue;
      const a = 3 * i0, b = 3 * i1;
      const dx = p[b]! - p[a]!, dy = p[b + 1]! - p[a + 1]!, dz = p[b + 2]! - p[a + 2]!;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      // Tension only: a diagonal that pushes would brace cloth that should buckle (and does, where
      // a cushion cover gathers at its seams); shearing a cell always stretches one diagonal.
      if (len <= rest) continue;
      const s = (len - rest) / (denom * len);
      const s0 = w0 * s, s1 = w1 * s;
      p[a] = p[a]! + s0 * dx; p[a + 1] = p[a + 1]! + s0 * dy; p[a + 2] = p[a + 2]! + s0 * dz;
      p[b] = p[b]! - s1 * dx; p[b + 1] = p[b + 1]! - s1 * dy; p[b + 2] = p[b + 2]! - s1 * dz;
    }
  }

  private solveBend(ih2: number): void {
    const { nu, nv } = this, per = nu * nv;
    for (let s = 0; s < this.sheets; s++) {
      const base = s * per;
      for (let j = 0; j < nv; j++) this.bendLine(base + j * nu, 1, nu, this.rowBendAlpha[j]! * ih2);
      for (let k = 0; k < nu; k++) this.bendLine(base + k, nu, nv, this.colBendAlpha[k]! * ih2);
    }
  }

  /**
   * Bending along one thread: for each interior particle the vector constraint
   * d = x[i-1] - 2 x[i] + x[i+1] = 0 with compliance aT (linear, so one step is exact).
   */
  private bendLine(start: number, stride: number, count: number, aT: number): void {
    const p = this.p, w = this.w, s3 = 3 * stride;
    for (let q = 1; q < count - 1; q++) {
      const i1 = start + q * stride, i0 = i1 - stride, i2 = i1 + stride;
      const w0 = w[i0]!, w1 = w[i1]!, w2 = w[i2]!;
      const denom = w0 + 4 * w1 + w2 + aT;
      if (!(denom > 0)) continue;
      const b = 3 * i1, a = b - s3, c = b + s3;
      const s = 1 / denom;
      const dx = (p[a]! - 2 * p[b]! + p[c]!) * s;
      const dy = (p[a + 1]! - 2 * p[b + 1]! + p[c + 1]!) * s;
      const dz = (p[a + 2]! - 2 * p[b + 2]! + p[c + 2]!) * s;
      p[a] = p[a]! - w0 * dx; p[a + 1] = p[a + 1]! - w0 * dy; p[a + 2] = p[a + 2]! - w0 * dz;
      const w12 = 2 * w1;
      p[b] = p[b]! + w12 * dx; p[b + 1] = p[b + 1]! + w12 * dy; p[b + 2] = p[b + 2]! + w12 * dz;
      p[c] = p[c]! - w2 * dx; p[c + 1] = p[c + 1]! - w2 * dy; p[c + 2] = p[c + 2]! - w2 * dz;
    }
  }

  /** Global volume constraint V(p) = target, one XPBD step, with contacts blocked as in the threads. */
  private solveVolume(h: number, ih2: number): void {
    const grad = this.grad;
    if (!grad) return;
    if (this.volNow !== this.volGoal) {
      const stepV = this.volRate * h;
      if (this.volNow < this.volGoal) this.volNow = Math.min(this.volGoal, this.volNow + stepV);
      else this.volNow = Math.max(this.volGoal, this.volNow - stepV);
    }
    const p = this.p, w = this.w, tri = this.tri, n = this.count;
    const cf = this.contact, cn = this.cn;
    let ox = 0, oy = 0, oz = 0;
    for (let i = 0; i < 3 * n; i += 3) { ox += p[i]!; oy += p[i + 1]!; oz += p[i + 2]!; }
    ox /= n; oy /= n; oz /= n;
    grad.fill(0);
    let V6 = 0;
    for (let t = 0; t < tri.length; t += 3) {
      const ia = 3 * tri[t]!, ib = 3 * tri[t + 1]!, ic = 3 * tri[t + 2]!;
      const ax = p[ia]! - ox, ay = p[ia + 1]! - oy, az = p[ia + 2]! - oz;
      const bx = p[ib]! - ox, by = p[ib + 1]! - oy, bz = p[ib + 2]! - oz;
      const cx = p[ic]! - ox, cy = p[ic + 1]! - oy, cz = p[ic + 2]! - oz;
      const bcx = by * cz - bz * cy, bcy = bz * cx - bx * cz, bcz = bx * cy - by * cx;
      V6 += ax * bcx + ay * bcy + az * bcz;
      grad[ia] = grad[ia]! + bcx; grad[ia + 1] = grad[ia + 1]! + bcy; grad[ia + 2] = grad[ia + 2]! + bcz;
      grad[ib] = grad[ib]! + (cy * az - cz * ay); grad[ib + 1] = grad[ib + 1]! + (cz * ax - cx * az); grad[ib + 2] = grad[ib + 2]! + (cx * ay - cy * ax);
      grad[ic] = grad[ic]! + (ay * bz - az * by); grad[ic + 1] = grad[ic + 1]! + (az * bx - ax * bz); grad[ic + 2] = grad[ic + 2]! + (ax * by - ay * bx);
    }
    // A welded pair is one particle: both copies take the summed gradient and the pair's combined
    // inverse mass (otherwise much of each step only opens the seam, and the weld shuts it again).
    const A = this.weldA, B = this.weldB, partner = this.partner;
    for (let c = 0; c < A.length; c++) {
      const a = 3 * A[c]!, b = 3 * B[c]!;
      const gx = grad[a]! + grad[b]!, gy = grad[a + 1]! + grad[b + 1]!, gz = grad[a + 2]! + grad[b + 2]!;
      grad[a] = gx; grad[a + 1] = gy; grad[a + 2] = gz;
      grad[b] = gx; grad[b + 1] = gy; grad[b + 2] = gz;
    }
    const mobility = (i: number): number => {
      const wi = w[i]!, j = partner[i]!;
      if (j < 0) return wi;
      const wj = w[j]!;
      return wi > 0 && wj > 0 ? (wi * wj) / (wi + wj) : 0;
    };
    // grad holds 6 dV/dp. C = V - target.
    const C = V6 / 6 - this.volNow;
    let denom = 0;
    for (let i = 0; i < n; i++) {
      const wi = mobility(i);
      if (wi === 0) continue;
      const a = 3 * i, gx = grad[a]!, gy = grad[a + 1]!, gz = grad[a + 2]!;
      let g2 = gx * gx + gy * gy + gz * gz;
      if (cf[i]) { const gn = gx * cn[a]! + gy * cn[a + 1]! + gz * cn[a + 2]!; g2 -= (1 - NORMAL_GIVE) * gn * gn; }
      denom += partner[i]! < 0 ? wi * g2 : 0.5 * wi * g2; // a pair counts once
    }
    denom = denom / 36 + this.volAlpha * ih2;
    if (!(denom > 0)) return;
    const dl = -C / denom / 6; // the 1/6 turns grad back into dV/dp
    for (let i = 0; i < n; i++) {
      const wi = mobility(i);
      if (wi === 0) continue;
      const a = 3 * i, f = wi * dl;
      if (cf[i]) this.hold(i, grad[a]! * f, grad[a + 1]! * f, grad[a + 2]! * f);
      else { p[a] = p[a]! + grad[a]! * f; p[a + 1] = p[a + 1]! + grad[a + 1]! * f; p[a + 2] = p[a + 2]! + grad[a + 2]! * f; }
    }
  }

  /** Seams: each welded pair moves to its mass-weighted mean (an exact zero-length constraint). */
  private weld(): void {
    const p = this.p, w = this.w, A = this.weldA, Bw = this.weldB;
    for (let c = 0; c < A.length; c++) {
      const i0 = A[c]!, i1 = Bw[c]!;
      const w0 = w[i0]!, w1 = w[i1]!, s = w0 + w1;
      const a = 3 * i0, b = 3 * i1;
      if (s === 0) continue;
      const f0 = w1 / s, f1 = w0 / s;
      const mx = p[a]! * f0 + p[b]! * f1, my = p[a + 1]! * f0 + p[b + 1]! * f1, mz = p[a + 2]! * f0 + p[b + 2]! * f1;
      p[a] = mx; p[a + 1] = my; p[a + 2] = mz;
      p[b] = mx; p[b + 1] = my; p[b + 2] = mz;
    }
  }

  /** Record a contact of particle i: outward normal n, penetration pen (the travel pushed out). */
  private touch(i: number, nx: number, ny: number, nz: number, pen: number): void {
    this.cDepth[i] = this.cDepth[i]! + pen;
    if (this.closing) this.cPush[i] = this.cPush[i]! + pen;
    if (!this.contact[i] || pen > this.cBest[i]!) {
      this.cBest[i] = pen;
      const a = 3 * i;
      this.cn[a] = nx; this.cn[a + 1] = ny; this.cn[a + 2] = nz;
      if (!this.contact[i]) this.contact[i] = 1;
    }
  }

  /** Push every particle out of every collider to the cloth thickness, recording the contacts. */
  private collide(): void {
    const p = this.p, w = this.w, n = this.count, t = this.material.thickness;
    for (const col of this.colliderList) {
      switch (col.kind) {
        case 'plane': {
          const top = col.y + t;
          for (let i = 0; i < n; i++) {
            if (w[i] === 0) continue;
            const y = p[3 * i + 1]!;
            if (y >= top) continue;
            p[3 * i + 1] = top;
            this.touch(i, 0, 1, 0, top - y);
          }
          break;
        }
        case 'sphere': {
          const [cx, cy, cz] = col.centre, R = col.radius + t, R2 = R * R;
          for (let i = 0; i < n; i++) {
            if (w[i] === 0) continue;
            const a = 3 * i;
            const dx = p[a]! - cx, dy = p[a + 1]! - cy, dz = p[a + 2]! - cz;
            if (dx > R || dx < -R || dy > R || dy < -R || dz > R || dz < -R) continue;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 >= R2) continue;
            this.pushRound(i, dx, dy, dz, d2, R);
          }
          break;
        }
        case 'capsule': {
          const [ax, ay, az] = col.a, [bx, by, bz] = col.b;
          const ex = bx - ax, ey = by - ay, ez = bz - az, e2 = ex * ex + ey * ey + ez * ez;
          const R = col.radius + t, R2 = R * R;
          const x0 = Math.min(ax, bx) - R, x1 = Math.max(ax, bx) + R;
          const y0 = Math.min(ay, by) - R, y1 = Math.max(ay, by) + R;
          const z0 = Math.min(az, bz) - R, z1 = Math.max(az, bz) + R;
          for (let i = 0; i < n; i++) {
            if (w[i] === 0) continue;
            const a = 3 * i, qx = p[a]!, qy = p[a + 1]!, qz = p[a + 2]!;
            if (qx < x0 || qx > x1 || qy < y0 || qy > y1 || qz < z0 || qz > z1) continue;
            const px = qx - ax, py = qy - ay, pz = qz - az;
            let s = e2 > 0 ? (px * ex + py * ey + pz * ez) / e2 : 0;
            s = s < 0 ? 0 : s > 1 ? 1 : s;
            const dx = px - s * ex, dy = py - s * ey, dz = pz - s * ez;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 >= R2) continue;
            this.pushRound(i, dx, dy, dz, d2, R);
          }
          break;
        }
        case 'box': {
          const [cx, cy, cz] = col.centre, [hx, hy, hz] = col.half, r = col.radius;
          const ex = Math.max(0, hx - r), ey = Math.max(0, hy - r), ez = Math.max(0, hz - r);
          const reach = r + t;
          for (let i = 0; i < n; i++) {
            if (w[i] === 0) continue;
            const a = 3 * i;
            const qx = p[a]! - cx, qy = p[a + 1]! - cy, qz = p[a + 2]! - cz;
            const sx = qx < 0 ? -1 : 1, sy = qy < 0 ? -1 : 1, sz = qz < 0 ? -1 : 1;
            const dx = qx * sx - ex, dy = qy * sy - ey, dz = qz * sz - ez;
            if (dx >= reach || dy >= reach || dz >= reach) continue;
            if (dx > 0 || dy > 0 || dz > 0) {
              // Outside the inner box: the nearest point is on a face, an edge or a corner rounding.
              const ox = dx > 0 ? dx : 0, oy = dy > 0 ? dy : 0, oz = dz > 0 ? dz : 0;
              const d2 = ox * ox + oy * oy + oz * oz;
              if (d2 >= reach * reach) continue;
              const d = Math.sqrt(d2), pen = reach - d;
              const nx = (sx * ox) / d, ny = (sy * oy) / d, nz = (sz * oz) / d;
              p[a] = p[a]! + nx * pen; p[a + 1] = p[a + 1]! + ny * pen; p[a + 2] = p[a + 2]! + nz * pen;
              this.touch(i, nx, ny, nz, pen);
            } else if (dx >= dy && dx >= dz) {
              const pen = reach - dx;
              p[a] = p[a]! + sx * pen; this.touch(i, sx, 0, 0, pen);
            } else if (dy >= dz) {
              const pen = reach - dy;
              p[a + 1] = p[a + 1]! + sy * pen; this.touch(i, 0, sy, 0, pen);
            } else {
              const pen = reach - dz;
              p[a + 2] = p[a + 2]! + sz * pen; this.touch(i, 0, 0, sz, pen);
            }
          }
          break;
        }
      }
    }
  }

  /** Particle i is at offset d from the nearest point of a core (sphere centre, capsule axis): keep it R away. */
  private pushRound(i: number, dx: number, dy: number, dz: number, d2: number, R: number): void {
    const p = this.p, a = 3 * i;
    let nx = 0, ny = 1, nz = 0, d = 0;
    if (d2 > TINY * TINY) { d = Math.sqrt(d2); nx = dx / d; ny = dy / d; nz = dz / d; }
    const pen = R - d;
    p[a] = p[a]! + nx * pen; p[a + 1] = p[a + 1]! + ny * pen; p[a + 2] = p[a + 2]! + nz * pen;
    this.touch(i, nx, ny, nz, pen);
  }

  /**
   * Coulomb friction on positions: a contact's tangential travel this substep is cut by up to mu
   * times its normal load (the inward travel the collider took: pushed out, or held back in the
   * solves). Cut completely, the particle has stuck (static friction); otherwise it slides on.
   */
  private friction(): void {
    const mu = this.material.friction;
    const p = this.p, x = this.x, cf = this.contact, cn = this.cn, cd = this.cDepth, w = this.w;
    const pull = this.cPull, lift = this.lift;
    const push = this.cPush;
    for (let i = 0; i < this.count; i++) {
      if (!cf[i] || w[i] === 0) { lift[i] = 0; continue; }
      const D = cd[i]!;
      lift[i] = pull[i]! > D ? 1 : 0;
      // The flags tell the second thread pass what to do: LOADED contacts are held in it, and only
      // threads through a contact MOVED since the first pass need it at all.
      const moved = push[i]! > SETTLED ? MOVED : 0;
      if (lift[i] || !(D > 0)) { cf[i] = TOUCHING | moved; continue; }
      cf[i] = TOUCHING | LOADED | moved;
      if (!(mu > 0)) continue;
      const a = 3 * i;
      const nx = cn[a]!, ny = cn[a + 1]!, nz = cn[a + 2]!;
      const dx = p[a]! - x[a]!, dy = p[a + 1]! - x[a + 1]!, dz = p[a + 2]! - x[a + 2]!;
      const dn = dx * nx + dy * ny + dz * nz;
      const tx = dx - dn * nx, ty = dy - dn * ny, tz = dz - dn * nz;
      const t2 = tx * tx + ty * ty + tz * tz;
      if (t2 === 0) continue;
      const lim = mu * D;
      const f = t2 <= lim * lim ? 1 : lim / Math.sqrt(t2);
      p[a] = p[a]! - f * tx; p[a + 1] = p[a + 1]! - f * ty; p[a + 2] = p[a + 2]! - f * tz;
      if (f * f * t2 > SETTLED * SETTLED) cf[i] = cf[i]! | MOVED;
    }
  }

  /** Relative stretch of every warp and weft link: the largest (len - rest) / rest, and the most negative. */
  threadStrain(): { max: number; min: number } {
    const { nu, nv } = this, x = this.x, per = nu * nv;
    let max = -Infinity, min = Infinity;
    const link = (i0: number, i1: number, rest: number) => {
      const a = 3 * i0, b = 3 * i1;
      const dx = x[b]! - x[a]!, dy = x[b + 1]! - x[a + 1]!, dz = x[b + 2]! - x[a + 2]!;
      const e = Math.sqrt(dx * dx + dy * dy + dz * dz) / rest - 1;
      if (e > max) max = e;
      if (e < min) min = e;
    };
    for (let s = 0; s < this.sheets; s++) {
      for (let j = 0; j < nv; j++) {
        for (let k = 0; k < nu; k++) {
          const i = s * per + j * nu + k;
          if (k + 1 < nu) link(i, i + 1, this.du);
          if (j + 1 < nv) link(i, i + nu, this.dv);
        }
      }
    }
    return { max, min };
  }
}

// ---- helpers and checks --------------------------------------------------------------------

/** Step a cloth for `seconds` at a fixed dt (default 1/60 s). Returns the number of steps. */
export function settle(cloth: Cloth, seconds: number, dt = 1 / 60): number {
  // A zero, negative or infinite step would never finish.
  if (!(Number.isFinite(dt) && dt > 0 && Number.isFinite(seconds) && seconds >= 0)) throw new RangeError(`settle needs a positive step and a finite time (dt ${dt}, seconds ${seconds})`);
  const steps = Math.max(0, Math.round(seconds / dt));
  for (let s = 0; s < steps; s++) cloth.step(dt);
  return steps;
}

/** The largest relative stretch of any warp or weft link, (length - rest) / rest. */
export function maxStretch(cloth: Cloth): number {
  return cloth.threadStrain().max;
}

/** The fastest particle's speed, m/s. */
export function maxSpeed(cloth: Cloth): number {
  const v = cloth.vel;
  let m = 0;
  for (let i = 0; i < v.length; i += 3) {
    const s = v[i]! * v[i]! + v[i + 1]! * v[i + 1]! + v[i + 2]! * v[i + 2]!;
    if (s > m) m = s;
  }
  return Math.sqrt(m);
}

/** Kinetic energy, joules. */
export function kineticEnergy(cloth: Cloth): number {
  const v = cloth.vel, m = cloth.mass;
  let e = 0;
  for (let i = 0; i < cloth.count; i++) {
    const a = 3 * i;
    e += 0.5 * m[i]! * (v[a]! * v[a]! + v[a + 1]! * v[a + 1]! + v[a + 2]! * v[a + 2]!);
  }
  return e;
}

/**
 * Volume enclosed by a closed triangle mesh, by the divergence theorem: the sum over triangles of
 * a . (b x c) / 6, taken about the mean vertex for accuracy. Positive for outward-facing triangles.
 */
export function enclosedVolume(pos: ArrayLike<number>, indices: ArrayLike<number>): number {
  const nv = Math.floor(pos.length / 3);
  if (nv === 0) return 0;
  let ox = 0, oy = 0, oz = 0;
  for (let i = 0; i < 3 * nv; i += 3) { ox += pos[i]!; oy += pos[i + 1]!; oz += pos[i + 2]!; }
  ox /= nv; oy /= nv; oz /= nv;
  let v6 = 0;
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const a = 3 * indices[t]!, b = 3 * indices[t + 1]!, c = 3 * indices[t + 2]!;
    const ax = pos[a]! - ox, ay = pos[a + 1]! - oy, az = pos[a + 2]! - oz;
    const bx = pos[b]! - ox, by = pos[b + 1]! - oy, bz = pos[b + 2]! - oz;
    const cx = pos[c]! - ox, cy = pos[c + 1]! - oy, cz = pos[c + 2]! - oz;
    v6 += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  }
  return v6 / 6;
}

/**
 * The catenary parameter a for a chain of the given length hung between two points at the same
 * height `span` apart: the root of length = 2 a sinh(span / 2a), by bisection on z = span / 2a.
 */
export function catenaryParameter(span: number, length: number): number {
  if (!(span > 0 && length > span)) throw new RangeError('catenary needs length > span > 0');
  const r = length / span; // sinh(z) / z = r, increasing in z
  let lo = 0, hi = 1;
  while (Math.sinh(hi) / hi < r) hi *= 2;
  for (let it = 0; it < 200 && hi - lo > 1e-15 * hi; it++) {
    const mid = 0.5 * (lo + hi);
    if (mid === 0 || Math.sinh(mid) / mid < r) lo = mid;
    else hi = mid;
  }
  return span / (lo + hi);
}

export interface CatenaryOptions extends Partial<Material> {
  /** Horizontal distance between the pins, m (default 1.5). */
  span?: number;
  /** Strip length, m (default 2). */
  length?: number;
  /** Strip width, m (default 0.04); three particles across. */
  width?: number;
  /** Particles along the strip (default 81). */
  nv?: number;
  /** Settling time, s (default 20). */
  seconds?: number;
  maxSubstep?: number;
}

export interface CatenaryResult {
  span: number;
  length: number;
  /** Catenary parameter, m: y = a cosh(x / a) + c through the pins. */
  a: number;
  /** Largest distance of the settled centreline from the catenary, as a fraction of the span. */
  maxDeviation: number;
  /** Depth of the lowest centreline particle below the pins, m. */
  sag: number;
  /** a (cosh(span / 2a) - 1), m. */
  sagExpected: number;
  /** Settled length of the centreline, m (the threads' own stretch shows here). */
  arcLength: number;
  /** Fastest particle at the end, m/s. */
  maxSpeed: number;
  /** Settled centreline, (x, y) pairs, for plotting against the curve. */
  centreline: Float64Array;
}

/**
 * CATENARY. A narrow strip (nu = 3) with no bending stiffness, pinned by both end rows at the
 * same height with a span shorter than its length, released from a V shape and left to settle.
 * Its centreline must lie on the catenary of the same length through the two pins.
 */
export function catenaryCheck(opts: CatenaryOptions = {}): CatenaryResult {
  const span = opts.span ?? 1.5, length = opts.length ?? 2, width = opts.width ?? 0.04;
  const nv = Math.max(5, Math.floor(opts.nv ?? 81)), seconds = opts.seconds ?? 20;
  const a = catenaryParameter(span, length);
  const half = length / 2, depth = Math.sqrt(half * half - (span / 2) * (span / 2));
  const place: Placement = (u, v) => {
    const s = v * length; // arc length from the left pin
    const f = s <= half ? s / half : (length - s) / half;
    const x = s <= half ? -span / 2 + f * (span / 2) : span / 2 - f * (span / 2);
    return [x, -f * depth, (u - 0.5) * width];
  };
  const cloth = new Cloth({
    ...opts, nu: 3, nv, width, length, bend: 0,
    damping: opts.damping ?? 2, maxSubstep: opts.maxSubstep,
  }, place);
  for (let k = 0; k < 3; k++) {
    for (const j of [0, nv - 1]) {
      const i = cloth.index(k, j), x = cloth.positions();
      cloth.pin(i, x[3 * i]!, x[3 * i + 1]!, x[3 * i + 2]!);
    }
  }
  settle(cloth, seconds);
  const x = cloth.positions();
  const c = -a * Math.cosh(span / (2 * a));
  const f = (t: number) => a * Math.cosh(t / a) + c;
  const line = new Float64Array(2 * nv);
  let worst = 0, low = 0, arc = 0;
  for (let j = 0; j < nv; j++) {
    const i = cloth.index(1, j), px = x[3 * i]!, py = x[3 * i + 1]!;
    line[2 * j] = px; line[2 * j + 1] = py;
    if (j > 0) arc += Math.hypot(px - line[2 * j - 2]!, py - line[2 * j - 1]!, x[3 * i + 2]! - x[3 * cloth.index(1, j - 1) + 2]!);
    if (-py > low) low = -py;
    // Closest point on the curve: Newton on d/dt [(t - px)^2 + (f(t) - py)^2] = 0.
    let t = Math.max(-span / 2, Math.min(span / 2, px));
    for (let it = 0; it < 30; it++) {
      const sh = Math.sinh(t / a), ch = Math.cosh(t / a), r = f(t) - py;
      const g = (t - px) + r * sh, hgg = 1 + sh * sh + r * ch / a;
      const stepT = hgg > 0 ? g / hgg : g;
      t = Math.max(-span / 2, Math.min(span / 2, t - stepT));
      if (Math.abs(stepT) < 1e-14) break;
    }
    const dist = Math.hypot(t - px, f(t) - py);
    if (dist > worst) worst = dist;
  }
  return {
    span, length, a,
    maxDeviation: worst / span,
    sag: low,
    sagExpected: a * (Math.cosh(span / (2 * a)) - 1),
    arcLength: arc,
    maxSpeed: maxSpeed(cloth),
    centreline: line,
  };
}

// ---- scenes --------------------------------------------------------------------------------

export interface SceneOptions extends Partial<Material> {
  /** Cloth size, m: width across the weft (u), length along the warp (v). */
  width: number;
  length: number;
  /** Grid; by default the longer side gets 96 particles (21 for a cushion), the other in proportion. */
  nu?: number;
  nv?: number;
  /** Height of the floor, m (default 0). */
  floor?: number;
  maxSubstep?: number;
}

function gridFor(o: SceneOptions, longSide: number): { nu: number; nv: number } {
  const h = Math.max(o.width, o.length) / (longSide - 1);
  return {
    nu: Math.max(3, Math.floor(o.nu ?? Math.round(o.width / h) + 1)),
    nv: Math.max(3, Math.floor(o.nv ?? Math.round(o.length / h) + 1)),
  };
}

function clothOptions(o: SceneOptions, longSide: number): ClothOptions {
  const { nu, nv } = gridFor(o, longSide);
  return {
    nu, nv, width: o.width, length: o.length, maxSubstep: o.maxSubstep,
    mass: o.mass, stretch: o.stretch, compression: o.compression, shear: o.shear, bend: o.bend,
    damping: o.damping, friction: o.friction, thickness: o.thickness,
  };
}

export interface ScarfOptions extends SceneOptions {
  /** Height of the rail's axis, m (default 1). */
  railHeight?: number;
  /** Rail radius, m (default 0.02). */
  railRadius?: number;
  /** How much further one end hangs than the other, m (default 0: the middle on the rail). */
  offset?: number;
  /** Start flat, 5 cm above the rail, and drop, instead of starting already hung over it. */
  flat?: boolean;
}

/**
 * A scarf over a horizontal rail (a capsule along x at height railHeight, z = 0) above a floor.
 * Width runs along the rail (u -> +x), length over it (v -> -z at the top); the face is outward.
 * Starts hung over the rail with the ends straight down (folded onto the floor if they reach it).
 */
export function scarfOverRail(o: ScarfOptions): Cloth {
  const floor = o.floor ?? 0, H = o.railHeight ?? 1, r = o.railRadius ?? 0.02, off = o.offset ?? 0;
  const t = o.thickness ?? DEFAULT_MATERIAL.thickness;
  const R = r + t, quarter = (Math.PI * R) / 2, lowest = floor + t;
  const place: Placement = (u, v) => {
    const x = (u - 0.5) * o.width;
    const s = (v - 0.5) * o.length + off / 2;
    if (o.flat) return [x, H + R + 0.05, -s];
    const a = Math.abs(s), sg = s < 0 ? -1 : 1;
    if (a <= quarter) return [x, H + R * Math.cos(s / R), -R * Math.sin(s / R)];
    let y = H - (a - quarter), z = -sg * R;
    if (y < lowest) { z = -sg * (R + lowest - y); y = lowest; }
    return [x, y, z];
  };
  const cloth = new Cloth(clothOptions(o, 96), place);
  const reach = o.width / 2 + 0.5;
  cloth.addCollider(capsule([-reach, H, 0], [reach, H, 0], r));
  cloth.addCollider(plane(floor));
  cloth.relax();
  return cloth;
}

export interface RunnerOptions extends SceneOptions {
  /** Table top: length along x, width along z, height of the top surface, thickness (m). */
  tableLength?: number;
  tableWidth?: number;
  tableHeight?: number;
  tableThickness?: number;
  /** Radius of the rounding on the table top's edges, m (default 0.01). */
  edgeRadius?: number;
  /** Shift of the runner along the table, m (default 0, centred). */
  offset?: number;
  /** Start flat at the height of the top, ends sticking out, instead of already over the ends. */
  flat?: boolean;
}

/**
 * A runner along a table top (a rounded box centred on x = z = 0, its top surface at
 * tableHeight) above a floor. Length runs along the table (v -> +x), width across (u -> +z),
 * face up. Starts lying on the top with the overhanging ends straight down.
 */
export function runnerOnTable(o: RunnerOptions): Cloth {
  const floor = o.floor ?? 0, TL = o.tableLength ?? 1.6, TW = o.tableWidth ?? 0.9;
  const top = o.tableHeight ?? 0.75, th = o.tableThickness ?? 0.04;
  const er = Math.max(0, Math.min(o.edgeRadius ?? 0.01, th / 2, TL / 2, TW / 2));
  const off = o.offset ?? 0, t = o.thickness ?? DEFAULT_MATERIAL.thickness;
  const flatHalf = TL / 2 - er, R = er + t, quarter = (Math.PI * R) / 2, lowest = floor + t;
  const place: Placement = (u, v) => {
    const z = (u - 0.5) * o.width;
    const s = (v - 0.5) * o.length + off;
    const a = Math.abs(s), sg = s < 0 ? -1 : 1;
    if (o.flat || a <= flatHalf) return [s, top + t, z];
    const phi = (a - flatHalf) / R;
    if (phi <= Math.PI / 2) return [sg * (flatHalf + R * Math.sin(phi)), top - er + R * Math.cos(phi), z];
    let x = sg * (flatHalf + R), y = top - er - (a - flatHalf - quarter);
    if (y < lowest) { x = sg * (flatHalf + R + lowest - y); y = lowest; }
    return [x, y, z];
  };
  const cloth = new Cloth(clothOptions(o, 96), place);
  cloth.addCollider(roundedBox([0, top - th / 2, 0], [TL / 2, th / 2, TW / 2], er));
  cloth.addCollider(plane(floor));
  cloth.relax();
  return cloth;
}

export interface CushionOptions extends SceneOptions {
  /** How full the bag is stuffed, as a share of CUSHION_FULL W L min(W, L) (default 1). */
  fill?: number;
  /**
   * Firmness of the stuffing: the pressure, Pa, at which the cushion is 1% under its target
   * volume (default 100). Its weight alone takes about 10 Pa.
   */
  firmness?: number;
}

/**
 * Volume, as a multiple of W L min(W, L), of a cushion stuffed full (fill = 1): a 45 cm square
 * stands about 6 cm tall. Found with this solver: on the default grid it settles to rest with its
 * threads stretched under 1% (tested up to fill 1.1). Much fuller bags of unstretchable cloth must
 * gather into fine wrinkles at the seams, which the grid cannot resolve, and may not come to rest.
 */
export const CUSHION_FULL = 0.08;

/**
 * A cushion: front and back sheets (each width x length), sewn along all four edges, stuffed to
 * a target volume and resting on the floor. Front: u -> +x, v -> -z, face up; back: mirrored in
 * u, face down. Use cloth.indices(0) for the front and cloth.indices(1) for the back.
 */
export function cushion(o: CushionOptions): Cloth {
  const floor = o.floor ?? 0, W = o.width, L = o.length;
  const t = o.thickness ?? DEFAULT_MATERIAL.thickness;
  const target = Math.max(0, o.fill ?? 1) * CUSHION_FULL * W * L * Math.min(W, L);
  // A lens of half the target volume: 2 * b * W * L * (2/pi)^2 = target / 2.
  const b = (target / 2) / (2 * W * L * (4 / (Math.PI * Math.PI)));
  const y0 = floor + t + b;
  const place: Placement = (u, v, sheet) => {
    const phi = Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
    const z = (0.5 - v) * L;
    return sheet === 0 ? [(u - 0.5) * W, y0 + b * phi, z] : [(0.5 - u) * W, y0 - b * phi, z];
  };
  const cloth = new Cloth({ ...clothOptions(o, 21), sheets: 2, maxSubstep: o.maxSubstep ?? 1 / 480 }, place);
  cloth.addCollider(plane(floor));
  cloth.relax();
  const firmness = o.firmness !== undefined && o.firmness > 0 ? o.firmness : 100;
  cloth.setVolumeTarget(target, (0.01 * target) / firmness);
  return cloth;
}
