// The site itself, drawn only from its bodies: host stone that can be solid or a glass ghost,
// known air spaces as dark lamp-lit rooms, known solids tinted by material, and the hidden bodies
// that a reveal opens.
import {
  BackSide,
  Color,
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
varying vec3 vWorld;
varying vec3 vNormal;

float edgeLine(float coord, float widthIn) {
  float f = fract(coord);
  float d = min(f, 1.0 - f);
  float w = fwidth(coord);
  return (1.0 - smoothstep(widthIn, widthIn + w * 1.4, d)) * (1.0 - smoothstep(0.22, 0.55, w));
}

void main() {
  // where the sand is opened for what lies below, the floor of the structure opens too
  if (vNormal.y < -0.9 && vWorld.x > uPit.x && vWorld.z > uPit.y && vWorld.x < uPit.z && vWorld.z < uPit.w) discard;
  // a normal can arrive as zero where a mesh pinches to a point: never normalize that
  vec3 n = length(vNormal) > 1e-4 ? normalize(vNormal) : vec3(0.0, 1.0, 0.0);
  if (!gl_FrontFacing) n = -n;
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
    float fold = fbm(vWorld.xz / (uCourse * 9.0)) * 3.5 + vnoise3(nz * 0.45) * 0.8;
    float s = c * 0.5 + fold;
    float band = hash12(vec2(floor(s), 5.0));
    albedo = mix(albedo * vec3(0.72, 0.66, 0.68), albedo * vec3(1.22, 1.08, 0.94), band);
    albedo *= 0.82 + 0.36 * vnoise3(nz * 1.6);
    line = edgeLine(s, 0.03) * 0.8;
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
    albedo = mix(albedo * vec3(0.66, 0.58, 0.62), albedo * vec3(1.2, 0.98, 0.86), hash12(vec2(floor(s), 9.0)));
    albedo *= 0.6 + 0.8 * vnoise3(nz * 2.4);
    line = edgeLine(s, 0.025) * 0.55;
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
  float back = pow(max(dot(-v, uSunDir), 0.0), 3.0);
  // sand throws warm light back up the foot of a wall; a thread of sun runs round the far edge
  vec3 solid = lit * (0.84 + 0.2 * smoothstep(0.0, 0.25, h)) + albedo * uBounce * 3.4 * (1.0 - smoothstep(0.0, 0.4, h)) * (0.4 + 0.6 * (1.0 - abs(nb.y)));
  solid += uSunColor * (fres * 0.55 + 0.05) * back * 0.5;
  solid = applyHaze(solid, vWorld);

  // ghost: nearly clear head on, bright at grazing angles and along the joints
  vec3 glow = vec3(1.0, 0.56, 0.24);
  float footWidth = uStyle > 0.5 && uStyle < 1.5 || uStyle > 2.5 ? 0.16 : 0.085;
  float plinth = 1.0 - smoothstep(0.015, footWidth, h);
  vec3 glass;
  float alpha;
  if (uBack > 0.5) {
    glass = lit * 0.34 + vec3(0.022, 0.012, 0.030) + glow * line * 0.025;
    alpha = 0.52 + line * 0.14 + fres * 0.1;
    if (vNormal.y < -0.9) {
      // the floor of the structure: a dim plan with a survey grid
      vec2 g = vWorld.xz / (uCourse * 8.0);
      float grid = max(edgeLine(g.x, 0.008), edgeLine(g.y, 0.008));
      glass = vec3(0.026, 0.013, 0.032) + glow * grid * 0.075;
      alpha = 0.8 + grid * 0.1;
    }
  } else {
    glass = lit * 0.72 + glow * (line * 0.17 + fres * 0.34);
    // hills and cones are drawn denser than cut stone, so they still read as mountains
    float body = uStyle > 0.5 && uStyle < 1.5 ? 0.17 : (uStyle > 2.5 ? 0.19 : (uStyle > 1.5 ? 0.07 : 0.05));
    alpha = body + fres * 0.30 + line * 0.095 + wrap * 0.07;
  }
  alpha = max(alpha, plinth * 0.74 * step(-0.9, vNormal.y));
  glass = mix(glass, lit * 0.85, plinth * step(-0.9, vNormal.y));

  // the far walls of a ghost are in shade: keep their foot from glowing
  if (uBack > 0.5) glass = mix(glass, lit * 0.34 + vec3(0.022, 0.012, 0.030), plinth * 0.7);

  vec3 col = mix(solid, glass, uGhost);
  float a = mix(1.0, clamp(alpha, 0.0, 0.92), uGhost);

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
  build(bodies: Body[], scale: number): void;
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
  const owned = emptyOwned();
  const ownedSecrets = emptyOwned();
  const shared = {
    uLift: { value: 0.01 },
    uGhost: { value: 1 },
    uSweepY: { value: -1e9 },
    uOpen: { value: new Vector4() },
    uPit: { value: new Vector4(1, 1, -1, -1) },
  };
  const secretSweep = { value: -1e9 };
  let hostEdges: FatLine[] = [];
  let softEdges: FatLine[] = [];
  let frontMaterials: ShaderMaterial[] = [];
  let ghost = 1;

  const light = () => ({
    uSunDir: env.uSunDir,
    uSunColor: env.uSunColor,
    uSkyAmbient: env.uSkyAmbient,
    uBounce: env.uBounce,
    uHaze: env.uHaze,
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
    for (const m of frontMaterials) m.depthWrite = ghost < 0.5;
    for (const l of hostEdges) l.material.opacity = 0.1 + 0.62 * ghost;
    for (const l of softEdges) {
      l.material.opacity = (l.mesh.userData.opacity as number) * ghost;
      l.mesh.visible = ghost > 0.02;
    }
  }

  const api: Structure = {
    group,
    casters,
    secrets,
    classified: { hosts: [], voids: [], features: [] },

    build(bodies, scale) {
      shared.uLift.value = Math.max(0.004, scale * 0.0012);
      release(owned, group);
      casters.clear();
      hostEdges = [];
      softEdges = [];
      frontMaterials = [];
      const parts = classify(bodies);
      api.classified = parts;
      const course = Math.min(2.1, Math.max(0.45, scale / 62));

      for (const body of parts.hosts) {
        const natural = body.shape.kind === 'dome' || body.shape.kind === 'frustum';
        const geometry = shapeGeometry(body.shape, natural && NATURAL.has(body.material));
        owned.geometries.push(geometry);
        const bounds = shapeBounds(body.shape);
        const material = (side: Side, back: number) =>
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
              uLift: shared.uLift,
            },
            side,
            transparent: true,
            depthWrite: false,
          });
        add(group, owned, geometry, material(BackSide, 1), 10);
        const front = material(FrontSide, 0);
        frontMaterials.push(front);
        add(group, owned, geometry, front, 16);
        casters.add(new Mesh(geometry, shadowCasterMaterial));
        const outline = shapeOutline(body.shape, natural && NATURAL.has(body.material));
        hostEdges.push(addLine(group, owned, outline, '#ffcf8f', 1.05, 1.5, 0.7, 17));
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
            uLift: shared.uLift,
          },
          transparent: true,
        });
        add(group, owned, geometry, material, 11);
        const line = addLine(group, owned, shapeOutline(body.shape), TINT[body.material], 2.0, 1.4, 0.9, 19);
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
              uColor: { value: new Color(TINT.air) },
              uMinY: { value: bounds.min.y },
              uMaxY: { value: bounds.max.y },
              uBack: { value: back },
              uGhost: shared.uGhost,
              uFade: { value: underground ? 0.85 : 1 },
              uLift: shared.uLift,
            },
            side,
            transparent: true,
            depthWrite: false,
          });
        // below ground, seen through the opening in the sand and through the glass
        add(group, owned, geometry, material(BackSide, 1), 12);
        add(group, owned, geometry, material(FrontSide, 0), 13);
        const line = addLine(group, owned, shapeOutline(body.shape), '#ffa24d', 1.35, 1.5, 0.95, 18);
        line.mesh.userData.opacity = underground ? 0.8 : 0.95;
        softEdges.push(line);
      }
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
      release(ownedSecrets, secrets);
      if (!bodies) return;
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
    },
    setSecretHeight(y) {
      secretSweep.value = y;
      for (const l of ownedSecrets.lines) l.mesh.visible = y >= (l.mesh.userData.top as number);
    },

    dispose() {
      release(owned, group);
      release(ownedSecrets, secrets);
      casters.clear();
    },
  };
  return api;
}
