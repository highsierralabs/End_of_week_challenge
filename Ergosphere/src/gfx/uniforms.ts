// Uniforms by name: what each GLSL type takes, how array and struct names are spelt, and the
// setters. The name and value rules are pure and tested in Node (tests/gfx/uniforms.test.ts);
// only `buildUniformTable` and `setUniform` touch GL.
//
// The one thing to know before changing anything: GL reports an array uniform `u_x[4]` under the
// name `u_x[0]` with size 4. The table stores it under both `u_x` and `u_x[0]`, takes the whole
// array (or its first elements) in one call, and finds `u_x[2]` on demand. A sampler is given
// its texture unit once, when the table is built, and from then on takes a texture. Matrices
// are given ROW-MAJOR, as `Mat3` in the contracts is; the kit asks GL to transpose them.
import { type UniformValue } from './types';

export type UniformSetter = 'float' | 'int' | 'uint' | 'matrix' | 'sampler';

export interface UniformKind {
  readonly setter: UniformSetter;
  /** Numbers per element: 3 for a vec3, 9 for a mat3, 1 for a sampler. */
  readonly components: number;
  /** For a sampler, the texture target it reads. */
  readonly textureTarget: number;
  /** The GLSL spelling, for messages. */
  readonly glsl: string;
}

const TEXTURE_2D = 0x0de1;
const TEXTURE_3D = 0x806f;
const TEXTURE_CUBE_MAP = 0x8513;
const TEXTURE_2D_ARRAY = 0x8c1a;

const kind = (setter: UniformSetter, components: number, glsl: string, textureTarget = 0): UniformKind => ({ setter, components, textureTarget, glsl });

const KINDS: ReadonlyMap<number, UniformKind> = new Map([
  [0x1406, kind('float', 1, 'float')],
  [0x8b50, kind('float', 2, 'vec2')],
  [0x8b51, kind('float', 3, 'vec3')],
  [0x8b52, kind('float', 4, 'vec4')],
  [0x1404, kind('int', 1, 'int')],
  [0x8b53, kind('int', 2, 'ivec2')],
  [0x8b54, kind('int', 3, 'ivec3')],
  [0x8b55, kind('int', 4, 'ivec4')],
  [0x8b56, kind('int', 1, 'bool')],
  [0x8b57, kind('int', 2, 'bvec2')],
  [0x8b58, kind('int', 3, 'bvec3')],
  [0x8b59, kind('int', 4, 'bvec4')],
  [0x1405, kind('uint', 1, 'uint')],
  [0x8dc6, kind('uint', 2, 'uvec2')],
  [0x8dc7, kind('uint', 3, 'uvec3')],
  [0x8dc8, kind('uint', 4, 'uvec4')],
  [0x8b5a, kind('matrix', 4, 'mat2')],
  [0x8b5b, kind('matrix', 9, 'mat3')],
  [0x8b5c, kind('matrix', 16, 'mat4')],
  [0x8b5e, kind('sampler', 1, 'sampler2D', TEXTURE_2D)],
  [0x8b62, kind('sampler', 1, 'sampler2DShadow', TEXTURE_2D)],
  [0x8dca, kind('sampler', 1, 'isampler2D', TEXTURE_2D)],
  [0x8dd2, kind('sampler', 1, 'usampler2D', TEXTURE_2D)],
  [0x8b5f, kind('sampler', 1, 'sampler3D', TEXTURE_3D)],
  [0x8dcb, kind('sampler', 1, 'isampler3D', TEXTURE_3D)],
  [0x8dd3, kind('sampler', 1, 'usampler3D', TEXTURE_3D)],
  [0x8b60, kind('sampler', 1, 'samplerCube', TEXTURE_CUBE_MAP)],
  [0x8dc5, kind('sampler', 1, 'samplerCubeShadow', TEXTURE_CUBE_MAP)],
  [0x8dcc, kind('sampler', 1, 'isamplerCube', TEXTURE_CUBE_MAP)],
  [0x8dd4, kind('sampler', 1, 'usamplerCube', TEXTURE_CUBE_MAP)],
  [0x8dc1, kind('sampler', 1, 'sampler2DArray', TEXTURE_2D_ARRAY)],
  [0x8dc4, kind('sampler', 1, 'sampler2DArrayShadow', TEXTURE_2D_ARRAY)],
  [0x8dcf, kind('sampler', 1, 'isampler2DArray', TEXTURE_2D_ARRAY)],
  [0x8dd7, kind('sampler', 1, 'usampler2DArray', TEXTURE_2D_ARRAY)],
]);

