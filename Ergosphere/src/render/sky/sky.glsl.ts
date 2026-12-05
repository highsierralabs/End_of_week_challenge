// The sky's shaders (plan T05): the pair that draws the stars into one face of the cube, a
// fragment shader that shows the cube as a camera would see it without a black hole (the dev
// page and any plain preview), and one that copies a face of the cube into a flat target so it
// can be read back and measured.
//
// The one thing to know before changing anything: `starRadiance` here and in `splat.ts` are the
// same function and must stay so; the dev page compares the cube they produce with the Float64
// one. The star shader works in the face's own coordinates (right, up, forward), computed in
// the vertex shader, so the fragment shader never sees the cube's frame and the same program
// draws all six faces.
import { CUBE_FACES } from './cubemap';
import { STAR_POINT_BIN_MAX, STAR_POINT_GRID, STAR_POINT_REACH, STAR_POINT_TEXTURE_WIDTH } from './points';
import { SKY_REACH_SIGMAS } from './splat';

/** A number as a GLSL float literal. */
const f = (x: number): string => {
  const text = x.toExponential();
  return text.includes('.') ? text : text.replace('e', '.0e');
};
const v3 = (v: readonly number[]): string => `vec3(${v.map(f).join(', ')})`;
const faces = (key: 'right' | 'up' | 'forward'): string => `vec3[6](${CUBE_FACES.map((c) => v3(c[key])).join(', ')})`;

/**
 * Chunk <skypoints> (rev 3): the stars drawn as points from the lookup table of points.ts, at any
 * width the caller asks for. Needs <skystar>. `starPointBin` and `starPoints` mirror the
 * TypeScript functions of the same names.
 */
export const SKY_POINTS_CHUNK = `const int STAR_POINT_GRID = ${STAR_POINT_GRID};
const int STAR_POINT_WIDTH = ${STAR_POINT_TEXTURE_WIDTH};
const int STAR_POINT_BIN_MAX = ${STAR_POINT_BIN_MAX};
const float STAR_POINT_REACH = ${f(STAR_POINT_REACH)};
const float STAR_POINT_REACH_SIGMAS = ${f(SKY_REACH_SIGMAS)};
const vec3 STAR_FACE_RIGHT[6] = ${faces('right')};
const vec3 STAR_FACE_UP[6] = ${faces('up')};
const vec3 STAR_FACE_FORWARD[6] = ${faces('forward')};

// The bin a direction falls in: the face whose axis has the largest component (x wins ties over
// y over z), then a GRID by GRID square on it.
int starPointBin(vec3 d) {
  vec3 a = abs(d);
  int face = a.x >= a.y && a.x >= a.z ? (d.x >= 0.0 ? 0 : 1) : (a.y >= a.z ? (d.y >= 0.0 ? 2 : 3) : (d.z >= 0.0 ? 4 : 5));
  float m = dot(d, STAR_FACE_FORWARD[face]);
  if (!(m > 0.0)) return 0;
  vec2 uv = vec2(dot(d, STAR_FACE_RIGHT[face]), dot(d, STAR_FACE_UP[face])) / m;
  ivec2 ij = clamp(ivec2(floor((uv + 1.0) * 0.5 * float(STAR_POINT_GRID))), ivec2(0), ivec2(STAR_POINT_GRID - 1));
  return face * STAR_POINT_GRID * STAR_POINT_GRID + ij.y * STAR_POINT_GRID + ij.x;
}

ivec2 starPointTexel(int n) {
  return ivec2(n % STAR_POINT_WIDTH, n / STAR_POINT_WIDTH);
}

// Radiance in direction d (unit, the cube's frame) from the stars of the table, each a Gaussian
// of standard deviation sigma normalised on the sphere. Four sigma must lie within the reach.
vec3 starPoints(highp sampler2D index, highp sampler2D entries, vec3 d, float sigma) {
  vec4 bin = texelFetch(index, starPointTexel(starPointBin(d)), 0);
  int start = int(bin.x + 0.5);
  int count = min(int(bin.y + 0.5), STAR_POINT_BIN_MAX);
  float s2 = max(sigma * sigma, 1.0e-30);
  float cutoff = STAR_POINT_REACH_SIGMAS * STAR_POINT_REACH_SIGMAS * s2;
  // 1 / (2 pi s2 (1 - exp(-k^2 / 2))), as starNorm in splat.ts.
  float norm = 1.0 / (6.283185307179586 * s2 * (1.0 - exp(-0.5 * STAR_POINT_REACH_SIGMAS * STAR_POINT_REACH_SIGMAS)));
  float inv2s2 = 0.5 / s2;
  vec3 sum = vec3(0.0);
  for (int k = 0; k < STAR_POINT_BIN_MAX; k++) {
    if (k >= count) break;
    int e = 2 * (start + k);
    vec4 p = texelFetch(entries, starPointTexel(e), 0);
    vec4 q = texelFetch(entries, starPointTexel(e + 1), 0);
    vec3 c = d - p.xyz;
    sum += starRadiance(dot(c, c), inv2s2, cutoff, norm) * vec3(p.w, q.x, q.y);
  }
  return sum;
}
`;

