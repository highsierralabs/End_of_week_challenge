// The scene: what a visitor builds, saves and shares, as plain JSON (architecture.md section 3).
// FROZEN: a change here is a contract change request recorded in plans/T00-foundation.md.
//
// The one thing to know before changing anything: a scene arrives from a share link or a file
// as well as from our own code, so `validateScene` treats it as hostile input and is the only
// door into the worker. A field added to a body or to the view settings must be added to the
// validator in the same change, or it will be silently dropped on load. All quantities are in
// sim units (units.ts); velocities are in units of c.
import { type Quat, type Vec3 } from './math';
import { MAX_MASSIVE_BODIES, MAX_PROBES, SPIN_MAX, type DiskSpec } from './physics';
import { R_EARTH_M, R_SUN_M, SIM_LENGTH_M, T_EFF_SUN_K } from './units';

export const BODY_KINDS = ['blackhole', 'star', 'planet', 'probe', 'cloud'] as const;
export type BodyKind = (typeof BODY_KINDS)[number];

export interface BodyCommon {
  /** Unique within the scene, stable for the body's life. */
  readonly id: string;
  readonly name: string;
  readonly mass: number;
  readonly pos: Vec3;
  readonly vel: Vec3;
  /** Display colour as #rrggbb; absent means "choose from the body's nature". */
  readonly color?: string;
}

export interface BlackHoleBody extends BodyCommon {
  readonly kind: 'blackhole';
  readonly chi: Vec3;
  readonly disk: DiskSpec | null;
}

export interface StarBody extends BodyCommon {
  readonly kind: 'star';
  readonly radius: number;
  /** Effective temperature in kelvin. */
  readonly teff: number;
  /** Polytropic index of the model used when the star is resolved into gas. */
  readonly polytrope: 1.5 | 3;
  /** Key of the star type it was made from (data), for display only. */
  readonly type?: string;
}

export interface PlanetBody extends BodyCommon {
  readonly kind: 'planet';
  readonly radius: number;
}

export interface ProbeBody extends BodyCommon {
  readonly kind: 'probe';
  /** Proper time on the probe's clock, in sim time. */
  readonly tau: number;
  /** The one probe the visitor flies. */
  readonly piloted: boolean;
}

export interface CloudBody extends BodyCommon {
  readonly kind: 'cloud';
  readonly radius: number;
  /** Gas temperature in kelvin. */
  readonly temperature: number;
}

export type Body = BlackHoleBody | StarBody | PlanetBody | ProbeBody | CloudBody;

/** A camera placement that can be stored and returned to. */
export interface CameraPose {
  /** Id of the rig that made it ('orbit', 'fly', 'ship', ...). */
  readonly rig: string;
  /** Body the camera follows, or null for a free point. */
  readonly target: string | null;
  /** The point looked at: relative to the target body when there is one, else in the scene. */
  readonly offset: Vec3;
  /** Distance from that point, in sim lengths. */
  readonly distance: number;
  readonly orientation: Quat;
  /** Vertical field of view in radians. */
  readonly fovY: number;
}

export interface OverlaySettings {
  readonly horizon: boolean;
  readonly ergosphere: boolean;
  readonly photonOrbit: boolean;
  readonly isco: boolean;
  readonly tidalRadius: boolean;
  readonly orbitPaths: boolean;
  readonly trails: boolean;
  readonly labels: boolean;
  readonly grid: boolean;
  readonly spinAxis: boolean;
}

export interface WaveViewSettings {
  readonly grid: boolean;
  readonly gridStyle: 'planes' | 'lattice';
  readonly slice: boolean;
  readonly sliceScalar: 'plus' | 'power';
  /** Factor the strain is multiplied by for display; null lets the display choose and print it. */
  readonly exaggeration: number | null;
}

export interface ViewSettings {
  readonly overlays: OverlaySettings;
  /** True shows temperatures as they are; false maps each disk's peak to its display temperature. */
  readonly trueColour: boolean;
  /** The faint moving pattern that makes a disk's rotation visible. It is decoration. */
  readonly diskTexture: boolean;
  readonly bloom: boolean;
  /** Stops added to the automatic exposure. */
  readonly exposureTrim: number;
  readonly waves: WaveViewSettings;
}

/** Where the imagined gravitational-wave detector sits, relative to the scene's z axis. */
export interface GwObserver {
  /** Distance in sim lengths. */
  readonly distance: number;
  /** Angle from the +z axis, radians. */
  readonly inclination: number;
  /** Angle about the +z axis from +x, radians. */
  readonly azimuth: number;
}

