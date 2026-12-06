// The site itself, drawn only from its bodies: host stone that can be solid or a glass ghost,
// known air spaces as dark lamp-lit rooms, known solids tinted by material, and the hidden bodies
// that a reveal opens.
import {
  BackSide,
  Color,
  DoubleSide,
  FrontSide,
  Group,
  Mesh,
  Scene,
  ShaderMaterial,
  type Vector3,
  Vector4,
  type BufferGeometry,
  type Side,
} from 'three';
import { COLORS, type Body, type MaterialId } from '../contracts';
import type { Environment } from './environment';
import { HAZE, NOISE, SKY } from './glsl';
import { shadowCasterMaterial } from './ground';
import type { FatLine, LineKit } from './lines';
import { classify, NATURAL, shapeBounds, shapeGeometry, shapeOutline, type Classified } from './shapes';

const TINT: Record<MaterialId, string> = {
  air: '#2a1812',
  sand: '#c9965b',
  limestone: '#ddb57a',
  granite: '#b87c70',
  scoria: '#ab6044',
  basalt: '#625566',
  rock: '#a97e60',
  concrete: '#b3a695',
  ore: '#9a86c8',
  lead: '#7f8bab',
  uranium: '#a7b45c',
};

/** 0 coursed stone, 1 rock strata, 2 poured concrete, 3 cinder */
function styleOf(body: Body): number {
  if (body.material === 'concrete') return 2;
  if (body.material === 'scoria') return 3;
  if (NATURAL.has(body.material) && body.material !== 'sand') return 1;
  if (body.shape.kind === 'dome' || body.shape.kind === 'ellipsoid' || body.shape.kind === 'frustum') return 1;
  return 0;
}

// Downward faces sit exactly on the sand, so they are lifted a hair to keep them from flickering
// against it (z-fighting).
const vertex = /* glsl */ `
uniform float uLift;
varying vec3 vWorld;
varying vec3 vNormal;
void main() {
  vec3 p = position;
  if (normal.y < -0.9) p.y += uLift;
  vWorld = p;
  vNormal = normal;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

const stoneFragment = /* glsl */ `
${NOISE}
${SKY}
${HAZE}
uniform vec3 uSunColor;
uniform vec3 uSkyAmbient;
uniform vec3 uBounce;
uniform vec3 uColor;
uniform float uStyle;
uniform float uCourse;
uniform float uGhost;
uniform float uBack;
uniform float uBaseY;
uniform float uHeight;
uniform float uSweepY;
uniform vec4 uOpen;
uniform vec4 uPit;
uniform vec4 uWin;
uniform float uWinOn;
varying vec3 vWorld;
varying vec3 vNormal;

float edgeLine(float coord, float widthIn) {
  float f = fract(coord);
  float d = min(f, 1.0 - f);
  float w = fwidth(coord);
  return (1.0 - smoothstep(widthIn, widthIn + max(w * 1.4, 1e-4), d)) * (1.0 - smoothstep(0.22, 0.55, w));
}