/** Chunk <skystar>: the radiance of one star's patch. Mirrors `starRadiance` in splat.ts. */
export const SKY_STAR_CHUNK = `// Radiance per unit flux at squared chord distance chord2 from a star: a Gaussian of standard
// deviation sigma (inv2s2 is 1 / (2 sigma^2)) cut off at chord^2 = cutoff, with norm chosen so
// that its integral over the sphere is 1.
float starRadiance(float chord2, float inv2s2, float cutoff, float norm) {
  // The exponent is at most SKY_REACH_SIGMAS^2 / 2 inside the cutoff, so exp cannot underflow to
  // a denormal that some GPUs handle slowly, and outside it the star adds exactly nothing.
  return chord2 < cutoff ? norm * exp(-chord2 * inv2s2) : 0.0;
}
`;

/**
 * Vertex shader of the star pass, for a 'quads' geometry with one instance per star. It puts a
 * square on the face's plane that is sure to cover the star's patch; the fragment shader does
 * the exact work per texel.
 */
export const SKY_STAR_VERT = `#version 300 es
precision highp float;
precision highp int;

#include <quad>

// Unit direction of the star in the cube's frame, and its linear sRGB flux.
in vec3 a_dir;
in vec3 a_flux;

// The face being drawn: its texture coordinate s grows along u_right, t along u_up.
uniform vec3 u_right;
uniform vec3 u_up;
uniform vec3 u_forward;
// Angular radius of a star's patch, radians, and the width of one texel on the face's plane.
uniform float u_reach;
uniform float u_texel;

// The star's direction in the face's coordinates (right, up, forward), and its flux.
flat out vec3 v_star;
flat out vec3 v_flux;

void main() {
  vec3 p = vec3(dot(a_dir, u_right), dot(a_dir, u_up), dot(a_dir, u_forward));
  v_star = p;
  v_flux = a_flux;
  // A face reaches 54.7 degrees from its axis at the corners (forward component 0.577). A star
  // whose forward component is under 0.3 is more than 17 degrees outside the face and cannot
  // touch it; it is also where the division below would blow up. Put it outside the clip volume.
  if (p.z < 0.3) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec2 c = p.xy / p.z;
  // On the face's plane an angle is stretched by at most 1 + |c|^2. Five percent and one texel
  // of margin cover the change of that stretch across the patch.
  float h = u_reach * (1.0 + dot(c, c)) * 1.05 + u_texel;
  gl_Position = vec4(c + quadCorner() * h, 0.0, 1.0);
}
`;

/** Fragment shader of the star pass. Draw with additive blending into a cleared face. */
export const SKY_STAR_FRAG = `#version 300 es
precision highp float;
precision highp int;

#include <skystar>

// Texels along an edge of the face.
uniform float u_size;
uniform float u_inv2s2;
uniform float u_cutoff;
uniform float u_norm;

flat in vec3 v_star;
flat in vec3 v_flux;

out vec4 o_color;

void main() {
  // The direction of this texel's centre, from the pixel position and not from an interpolated
  // input, so that it is exactly the direction a cube lookup assigns to the texel.
  vec2 uv = gl_FragCoord.xy * (2.0 / max(u_size, 1.0)) - 1.0;
  vec3 q = normalize(vec3(uv, 1.0));
  // The chord between two unit vectors: accurate for small angles, where acos of a dot product
  // is not.
  vec3 d = q - v_star;
  float w = starRadiance(dot(d, d), u_inv2s2, u_cutoff, u_norm);
  o_color = vec4(v_flux * w, 0.0);
}
`;