/** What a GL uniform type takes, or null for a type the kit has no setter for (a non-square matrix). */
export function uniformKind(type: number): UniformKind | null {
  return KINDS.get(type) ?? null;
}

/** `u_x[0]` is how GL names the array `u_x`; a struct member keeps its inner indices: `u_h[2].mass`. */
export function uniformBaseName(activeName: string): string {
  return activeName.endsWith('[0]') ? activeName.slice(0, -3) : activeName;
}

/** Split a trailing element index off a name: `u_x[3]` is element 3 of `u_x`; `u_x` has index null. */
export function parseUniformName(name: string): { readonly base: string; readonly index: number | null } {
  const match = /^(.*)\[(\d+)\]$/.exec(name);
  return match ? { base: match[1]!, index: Number(match[2]) } : { base: name, index: null };
}

const isArrayLike = (value: unknown): value is ArrayLike<number> =>
  typeof value === 'object' && value !== null && typeof (value as { length?: unknown }).length === 'number';

/**
 * Refuse a value the uniform cannot take, with a message that names the uniform: a number for a
 * vec3, eleven floats for a mat3, more elements than the array has. GL itself would only raise
 * INVALID_OPERATION in the console, or quietly set nothing.
 */
export function checkUniformValue(name: string, k: UniformKind, size: number, value: unknown): void {
  const what = `uniform ${k.glsl} ${name}${size > 1 ? `[${size}]` : ''}`;
  if (k.setter === 'sampler') {
    if (value === null || typeof value === 'number') return;
    if (isArrayLike(value)) {
      if (value.length < 1 || value.length > size) throw new TypeError(`${what} takes a texture, or up to ${size} unit number(s); got ${value.length} numbers.`);
      return;
    }
    if (typeof value === 'object') {
      if (size > 1) throw new TypeError(`${what} is an array of samplers: give it unit numbers and bind the textures yourself.`);
      return;
    }
    throw new TypeError(`${what} takes a texture or a unit number.`);
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    if (k.components !== 1) throw new TypeError(`${what} takes ${k.components} numbers, not one.`);
    return;
  }
  if (!isArrayLike(value)) throw new TypeError(`${what} takes ${k.components === 1 ? 'a number' : `${k.components} numbers`}${size > 1 ? ' per element' : ''}.`);
  const n = value.length;
  if (n === 0 || n % k.components !== 0) throw new TypeError(`${what} takes ${k.components} number(s) per element; got ${n}.`);
  if (n > k.components * size) throw new TypeError(`${what} holds ${k.components * size} number(s) at most; got ${n}.`);
}

export interface UniformEntry {
  readonly name: string;
  readonly location: WebGLUniformLocation;
  readonly kind: UniformKind;
  /** Elements from this location to the end of the array; 1 for a plain uniform. */
  readonly size: number;
  /** First texture unit of a sampler; -1 otherwise. */
  readonly unit: number;
}

export type UniformTable = Map<string, UniformEntry>;

/**
 * List the active uniforms of a linked program and give every sampler a texture unit. Makes the
 * program current. Uniforms of a kind the kit cannot set are left out, as are those in blocks.
 */
