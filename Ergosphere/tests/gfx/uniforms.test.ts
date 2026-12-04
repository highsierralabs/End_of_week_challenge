// Uniform names and values: how GL spells arrays and struct members, and which values each GLSL
// type takes. The type numbers are the WebGL2 constants (FLOAT_VEC3 is 0x8B51 and so on).
import { describe, expect, it } from 'vitest';
import { checkUniformValue, parseUniformName, uniformBaseName, uniformKind } from '../../src/gfx/uniforms';

const FLOAT = 0x1406;
const VEC3 = 0x8b51;
const INT = 0x1404;
const BOOL = 0x8b56;
const UVEC2 = 0x8dc6;
const MAT3 = 0x8b5b;
const MAT4 = 0x8b5c;
const SAMPLER_2D = 0x8b5e;
const SAMPLER_CUBE = 0x8b60;
const MAT2X3 = 0x8b65;

describe('uniform names', () => {
  it('strips the [0] GL puts on an array', () => {
    expect(uniformBaseName('u_holePos[0]')).toBe('u_holePos');
    expect(uniformBaseName('u_time')).toBe('u_time');
  });

  it('keeps the inner indices of a struct member', () => {
    expect(uniformBaseName('u_holes[2].mass')).toBe('u_holes[2].mass');
    expect(uniformBaseName('u_holes[1].spin[0]')).toBe('u_holes[1].spin');
  });

  it('splits a trailing element index off', () => {
    expect(parseUniformName('u_x[3]')).toEqual({ base: 'u_x', index: 3 });
    expect(parseUniformName('u_x')).toEqual({ base: 'u_x', index: null });
    expect(parseUniformName('u_holes[2].mass')).toEqual({ base: 'u_holes[2].mass', index: null });
    expect(parseUniformName('u_holes[1].spin[2]')).toEqual({ base: 'u_holes[1].spin', index: 2 });
  });
});

describe('uniformKind', () => {
  it('knows the setter and the size of each type', () => {
    expect(uniformKind(FLOAT)).toMatchObject({ setter: 'float', components: 1, glsl: 'float' });
    expect(uniformKind(VEC3)).toMatchObject({ setter: 'float', components: 3, glsl: 'vec3' });
    expect(uniformKind(INT)).toMatchObject({ setter: 'int', components: 1 });
    expect(uniformKind(BOOL)).toMatchObject({ setter: 'int', components: 1, glsl: 'bool' });
    expect(uniformKind(UVEC2)).toMatchObject({ setter: 'uint', components: 2 });
    expect(uniformKind(MAT3)).toMatchObject({ setter: 'matrix', components: 9 });
    expect(uniformKind(MAT4)).toMatchObject({ setter: 'matrix', components: 16 });
  });

  it('gives each sampler the texture target it reads', () => {
    expect(uniformKind(SAMPLER_2D)).toMatchObject({ setter: 'sampler', textureTarget: 0x0de1 });
    expect(uniformKind(SAMPLER_CUBE)).toMatchObject({ setter: 'sampler', textureTarget: 0x8513 });
  });

  it('has no setter for a non-square matrix', () => {
    expect(uniformKind(MAT2X3)).toBeNull();
    expect(uniformKind(0)).toBeNull();
  });
});

describe('checkUniformValue', () => {
  const float = uniformKind(FLOAT)!;
  const vec3 = uniformKind(VEC3)!;
  const mat3 = uniformKind(MAT3)!;
  const bool = uniformKind(BOOL)!;
  const sampler = uniformKind(SAMPLER_2D)!;

  it('takes what fits', () => {
    expect(() => checkUniformValue('u_time', float, 1, 1.5)).not.toThrow();
    expect(() => checkUniformValue('u_on', bool, 1, true)).not.toThrow();
    expect(() => checkUniformValue('u_pos', vec3, 1, [1, 2, 3])).not.toThrow();
    expect(() => checkUniformValue('u_pos', vec3, 1, new Float32Array(3))).not.toThrow();
    expect(() => checkUniformValue('u_rot', mat3, 1, [1, 0, 0, 0, 1, 0, 0, 0, 1])).not.toThrow();
  });

  it('takes a whole array or its first elements', () => {
    // vec3 u_holePos[MAX_HOLES] with MAX_HOLES = 4.
    expect(() => checkUniformValue('u_holePos', vec3, 4, new Float32Array(12))).not.toThrow();
    expect(() => checkUniformValue('u_holePos', vec3, 4, new Float32Array(6))).not.toThrow();
    expect(() => checkUniformValue('u_mass', float, 4, [1, 2, 3, 4])).not.toThrow();
    expect(() => checkUniformValue('u_mass', float, 4, new Float32Array(2))).not.toThrow();
  });

  it('refuses a value of the wrong shape and names the uniform', () => {
    expect(() => checkUniformValue('u_pos', vec3, 1, 1)).toThrow(/uniform vec3 u_pos takes 3 numbers, not one/);
    expect(() => checkUniformValue('u_pos', vec3, 1, [1, 2])).toThrow(/u_pos/);
    expect(() => checkUniformValue('u_pos', vec3, 1, [1, 2, 3, 4, 5, 6])).toThrow(/holds 3 number\(s\) at most; got 6/);
    expect(() => checkUniformValue('u_holePos', vec3, 4, new Float32Array(13))).toThrow(/u_holePos\[4\]/);
    expect(() => checkUniformValue('u_holePos', vec3, 4, new Float32Array(15))).toThrow(/at most/);
    expect(() => checkUniformValue('u_rot', mat3, 1, new Float32Array(16))).toThrow(TypeError);
    expect(() => checkUniformValue('u_time', float, 1, [])).toThrow(TypeError);
    expect(() => checkUniformValue('u_time', float, 1, null)).toThrow(TypeError);
    expect(() => checkUniformValue('u_time', float, 1, 'fast')).toThrow(TypeError);
  });

  it('gives a sampler a texture, nothing, or a unit number', () => {
    const texture = {}; // stands for a WebGLTexture, which Node does not have
    expect(() => checkUniformValue('u_sky', sampler, 1, texture)).not.toThrow();
    expect(() => checkUniformValue('u_sky', sampler, 1, null)).not.toThrow();
    expect(() => checkUniformValue('u_sky', sampler, 1, 3)).not.toThrow();
    expect(() => checkUniformValue('u_maps', sampler, 2, [0, 1])).not.toThrow();
    expect(() => checkUniformValue('u_maps', sampler, 2, [0, 1, 2])).toThrow(TypeError);
    expect(() => checkUniformValue('u_maps', sampler, 2, texture)).toThrow(/array of samplers/);
    expect(() => checkUniformValue('u_sky', sampler, 1, true)).toThrow(TypeError);
  });
});