export interface Scene {
  readonly v: 1;
  readonly name: string;
  /** Simulation time of this state, in sim time. */
  readonly t: number;
  readonly bodies: readonly Body[];
  /** Body the camera and the frame of reference centre on. */
  readonly focus: string | null;
  readonly camera: CameraPose | null;
  readonly view: ViewSettings;
  readonly observer: GwObserver;
}

export const DEFAULT_VIEW: ViewSettings = {
  overlays: { horizon: false, ergosphere: false, photonOrbit: false, isco: false, tidalRadius: false, orbitPaths: false, trails: true, labels: true, grid: false, spinAxis: false },
  trueColour: false,
  diskTexture: true,
  bloom: true,
  exposureTrim: 0,
  waves: { grid: false, gridStyle: 'planes', slice: false, sliceScalar: 'plus', exaggeration: null },
};

/** 100 megaparsecs, face-on. */
export const DEFAULT_OBSERVER: GwObserver = { distance: 3.0857e24 / SIM_LENGTH_M, inclination: 0, azimuth: 0 };

/** An empty scene with default settings. */
export function emptyScene(name = 'Untitled'): Scene {
  return { v: 1, name, t: 0, bodies: [], focus: null, camera: null, view: DEFAULT_VIEW, observer: DEFAULT_OBSERVER };
}

export interface ValidatedScene {
  readonly scene: Scene;
  /** What was changed or dropped, in plain words. Empty for a scene that was already valid. */
  readonly repairs: readonly string[];
  /** False when the input was not a scene at all; `scene` is then empty. */
  readonly usable: boolean;
}

const MAX_MASS = 1e12;
const MAX_LENGTH = 1e20;
const MAX_TEXT = 80;

type Rec = Record<string, unknown>;
const isRec = (x: unknown): x is Rec => typeof x === 'object' && x !== null && !Array.isArray(x);
const fin = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

function vec3(x: unknown, limit: number): Vec3 | null {
  if (!Array.isArray(x) || x.length !== 3) return null;
  const [a, b, c] = x as unknown[];
  if (!fin(a) || !fin(b) || !fin(c)) return null;
  if (Math.abs(a) > limit || Math.abs(b) > limit || Math.abs(c) > limit) return null;
  return [a, b, c];
}

// A vector within a relative 1e-9 of the limit passes unchanged, and a capped vector is scaled to
// just under the limit, so validating a validated scene never reports the same repair again
// (contract change request from T13, 2026-12-04).
function capped(v: Vec3, max: number): Vec3 {
  const n = Math.hypot(v[0], v[1], v[2]);
  if (n <= max * (1 + 1e-9)) return v;
  const s = (max * (1 - 1e-14)) / n;
  return [v[0] * s, v[1] * s, v[2] * s];
}

const sameVec = (a: Vec3, b: Vec3): boolean => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

/**
 * Make a safe scene from anything. Never throws. A valid scene comes back equal to the input
 * with no repairs; anything else comes back repaired, with each repair described.
 */