export function buildUniformTable(gl: WebGL2RenderingContext, program: WebGLProgram): UniformTable {
  const table: UniformTable = new Map();
  gl.useProgram(program);
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number | null;
  let unit = 0;
  for (let i = 0; i < (count ?? 0); i++) {
    const info = gl.getActiveUniform(program, i);
    if (!info) continue;
    const k = uniformKind(info.type);
    const location = gl.getUniformLocation(program, info.name);
    if (!k || !location) continue;
    const base = uniformBaseName(info.name);
    let first = -1;
    if (k.setter === 'sampler') {
      first = unit;
      const units = new Int32Array(info.size);
      for (let j = 0; j < info.size; j++) units[j] = unit++;
      gl.uniform1iv(location, units);
    }
    const entry: UniformEntry = { name: base, location, kind: k, size: info.size, unit: first };
    table.set(base, entry);
    if (base !== info.name) table.set(info.name, entry);
  }
  return table;
}

/** Find a uniform by name, looking up a later element of an array (`u_x[2]`) the first time it is asked for. */
export function findUniform(gl: WebGL2RenderingContext, program: WebGLProgram, table: UniformTable, name: string): UniformEntry | null {
  const known = table.get(name);
  if (known) return known;
  const parsed = parseUniformName(name);
  if (parsed.index === null) return null;
  const whole = table.get(parsed.base);
  if (!whole || parsed.index >= whole.size) return null;
  const location = gl.getUniformLocation(program, name);
  if (!location) return null;
  const entry: UniformEntry = {
    name,
    location,
    kind: whole.kind,
    size: whole.size - parsed.index,
    unit: whole.unit < 0 ? -1 : whole.unit + parsed.index,
  };
  table.set(name, entry);
  return entry;
}

/** Set one uniform of the current program. */
export function setUniform(gl: WebGL2RenderingContext, entry: UniformEntry, value: UniformValue): void {
  const k = entry.kind;
  checkUniformValue(entry.name, k, entry.size, value);
  const at = entry.location;
  if (k.setter === 'sampler') {
    if (typeof value === 'number') gl.uniform1i(at, value);
    else if (isArrayLike(value)) gl.uniform1iv(at, value as Int32List);
    else {
      gl.activeTexture(gl.TEXTURE0 + entry.unit);
      gl.bindTexture(k.textureTarget, value as WebGLTexture | null);
    }
    return;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    const x = Number(value);
    if (k.setter === 'float') gl.uniform1f(at, x);
    else if (k.setter === 'int') gl.uniform1i(at, x);
    else gl.uniform1ui(at, x);
    return;
  }
  const list = value as ArrayLike<number>;
  if (k.setter === 'float') {
    const v = list as Float32List;
    if (k.components === 1) gl.uniform1fv(at, v);
    else if (k.components === 2) gl.uniform2fv(at, v);
    else if (k.components === 3) gl.uniform3fv(at, v);
    else gl.uniform4fv(at, v);
  } else if (k.setter === 'int') {
    const v = list as Int32List;
    if (k.components === 1) gl.uniform1iv(at, v);
    else if (k.components === 2) gl.uniform2iv(at, v);
    else if (k.components === 3) gl.uniform3iv(at, v);
    else gl.uniform4iv(at, v);
  } else if (k.setter === 'uint') {
    const v = list as Uint32List;
    if (k.components === 1) gl.uniform1uiv(at, v);
    else if (k.components === 2) gl.uniform2uiv(at, v);
    else if (k.components === 3) gl.uniform3uiv(at, v);
    else gl.uniform4uiv(at, v);
  } else {
    // Row-major in, like the contracts' Mat3: WebGL2 transposes on the way to GLSL's columns.
    const v = list as Float32List;
    if (k.components === 4) gl.uniformMatrix2fv(at, true, v);
    else if (k.components === 9) gl.uniformMatrix3fv(at, true, v);
    else gl.uniformMatrix4fv(at, true, v);
  }
}
