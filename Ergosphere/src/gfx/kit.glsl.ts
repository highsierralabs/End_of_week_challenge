// The kit's own GLSL: the vertex shader of every full-screen pass and the two chunks the kit
// registers by itself, `quad` (corners of an instanced quad) and `selftest` (the input side of
// the shader self-test harness).
//
// The one thing to know before changing anything: other plans' shaders are written against
// these names (`v_uv`, `quadCorner`, `selfTestInput`, `selfTestCase`). Renaming one breaks
// shaders in folders this plan does not own.

/**
 * Vertex shader for a full-screen pass: one triangle that covers the viewport, built from
 * gl_VertexID, so it needs no buffers. `v_uv` runs from 0 to 1 across the target, origin at the
 * bottom left. Draw it with `gfx.drawFullscreen()` or `gfx.pass()`.
 */
export const FULLSCREEN_VERT = `#version 300 es
precision highp float;
precision highp int;

out vec2 v_uv;

void main() {
  // Vertices 0, 1, 2 land on (0,0), (2,0), (0,2): a triangle whose lower left half is the screen.
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  v_uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

/**
 * Chunk <quad>, for vertex shaders drawn with a 'quads' geometry: the corner of the current
 * vertex of an instanced quad, each component -1 or 1, in triangle-strip order.
 */
export const QUAD_CHUNK = `// Corner of an instanced quad: (-1,-1), (1,-1), (-1,1), (1,1) for vertices 0 to 3.
vec2 quadCorner() {
  return vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)) * 2.0 - 1.0;
}
`;

/**
 * Chunk <selftest>, for fragment shaders run by `gfx.runSelfTest`. Each fragment is one case.
 * `selfTestInput(j)` is the j-th RGBA texel of this case's inputs (j from 0 to texelsIn - 1)
 * and `selfTestCase()` is the case's index. The harness defines SELFTEST_TEXELS_IN and
 * SELFTEST_COLS and sets the sampler.
 */
export const SELFTEST_CHUNK = `uniform highp sampler2D u_selfTestInput;

// Index of the case this fragment computes, counting along rows from the bottom left.
int selfTestCase() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  return p.y * SELFTEST_COLS + p.x;
}

// The j-th input texel of this fragment's case.
vec4 selfTestInput(int j) {
  ivec2 p = ivec2(gl_FragCoord.xy);
  return texelFetch(u_selfTestInput, ivec2(p.x * SELFTEST_TEXELS_IN + j, p.y), 0);
}
`;

/** Fragment shader that copies a texture to the bound target, texel for texel when the sizes match. */
export const COPY_FRAG = `#version 300 es
precision highp float;
precision highp int;

uniform highp sampler2D u_source;
in vec2 v_uv;
out vec4 o_color;

void main() {
  o_color = texture(u_source, v_uv);
}
`;