/**
 * Fragment shader that shows the cube through a plain pinhole camera: no lens, no black hole.
 * Pair it with the kit's FULLSCREEN_VERT. The camera's basis is given in the cube's frame.
 * Writes linear radiance times u_gain; with u_display set it also applies a simple curve and
 * the sRGB transfer so the result can go straight to the canvas.
 */
export const SKY_VIEW_FRAG = `#version 300 es
precision highp float;
precision highp int;

uniform highp samplerCube u_sky;
uniform vec3 u_right;
uniform vec3 u_up;
uniform vec3 u_forward;
// Tangent of half the field of view, horizontal and vertical.
uniform vec2 u_tan;
uniform float u_gain;
// Mip level to sample, or a negative number to let the GPU choose from the pixel's footprint.
uniform float u_lod;
// 1: tone curve and sRGB transfer for the canvas. 0: linear radiance, for measuring.
uniform float u_display;
// Brightness of a grid of right ascension (every hour) and declination (every 10 degrees); 0 is off.
uniform float u_grid;

in vec2 v_uv;
out vec4 o_color;

const float PI = 3.141592653589793;

// 1 on a grid line of the given spacing, falling to 0 within about a pixel either side.
float gridLine(float value, float spacing, float pixel) {
  float x = value / spacing;
  float f = abs(x - floor(x + 0.5)) * spacing;
  return 1.0 - smoothstep(0.0, max(pixel, 1e-6) * 1.5, f);
}

void main() {
  vec2 p = (v_uv * 2.0 - 1.0) * u_tan;
  vec3 dir = normalize(u_forward + p.x * u_right + p.y * u_up);
  vec3 radiance = u_lod < 0.0 ? texture(u_sky, dir).rgb : textureLod(u_sky, dir, u_lod).rgb;
  vec3 colour = max(radiance, vec3(0.0)) * u_gain;
  if (u_grid > 0.0) {
    float ra = atan(dir.y, dir.x);
    float dec = asin(clamp(dir.z, -1.0, 1.0));
    // Angle one pixel covers, from how fast the direction changes across the screen.
    float pixel = length(fwidth(dir));
    float cosDec = max(cos(dec), 1e-3);
    float lines = max(gridLine(ra, PI / 12.0, pixel / cosDec), gridLine(dec, PI / 18.0, pixel));
    // The equator and right ascension 0 are drawn brighter so the grid can be read.
    float axes = max(gridLine(dec, PI, pixel), gridLine(ra, 2.0 * PI, pixel / cosDec));
    colour += u_grid * (vec3(0.05, 0.09, 0.12) * lines + vec3(0.12, 0.07, 0.02) * axes);
  }
  if (u_display > 0.5) {
    // A plain shoulder so bright stars do not clip to flat discs, then the sRGB transfer.
    colour = vec3(1.0) - exp(-colour);
    vec3 lo = colour * 12.92;
    vec3 hi = 1.055 * pow(max(colour, vec3(1e-6)), vec3(1.0 / 2.4)) - 0.055;
    colour = mix(lo, hi, step(vec3(0.0031308), colour));
  }
  o_color = vec4(colour, 1.0);
}
`;

/**
 * Fragment shader that copies one mip level of one face of the cube into a flat target, texel
 * for texel when the target has the level's size, so the kit can read it back. Pair it with
 * FULLSCREEN_VERT. The face's basis is given as in the star pass.
 */
export const SKY_FACE_FRAG = `#version 300 es
precision highp float;
precision highp int;

uniform highp samplerCube u_sky;
uniform vec3 u_right;
uniform vec3 u_up;
uniform vec3 u_forward;
uniform float u_lod;

in vec2 v_uv;
out vec4 o_color;

void main() {
  // v_uv at a pixel centre is the texture coordinate of the matching texel's centre, and a
  // lookup exactly at a texel centre returns that texel whatever the filter.
  vec2 uv = v_uv * 2.0 - 1.0;
  vec3 dir = u_forward + uv.x * u_right + uv.y * u_up;
  o_color = vec4(textureLod(u_sky, dir, max(u_lod, 0.0)).rgb, 1.0);
}
`;