export function validateScene(input: unknown): ValidatedScene {
  const repairs: string[] = [];
  if (!isRec(input) || !Array.isArray(input.bodies)) {
    return { scene: emptyScene(), repairs: ['The input was not a scene.'], usable: false };
  }
  if (input.v !== 1) repairs.push('Unknown scene version; read as version 1.');

  const text = (x: unknown, fallback: string, what: string): string => {
    if (typeof x === 'string' && x.length > 0 && x.length <= MAX_TEXT) return x;
    repairs.push(`${what} was missing or too long.`);
    return typeof x === 'string' && x.length > 0 ? x.slice(0, MAX_TEXT) : fallback;
  };
  const positive = (x: unknown, fallback: number, max: number, what: string): number => {
    if (fin(x) && x > 0 && x <= max) return x;
    repairs.push(`${what} was not a usable number; a default was used.`);
    return fallback;
  };

  const bodies: Body[] = [];
  const ids = new Set<string>();
  let massive = 0;
  let probes = 0;
  let piloted = false;

  (input.bodies as unknown[]).forEach((raw, index) => {
    const label = `Body ${index + 1}`;
    if (!isRec(raw) || !(BODY_KINDS as readonly unknown[]).includes(raw.kind)) { repairs.push(`${label} was not a body and was dropped.`); return; }
    const kind = raw.kind as BodyKind;
    const pos = vec3(raw.pos, MAX_LENGTH);
    const minMass = kind === 'probe' ? 0 : Number.MIN_VALUE;
    if (!pos || !fin(raw.mass) || raw.mass < minMass || raw.mass > MAX_MASS) { repairs.push(`${label} had no usable mass or position and was dropped.`); return; }
    if (kind === 'probe' ? probes >= MAX_PROBES : massive >= MAX_MASSIVE_BODIES) { repairs.push(`${label} was over the limit for its kind and was dropped.`); return; }

    let id = typeof raw.id === 'string' && raw.id.length > 0 && raw.id.length <= MAX_TEXT ? raw.id : '';
    if (!id || ids.has(id)) {
      let n = bodies.length + 1;
      while (ids.has(`b${n}`)) n++;
      repairs.push(`${label} had a missing or repeated id and was given "b${n}".`);
      id = `b${n}`;
    }
    ids.add(id);

    let vel = vec3(raw.vel, 1e6);
    if (!vel) { repairs.push(`${label} had no usable velocity; it was set to rest.`); vel = [0, 0, 0]; }
    const slowed = capped(vel, 0.999);
    if (!sameVec(slowed, vel)) { repairs.push(`${label} was moving at or above the speed of light and was slowed.`); vel = slowed; }

    const common = { id, name: text(raw.name, kind, `${label}'s name`), mass: raw.mass, pos, vel };
    const color = typeof raw.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.color) ? { color: raw.color } : {};
    if (raw.color !== undefined && !('color' in color)) repairs.push(`${label}'s colour was not #rrggbb and was dropped.`);

    if (kind === 'blackhole') {
      let chi = vec3(raw.chi, 1e6);
      if (!chi) { repairs.push(`${label} had no usable spin; it was set to zero.`); chi = [0, 0, 0]; }
      const limited = capped(chi, SPIN_MAX);
      if (!sameVec(limited, chi)) { repairs.push(`${label}'s spin was above ${SPIN_MAX} and was reduced.`); chi = limited; }
      let disk: DiskSpec | null = null;
      if (isRec(raw.disk)) {
        const d = raw.disk;
        const kelvin = d.displayKelvin === null ? null : fin(d.displayKelvin) && d.displayKelvin >= 500 && d.displayKelvin <= 1e5 ? d.displayKelvin : undefined;
        if (kelvin === undefined) repairs.push(`${label}'s disk display temperature was not usable; a default was used.`);
        disk = {
          mdot: positive(d.mdot, 0.1, 100, `${label}'s accretion rate`),
          outer: positive(d.outer, 30, 1e6, `${label}'s disk radius`),
          displayKelvin: kelvin === undefined ? 6500 : kelvin,
        };
      } else if (raw.disk !== null) repairs.push(`${label}'s disk was not readable and was removed.`);
      bodies.push({ ...common, ...color, kind, chi, disk });
      massive++;
    } else if (kind === 'star') {
      const polytrope = raw.polytrope === 1.5 || raw.polytrope === 3 ? raw.polytrope : 3;
      if (polytrope !== raw.polytrope) repairs.push(`${label}'s stellar model was not known; index 3 was used.`);
      const type = typeof raw.type === 'string' && raw.type.length <= MAX_TEXT ? { type: raw.type } : {};
      bodies.push({
        ...common, ...color, ...type, kind, polytrope,
        radius: positive(raw.radius, (R_SUN_M / SIM_LENGTH_M) * Math.pow(common.mass, 0.8), MAX_LENGTH, `${label}'s radius`),
        teff: positive(raw.teff, T_EFF_SUN_K, 1e6, `${label}'s temperature`),
      });
      massive++;
    } else if (kind === 'planet') {
      bodies.push({ ...common, ...color, kind, radius: positive(raw.radius, R_EARTH_M / SIM_LENGTH_M, MAX_LENGTH, `${label}'s radius`) });
      massive++;
    } else if (kind === 'probe') {
      const wantsPilot = raw.piloted === true;
      if (wantsPilot && piloted) repairs.push(`${label} was a second piloted probe; only the first is piloted.`);
      if (!fin(raw.tau)) repairs.push(`${label}'s clock was not readable and was set to zero.`);
      bodies.push({ ...common, ...color, kind, tau: fin(raw.tau) ? raw.tau : 0, piloted: wantsPilot && !piloted });
      piloted = piloted || wantsPilot;
      probes++;
    } else {
      bodies.push({
        ...common, ...color, kind,
        radius: positive(raw.radius, R_SUN_M / SIM_LENGTH_M, MAX_LENGTH, `${label}'s radius`),
        temperature: positive(raw.temperature, 1e4, 1e9, `${label}'s temperature`),
      });
      massive++;
    }
  });

  let focus: string | null = null;
  if (typeof input.focus === 'string' && ids.has(input.focus)) focus = input.focus;
  else if (input.focus !== null) repairs.push('The focus was not a body of the scene and was cleared.');

  let camera: CameraPose | null = null;
  if (isRec(input.camera)) {
    const c = input.camera;
    const offset = vec3(c.offset, MAX_LENGTH);
    const q = Array.isArray(c.orientation) && c.orientation.length === 4 && (c.orientation as unknown[]).every(fin) ? (c.orientation as number[]) : null;
    const qn = q ? Math.hypot(q[0]!, q[1]!, q[2]!, q[3]!) : 0;
    const target = c.target === null ? null : typeof c.target === 'string' && ids.has(c.target) ? c.target : undefined;
    if (offset && q && Math.abs(qn - 1) < 1e-6 && target !== undefined && typeof c.rig === 'string' && c.rig.length <= MAX_TEXT
      && fin(c.distance) && c.distance > 0 && c.distance <= MAX_LENGTH && fin(c.fovY) && c.fovY > 1e-5 && c.fovY < 3) {
      camera = { rig: c.rig, target, offset, distance: c.distance, orientation: [q[0]!, q[1]!, q[2]!, q[3]!], fovY: c.fovY };
    } else repairs.push('The camera placement was not usable and was dropped.');
  } else if (input.camera !== null) repairs.push('The camera placement was not readable and was dropped.');

  const flags = <T extends object>(raw: unknown, defaults: T, what: string): T => {
    const out: Record<string, unknown> = { ...(defaults as Record<string, unknown>) };
    const src = isRec(raw) ? raw : {};
    if (!isRec(raw)) repairs.push(`${what} were missing; defaults were used.`);
    for (const [key, fallback] of Object.entries(defaults)) {
      if (typeof fallback !== 'boolean') continue;
      if (typeof src[key] === 'boolean') out[key] = src[key];
      else if (isRec(raw)) repairs.push(`${what}: "${key}" was missing; the default was used.`);
    }
    return out as T;
  };

  const rawView = isRec(input.view) ? input.view : {};
  const rawWaves = isRec(rawView.waves) ? rawView.waves : {};
  const top = flags(input.view, DEFAULT_VIEW, 'The view settings');
  const waveFlags = flags(rawView.waves, DEFAULT_VIEW.waves, 'The wave display settings');
  const choice = <T extends string>(x: unknown, options: readonly T[], fallback: T, what: string): T => {
    if ((options as readonly unknown[]).includes(x)) return x as T;
    repairs.push(`${what} was not a known choice; the default was used.`);
    return fallback;
  };
  let exposureTrim = DEFAULT_VIEW.exposureTrim;
  if (fin(rawView.exposureTrim) && Math.abs(rawView.exposureTrim) <= 20) exposureTrim = rawView.exposureTrim;
  else repairs.push('The exposure setting was not usable; the default was used.');
  let exaggeration: number | null = null;
  if (fin(rawWaves.exaggeration) && rawWaves.exaggeration > 0) exaggeration = rawWaves.exaggeration;
  else if (rawWaves.exaggeration !== null) repairs.push('The wave exaggeration was not usable; it was set to automatic.');
  const view: ViewSettings = {
    overlays: flags(rawView.overlays, DEFAULT_VIEW.overlays, 'The overlay switches'),
    trueColour: top.trueColour,
    diskTexture: top.diskTexture,
    bloom: top.bloom,
    exposureTrim,
    waves: {
      grid: waveFlags.grid,
      gridStyle: choice(rawWaves.gridStyle, ['planes', 'lattice'] as const, DEFAULT_VIEW.waves.gridStyle, 'The wave grid style'),
      slice: waveFlags.slice,
      sliceScalar: choice(rawWaves.sliceScalar, ['plus', 'power'] as const, DEFAULT_VIEW.waves.sliceScalar, 'The wave slice quantity'),
      exaggeration,
    },
  };

  let observer = DEFAULT_OBSERVER;
  const o = input.observer;
  if (isRec(o) && fin(o.distance) && o.distance > 0 && o.distance <= 1e30 && fin(o.inclination) && fin(o.azimuth)) {
    observer = { distance: o.distance, inclination: o.inclination, azimuth: o.azimuth };
  } else repairs.push('The wave observer was not usable; the default was used.');

  let t = 0;
  if (fin(input.t)) t = input.t;
  else repairs.push('The scene time was not a number and was set to zero.');

  const scene: Scene = { v: 1, name: text(input.name, 'Untitled', "The scene's name"), t, bodies, focus, camera, view, observer };
  return { scene, repairs, usable: true };
}