void main() {
  // Both stone materials are double sided, so they share one compiled program (building it is the
  // slowest thing a cold start does); each draws only its own faces.
  if ((uBack > 0.5) == gl_FrontFacing) discard;
  // where the sand is opened for what lies below, the floor of the structure opens too
  if (vNormal.y < -0.9 && vWorld.x > uPit.x && vWorld.z > uPit.y && vWorld.x < uPit.z && vWorld.z < uPit.w) discard;
  // A hill or a cone is cut open on the side the camera first looks from, with a ragged edge, so
  // what is inside it can be seen. The cut grows as the stone turns to glass.
  float winEdge = -1.0;
  float winPx = 0.0;
  if (uWinOn > 0.5 && uWin.w > 0.0 && vNormal.y > -0.9) {
    vec2 rel = vWorld.xz - uWin.xy;
    float th = atan(rel.y, rel.x) - uWin.z;
    th = atan(sin(th), cos(th));
    float hh = clamp((vWorld.y - uBaseY) / uHeight, 0.0, 1.0);
    float width = uWin.w * (1.0 - 0.42 * smoothstep(0.45, 1.0, hh));
    // Bays and headlands along each side edge, from noise in height alone: at every height the cut
    // is one unbroken span of angles, so no island of rock is left standing at the foot.
    float side = th < 0.0 ? 1.0 : 5.0;
    float jag = (vnoise3(vec3(hh * 4.0, side, 3.1)) - 0.5) * 0.62 + (vnoise3(vec3(hh * 15.0, side, 9.0)) - 0.5) * 0.12;
    float roof = 0.82 + (vnoise3(vec3(th * 3.0, 7.0, 3.0)) - 0.5) * 0.22;
    winEdge = min(width + jag - abs(th), (roof - hh) * 1.2);
    winPx = fwidth(winEdge);
    if (winEdge > 0.0) discard;
  }
  // a normal can arrive as zero where a mesh pinches to a point: never normalize that
  vec3 n = length(vNormal) > 1e-4 ? normalize(vNormal) : vec3(0.0, 1.0, 0.0);
  // n stays the outward normal on both layers (the far layer is lit by it as it always was)
  vec3 v = normalize(cameraPosition - vWorld);
  float facing = clamp(abs(dot(n, v)), 0.0, 1.0);
  float fres = pow(1.0 - facing, 2.4);
  vec3 albedo = uColor;
  float line = 0.0;
  float joint = 0.0;
  float c = (vWorld.y - uBaseY) / uCourse;
  vec3 nz = vWorld / uCourse;
  vec2 across = vec2(-n.z, n.x);
  float al = length(across);
  float u = al > 0.05 ? dot(vWorld.xz, across / al) : vWorld.x;

  if (uStyle < 0.5) {
    // coursed blocks
    float ci = floor(c);
    float bu = u / (uCourse * 2.2) + hash12(vec2(ci, 7.0));
    if (abs(n.y) > 0.9) { c = vWorld.z / (uCourse * 2.0); ci = floor(c); bu = vWorld.x / (uCourse * 2.2) + hash12(vec2(ci, 3.0)); }
    float tint = hash12(vec2(floor(bu), ci));
    float flatten = 1.0 - smoothstep(0.25, 0.7, fwidth(c));
    albedo *= 1.0 + (tint - 0.5) * 0.34 * flatten;
    albedo *= 1.0 + (hash12(vec2(ci, 31.0)) - 0.5) * 0.22 * flatten;
    albedo *= 1.0 + (fract(c) - 0.5) * 0.20 * flatten;
    line = edgeLine(c, 0.035);
    joint = edgeLine(bu, 0.012) * 0.65;
  } else if (uStyle < 1.5) {
    // folded strata
    float fold = fbm(vWorld.xz / (uCourse * 12.0)) * 1.3 + vnoise3(nz * 0.45) * 0.5;
    float s = c * 0.5 + fold;
    float bi = hash12(vec2(floor(s), 5.0));
    vec3 ochre = vec3(1.28, 1.04, 0.74);
    vec3 grey = vec3(0.62, 0.58, 0.62);
    vec3 rust = vec3(1.18, 0.74, 0.58);
    albedo *= bi < 0.34 ? ochre : (bi < 0.68 ? grey : rust);
    albedo *= 0.74 + 0.52 * vnoise3(nz * 1.8) + 0.18 * (vnoise3(nz * 7.0) - 0.5);
    line = edgeLine(s, 0.03) * 0.28;
  } else if (uStyle < 2.5) {
    // poured concrete: pour lifts, panel joints, tie holes
    float pu = u / (uCourse * 3.0);
    float pc = c / 2.0;
    if (abs(n.y) > 0.9) { pu = vWorld.x / (uCourse * 3.0); pc = vWorld.z / (uCourse * 3.0); }
    albedo *= 0.9 + 0.2 * vnoise3(nz * 0.8) + 0.08 * vnoise3(nz * 6.0);
    vec2 cell = vec2(fract(pu * 2.0), fract(pc * 2.0)) - 0.5;
    float holes = (1.0 - smoothstep(0.035, 0.07, length(cell))) * (1.0 - smoothstep(0.08, 0.25, fwidth(pu)));
    albedo *= 1.0 - holes * 0.45;
    line = max(edgeLine(pu, 0.006), edgeLine(pc, 0.008));
  } else {
    // loose cinder with dipping beds
    float s = c * 0.4 + length(vWorld.xz) / (uCourse * 2.6) + fbm(vWorld.xz / (uCourse * 5.0)) * 2.5;
    albedo = mix(albedo * vec3(0.58, 0.46, 0.5), albedo * vec3(1.3, 1.0, 0.82), hash12(vec2(floor(s), 9.0)));
    albedo *= 0.5 + 1.0 * vnoise3(nz * 2.4) + 0.5 * (vnoise3(nz * 9.0) - 0.5);
    line = edgeLine(s, 0.03) * 0.2;
  }
  albedo *= 0.86 + 0.28 * vnoise3(vWorld / (uCourse * 5.5));

  // rough faces catch the low sun unevenly
  vec3 bump = vec3(vnoise3(nz * 2.3), vnoise3(nz * 2.3 + 19.0), vnoise3(nz * 2.3 + 43.0)) - 0.5;
  float rough = uStyle < 0.5 ? 0.22 : (uStyle < 1.5 ? 0.85 : (uStyle < 2.5 ? 0.06 : 0.7));
  vec3 nb = normalize(n + bump * rough * (1.0 - smoothstep(0.2, 0.8, fwidth(nz.x * 2.3))));

  float wrap = clamp((dot(nb, uSunDir) + 0.12) / 1.12, 0.0, 1.0);
  vec3 amb = mix(uBounce, uSkyAmbient, 0.5 + 0.5 * nb.y) * 1.15;
  vec3 lit = albedo * (uSunColor * wrap * 1.05 + amb);
  lit *= 1.0 - max(line, joint) * 0.34;

  float h = clamp((vWorld.y - uBaseY) / uHeight, 0.0, 1.0);

  // solid: warm face, cool shade, a rim where the sun is behind
  bool rocky = uStyle > 0.5 && uStyle < 1.5 || uStyle > 2.5;
  float back = pow(max(dot(-v, uSunDir), 0.0), 3.0);
  // sand throws warm light back up the foot of a wall; a thread of sun runs round the far edge
  vec3 solid = lit * (0.84 + 0.2 * smoothstep(0.0, 0.25, h)) + albedo * uBounce * 3.4 * (1.0 - smoothstep(0.0, 0.4, h)) * (0.4 + 0.6 * (1.0 - abs(nb.y)));
  solid += uSunColor * (fres * 0.55 + (rocky ? 0.0 : 0.05)) * back * 0.5;
  if (rocky) solid *= 0.78;
  solid = applyHaze(solid, vWorld);

  // ghost: nearly clear head on, bright at grazing angles and along the joints
  vec3 glow = vec3(1.0, 0.56, 0.24);
  float footWidth = uStyle > 0.5 && uStyle < 1.5 || uStyle > 2.5 ? 0.16 : 0.085;
  float plinth = 1.0 - smoothstep(0.015, footWidth, h);
  vec3 glass;
  float alpha;
  if (uBack > 0.5) {
    glass = lit * (rocky ? 0.62 : 0.34) + vec3(0.03, 0.02, 0.04) + glow * line * 0.025;
    // the inside of a hill is dim and cool, so the lit rooms stand out
    if (rocky) {
      glass = mix(glass, vec3(dot(glass, vec3(0.3, 0.55, 0.15))), uStyle > 2.5 ? 0.4 : 0.18);
      // the lower inside of a hollow hill gets little light
      glass *= 0.45 + 0.7 * smoothstep(0.0, 0.8, h);
    }
    alpha = (rocky ? 0.9 : 0.52) + line * 0.1 + fres * 0.1;
    if (vNormal.y < -0.9) {
      // the floor of the structure: a dim plan with a survey grid
      vec2 g = vWorld.xz / (uCourse * 8.0);
      float grid = max(edgeLine(g.x, 0.008), edgeLine(g.y, 0.008));
      glass = vec3(0.026, 0.013, 0.032) + glow * grid * 0.075;
      alpha = 0.8 + grid * 0.1;
    }
  } else {
    glass = lit * (rocky ? 1.05 : 0.72) + glow * (line * 0.17 + fres * (rocky ? 0.07 : 0.34));
    // hills and cones are drawn as rock you can still see into, not as glass
    float body = rocky ? 0.97 : (uStyle > 1.5 ? 0.07 : 0.05);
    alpha = body + fres * 0.3 + line * (rocky ? 0.1 : 0.095) + wrap * (rocky ? 0.1 : 0.07);
  }
  alpha = max(alpha, plinth * 0.74 * step(-0.9, vNormal.y));
  glass = mix(glass, lit * 0.85, plinth * step(-0.9, vNormal.y));

  // the far walls of a ghost are in shade: keep their foot from glowing
  if (uBack > 0.5) glass = mix(glass, lit * 0.34 + vec3(0.022, 0.012, 0.030), plinth * 0.7);

  vec3 col = mix(solid, glass, uGhost);
  float a = mix(1.0, clamp(alpha, 0.0, 0.92), uGhost);

  // the cut edge catches the light, so the thickness of the rock shows
  if (uWinOn > 0.5 && winEdge > -1.0 && vNormal.y > -0.9) {
    // a line about three pixels wide, however far away
    float rimBand = 1.0 - smoothstep(0.0, winPx * 3.0 + 1e-4, -winEdge);
    col = mix(col, vec3(1.3, 0.8, 0.38) * (0.75 + 0.5 * wrap), rimBand * uGhost);
    a = max(a, rimBand * 0.95 * uGhost);
  }

  // the reveal: a sheet of light climbs the stone
  float fromSweep = clamp((vWorld.y - uSweepY) / max(uHeight * 0.012, 0.05), -50.0, 50.0);
  float band = exp(-fromSweep * fromSweep);
  col += vec3(1.7, 1.15, 0.6) * band;
  a = max(a, band * (uBack > 0.5 ? 0.35 : 0.75));

  // and the stone in front of what was hidden opens like an iris
  if (uOpen.w > 0.0 && uBack < 0.5) {
    vec3 rd = -v;
    vec3 toC = uOpen.xyz - cameraPosition;
    float t = dot(toC, rd);
    float d = length(toC - rd * t);
    if (length(vWorld - cameraPosition) < t) {
      float inside = 1.0 - smoothstep(uOpen.w * 0.94, uOpen.w, d);
      a *= 1.0 - inside * 0.9;
      float fromRim = clamp((d - uOpen.w) / (uOpen.w * 0.017), -50.0, 50.0);
      float ring = exp(-fromRim * fromRim);
      col = mix(col, vec3(1.35, 0.86, 0.4), ring);
      a = max(a, ring * 0.7);
    }
  }
  gl_FragColor = vec4(col, a);
}
`;

const roomFragment = /* glsl */ `
${NOISE}
uniform vec3 uColor;
uniform float uMinY;
uniform float uMaxY;
uniform float uBack;
uniform float uGhost;
uniform float uFade;
varying vec3 vWorld;
varying vec3 vNormal;
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - vWorld);
  float facing = clamp(abs(dot(n, v)), 0.0, 1.0);
  float h = clamp((vWorld.y - uMinY) / max(uMaxY - uMinY, 0.01), 0.0, 1.0);
  vec3 lamp = vec3(1.0, 0.46, 0.15);
  vec3 col;
  float a;
  if (uBack > 0.5) {
    // the far walls: dark, with lamplight pooled on the floor
    float floorFace = smoothstep(0.55, 0.95, -n.y);
    float side = 0.55 + 0.45 * abs(n.x);
    col = vec3(0.024, 0.009, 0.010) * side + lamp * (exp(-h * 3.6) * 0.16 + floorFace * 0.20);
    col *= 0.95 + 0.1 * vnoise(vWorld.xz * 0.8 + vWorld.y);
    col *= mix(1.0, 0.65, smoothstep(0.55, 0.95, n.y));
    a = 0.90;
  } else {
    float fres = pow(1.0 - facing, 2.0);
    col = lamp * (0.45 + fres * 0.8);
    a = 0.035 + fres * 0.24;
  }
  gl_FragColor = vec4(col, a * uGhost * uFade);
}
`;

const solidFragment = /* glsl */ `
${NOISE}
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyAmbient;
uniform vec3 uBounce;
uniform vec3 uColor;
uniform float uGrain;
uniform float uGhost;
varying vec3 vWorld;
varying vec3 vNormal;
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - vWorld);
  float fres = pow(1.0 - clamp(abs(dot(n, v)), 0.0, 1.0), 2.5);
  float g = vnoise3(vWorld / uGrain);
  float fleck = smoothstep(0.72, 0.86, vnoise3(vWorld / (uGrain * 0.28)));
  vec3 albedo = uColor * (0.72 + 0.56 * g);
  float wrap = clamp((dot(n, uSunDir) + 0.3) / 1.3, 0.0, 1.0);
  vec3 col = albedo * (uSunColor * wrap * 0.7 + mix(uBounce, uSkyAmbient, 0.5 + 0.5 * n.y) * 1.7 + 0.12);
  vec3 half_ = normalize(uSunDir + v);
  col += uSunColor * pow(max(dot(n, half_), 0.0), 40.0) * 0.35 + uColor * fleck * 0.35 + uColor * fres * 0.7;
  gl_FragColor = vec4(col, mix(1.0, 0.88, uGhost) * step(0.02, uGhost));
}
`;

const secretFragment = /* glsl */ `
${NOISE}
uniform vec3 uColor;
uniform float uSweepY;
uniform float uBack;
uniform float uDense;
uniform float uBand;
uniform float uTime;
varying vec3 vWorld;
varying vec3 vNormal;
void main() {
  if (vWorld.y > uSweepY) discard;
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - vWorld);
  float fres = pow(1.0 - clamp(abs(dot(n, v)), 0.0, 1.0), 1.8);
  float fromSweep = clamp((vWorld.y - uSweepY) / uBand, -50.0, 50.0);
  float fresh = exp(-fromSweep * fromSweep);
  // dense things are also hatched, so colour is not the only sign
  float hatch = uDense > 0.5 ? step(0.5, fract((gl_FragCoord.x + gl_FragCoord.y) / 9.0)) : 1.0;
  float key = 0.55 + 0.45 * clamp(dot(n, normalize(vec3(-0.5, 0.8, 0.3))), 0.0, 1.0);
  vec3 col;
  float a;
  if (uBack > 0.5) {
    col = uColor * (0.28 + 0.2 * key) * (0.75 + 0.5 * hatch);
    a = 0.7;
  } else {
    col = uColor * (0.34 * key + fres * 1.15) * (0.8 + 0.3 * hatch);
    a = 0.20 + fres * 0.55 + (uDense > 0.5 ? 0.12 * hatch : 0.0);
  }
  col += vec3(1.8, 1.5, 1.1) * fresh;
  gl_FragColor = vec4(col, max(a, fresh * 0.9));
}
`;

interface Owned {
  geometries: BufferGeometry[];
  materials: ShaderMaterial[];
  lines: FatLine[];
}

const emptyOwned = (): Owned => ({ geometries: [], materials: [], lines: [] });

function release(owned: Owned, group: Group): void {
  for (const l of owned.lines) l.dispose();
  for (const g of owned.geometries) g.dispose();
  for (const m of owned.materials) m.dispose();
  group.clear();
  owned.geometries.length = 0;
  owned.materials.length = 0;
  owned.lines.length = 0;
}

export interface Structure {
  group: Group;
  /** host surfaces for the sun's depth pass */
  casters: Scene;
  /** hidden bodies being revealed */
  secrets: Group;
  classified: Classified;
  /** `viewAzimuth` (radians) is the side a hill or cone is opened on: the one the camera first looks from */
  build(bodies: Body[], scale: number, viewAzimuth: number): void;
  /** make a site's structure ahead of time (kept for a later `build`), without showing it */
  prebuild(bodies: Body[], scale: number, viewAzimuth: number): Group;
  /** 0 solid stone, 1 glass ghost */
  setGhost(value: number): void;
  /** the opening cut in the sand, so the structure's floor can open over it too; null for none */
  setPit(pit: { minX: number; minZ: number; maxX: number; maxZ: number } | null): void;
  /** the height of the sheet of light; -1e9 for none */
  setSweep(y: number): void;
  /** the iris in front of the secrets; radius 0 closes it */
  setOpen(centre: Vector3, radius: number): void;
  setSecrets(bodies: Body[] | null, scale: number): void;
  setSecretHeight(y: number): void;
  dispose(): void;
}

export function createStructure(env: Environment, kit: LineKit): Structure {
  const group = new Group();
  const secrets = new Group();
  const casters = new Scene();
  const ownedSecrets = emptyOwned();
  const shared = {
    uLift: { value: 0.01 },
    uWin: { value: new Vector4() },
    uGhost: { value: 1 },
    uSweepY: { value: -1e9 },
    uOpen: { value: new Vector4() },
    uPit: { value: new Vector4(1, 1, -1, -1) },
  };
  const secretSweep = { value: -1e9 };
  let ghost = 1;

  /** a built site: kept for a while, so going back to it costs nothing */
  interface Entry {
    key: string;
    group: Group;
    casters: Group;
    owned: Owned;
    hostEdges: FatLine[];
    softEdges: FatLine[];
    frontMaterials: ShaderMaterial[];
    classified: Classified;
    /** where the cut in a hill or cone faces, and how wide it opens at most (radians); 0 for none */
    window: { x: number; z: number; azimuth: number; width: number };
  }
  const cache = new Map<string, Entry>();
  const KEEP = 8;
  let active: Entry | null = null;

  const light = () => ({
    uSunDir: env.uSunDir,
    uSunColor: env.uSunColor,
    uSkyAmbient: env.uSkyAmbient,
    uBounce: env.uBounce,
    uHaze: env.uHaze,
    uNoise: env.uNoise,
  });

  function add(target: Group, store: Owned, geometry: BufferGeometry, material: ShaderMaterial, order: number): Mesh {
    const mesh = new Mesh(geometry, material);
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    target.add(mesh);
    if (!store.materials.includes(material)) store.materials.push(material);
    return mesh;
  }

  function addLine(target: Group, store: Owned, positions: number[], color: string, intensity: number, width: number, opacity: number, order: number): FatLine {
    const line = kit.make(positions, color, intensity, width, opacity);
    line.mesh.renderOrder = order;
    target.add(line.mesh);
    store.lines.push(line);
    return line;
  }

  function applyGhost(): void {
    shared.uGhost.value = ghost;
    if (!active) return;
    for (const m of active.frontMaterials) m.depthWrite = ghost < 0.5;
    for (const l of active.hostEdges) l.material.opacity = 0.1 + 0.62 * ghost;
    for (const l of active.softEdges) {
      l.material.opacity = (l.mesh.userData.opacity as number) * ghost;
      l.mesh.visible = ghost > 0.02;
    }
    const w = active.window;
    shared.uWin.value.set(w.x, w.z, w.azimuth, w.width * ghost);
  }

  function dropEntry(e: Entry): void {
    for (const l of e.owned.lines) l.dispose();
    for (const g of e.owned.geometries) g.dispose();
    for (const m of e.owned.materials) m.dispose();
    e.group.clear();
    e.casters.clear();
  }

  function makeEntry(key: string, bodies: Body[], scale: number, viewAzimuth: number): Entry {
    const owned = emptyOwned();
    const entryGroup = new Group();
    const entryCasters = new Group();
    const hostEdges: FatLine[] = [];
    const softEdges: FatLine[] = [];
    const frontMaterials: ShaderMaterial[] = [];
    const lift = { value: Math.max(0.004, scale * 0.0012) };
    const parts = classify(bodies);
    const course = Math.min(2.1, Math.max(0.45, scale / 62));
    let window = { x: 0, z: 0, azimuth: viewAzimuth, width: 0 };

    for (const body of parts.hosts) {
      const natural = body.shape.kind === 'dome' || body.shape.kind === 'frustum';
      const rocky = natural && NATURAL.has(body.material);
      const geometry = shapeGeometry(body.shape, rocky);
      owned.geometries.push(geometry);
      const bounds = shapeBounds(body.shape);
      if (rocky && window.width === 0) {
        window = { x: (bounds.min.x + bounds.max.x) / 2, z: (bounds.min.z + bounds.max.z) / 2, azimuth: viewAzimuth, width: 1.15 };
      }
      const material = (_side: Side, back: number) =>
        new ShaderMaterial({
          vertexShader: vertex,
          fragmentShader: stoneFragment,
          uniforms: {
            ...light(),
            uColor: { value: new Color(TINT[body.material]) },
            uStyle: { value: styleOf(body) },
            uCourse: { value: course },
            uBack: { value: back },
            uBaseY: { value: Math.max(0, bounds.min.y) },
            uHeight: { value: Math.max(1, bounds.max.y - Math.max(0, bounds.min.y)) },
            uGhost: shared.uGhost,
            uSweepY: shared.uSweepY,
            uOpen: shared.uOpen,
            uPit: shared.uPit,
            uWin: shared.uWin,
            uWinOn: { value: rocky ? 1 : 0 },
            uLift: lift,
          },
          side: DoubleSide,
          // one pass: three would otherwise split a double-sided transparent material into a back
          // and a front pass by switching its side, and so into two programs
          forceSinglePass: true,
          transparent: true,
          depthWrite: false,
        });
      add(entryGroup, owned, geometry, material(BackSide, 1), 10);
      const front = material(FrontSide, 0);
      frontMaterials.push(front);
      add(entryGroup, owned, geometry, front, 16);
      entryCasters.add(new Mesh(geometry, shadowCasterMaterial));
      const outline = shapeOutline(body.shape, rocky);
      hostEdges.push(addLine(entryGroup, owned, outline, '#ffcf8f', 1.05, 1.5, 0.7, 17));
    }

    for (const body of parts.features) {
      const geometry = shapeGeometry(body.shape);
      owned.geometries.push(geometry);
      const material = new ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: solidFragment,
        uniforms: {
          ...light(),
          uColor: { value: new Color(TINT[body.material]) },
          uGrain: { value: course * 0.7 },
          uGhost: shared.uGhost,
          uLift: lift,
        },
        transparent: true,
      });
      add(entryGroup, owned, geometry, material, 11);
      const line = addLine(entryGroup, owned, shapeOutline(body.shape), TINT[body.material], 2.0, 1.4, 0.9, 19);
      line.mesh.userData.opacity = 0.9;
      softEdges.push(line);
    }

    for (const body of parts.voids) {
      const geometry = shapeGeometry(body.shape);
      owned.geometries.push(geometry);
      const bounds = shapeBounds(body.shape);
      const underground = bounds.max.y <= 0.05;
      const material = (side: Side, back: number) =>
        new ShaderMaterial({
          vertexShader: vertex,
          fragmentShader: roomFragment,
          uniforms: {
            uNoise: env.uNoise,
            uColor: { value: new Color(TINT.air) },
            uMinY: { value: bounds.min.y },
            uMaxY: { value: bounds.max.y },
            uBack: { value: back },
            uGhost: shared.uGhost,
            uFade: { value: underground ? 0.85 : 1 },
            uLift: lift,
          },
          side,
          transparent: true,
          depthWrite: false,
        });
      // below ground, seen through the opening in the sand and through the glass
      add(entryGroup, owned, geometry, material(BackSide, 1), 12);
      add(entryGroup, owned, geometry, material(FrontSide, 0), 13);
      const line = addLine(entryGroup, owned, shapeOutline(body.shape), '#ffa24d', 1.35, 1.5, 0.95, 18);
      line.mesh.userData.opacity = underground ? 0.8 : 0.95;
      softEdges.push(line);
    }
    return { key, group: entryGroup, casters: entryCasters, owned, hostEdges, softEdges, frontMaterials, classified: parts, window };
  }

  const api: Structure = {
    group,
    casters,
    secrets,
    classified: { hosts: [], voids: [], features: [] },

    prebuild(bodies, scale, viewAzimuth) {
      const key = `${scale}|${viewAzimuth.toFixed(3)}|${JSON.stringify(bodies)}`;
      const had = cache.get(key);
      if (had) return had.group;
      const entry = makeEntry(key, bodies, scale, viewAzimuth);
      cache.set(key, entry);
      for (const [k, e] of cache) {
        if (cache.size <= KEEP) break;
        if (e === active || e === entry) continue;
        cache.delete(k);
        dropEntry(e);
      }
      return entry.group;
    },
    build(bodies, scale, viewAzimuth) {
      shared.uLift.value = Math.max(0.004, scale * 0.0012);
      const key = `${scale}|${viewAzimuth.toFixed(3)}|${JSON.stringify(bodies)}`;
      let entry = cache.get(key);
      if (entry) cache.delete(key);
      else entry = makeEntry(key, bodies, scale, viewAzimuth);
      cache.set(key, entry);
      for (const [k, e] of cache) {
        if (cache.size <= KEEP) break;
        if (e === entry) continue;
        cache.delete(k);
        dropEntry(e);
      }
      if (active && active !== entry) group.remove(active.group);
      group.add(entry.group);
      casters.clear();
      casters.add(entry.casters);
      active = entry;
      api.classified = entry.classified;
      applyGhost();
    },

    setGhost(value) {
      ghost = value;
      applyGhost();
    },
    setPit(pit) {
      if (pit) shared.uPit.value.set(pit.minX, pit.minZ, pit.maxX, pit.maxZ);
      else shared.uPit.value.set(1, 1, -1, -1);
    },
    setSweep(y) {
      shared.uSweepY.value = y;
    },
    setOpen(centre, radius) {
      shared.uOpen.value.set(centre.x, centre.y, centre.z, radius);
    },

    setSecrets(bodies, scale) {
      // new ones are made before the old are dropped, so the shader program is never released
      const old: Owned = { geometries: [...ownedSecrets.geometries], materials: [...ownedSecrets.materials], lines: [...ownedSecrets.lines] };
      ownedSecrets.geometries.length = 0;
      ownedSecrets.materials.length = 0;
      ownedSecrets.lines.length = 0;
      secrets.clear();
      const dropOld = () => {
        for (const l of old.lines) l.dispose();
        for (const g of old.geometries) g.dispose();
        for (const m of old.materials) m.dispose();
      };
      if (!bodies) {
        dropOld();
        return;
      }
      secretSweep.value = -1e9;
      for (const body of bodies) {
        const dense = body.material !== 'air';
        const color = new Color(dense ? COLORS.dense : COLORS.void);
        const geometry = shapeGeometry(body.shape);
        ownedSecrets.geometries.push(geometry);
        const material = (side: Side, back: number) =>
          new ShaderMaterial({
            vertexShader: vertex,
            fragmentShader: secretFragment,
            uniforms: {
              uNoise: env.uNoise,
              uColor: { value: color },
              uSweepY: secretSweep,
              uBack: { value: back },
              uDense: { value: dense ? 1 : 0 },
              uBand: { value: Math.max(0.1, scale * 0.012) },
              uTime: env.uTime,
              uLift: shared.uLift,
            },
            side,
            transparent: true,
            depthWrite: false,
          });
        add(secrets, ownedSecrets, geometry, material(BackSide, 1), 21);
        add(secrets, ownedSecrets, geometry, material(FrontSide, 0), 22);
        const line = addLine(secrets, ownedSecrets, shapeOutline(body.shape), dense ? COLORS.dense : COLORS.void, 1.7, 2.4, 1, 23);
        line.material.depthTest = false;
        line.mesh.userData.top = shapeBounds(body.shape).min.y;
      }
      dropOld();
    },
    setSecretHeight(y) {
      secretSweep.value = y;
      for (const l of ownedSecrets.lines) l.mesh.visible = y >= (l.mesh.userData.top as number);
    },

    dispose() {
      for (const e of cache.values()) dropEntry(e);
      cache.clear();
      active = null;
      group.clear();
      release(ownedSecrets, secrets);
      casters.clear();
    },
  };
  return api;
}
