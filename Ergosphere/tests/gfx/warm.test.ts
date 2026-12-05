// Warming a program (plan T01 Rev 3, backlog D4): how many attachments a fragment shader writes,
// which decides the probe a warm-up draws into, and the clamp to what the GPU allows.
import { describe, expect, it } from 'vitest';
import { countOutputs, warmAttachments } from '../../src/gfx/warm';

describe('countOutputs', () => {
  it('is one past the highest location', () => {
    const lens = ['layout(location = 0) out vec4 o_color;', 'layout(location = 1) out vec4 o_distance;', 'layout(location = 2) out vec4 o_sky;', 'layout(location = 3) out vec4 o_gas;'].join('\n');
    expect(countOutputs(lens)).toBe(4);
    expect(countOutputs('layout( location=2 )out vec4 a;\nlayout(location = 0) out vec4 b;')).toBe(3);
  });

  it('is 1 for a shader with one plain output, or none named', () => {
    expect(countOutputs('out vec4 fragColor;\nvoid main() { fragColor = vec4(1.0); }')).toBe(1);
    expect(countOutputs('void main() {}')).toBe(1);
  });

  it('does not count inputs or uniforms', () => {
    expect(countOutputs('layout(location = 0) in vec3 a_pos;\nlayout(location = 0) out vec4 o;')).toBe(1);
  });

  // Rev 4: the lens shader's variants differ only by defines (plan T04 Rev 11).
  const variants = [
    '#if defined(ONLY)',
    'layout(location = 0) out vec4 o_gas;',
    '#elif defined(PACKED)',
    'layout(location = 0) out highp uvec4 o_packed;',
    '#else',
    'layout(location = 0) out vec4 o_color;',
    'layout(location = 1) out vec4 o_distance;',
    'layout(location = 2) out vec4 o_sky;',
    '#ifdef GAS',
    'layout(location = 3) out vec4 o_gas;',
    '#endif',
    '#endif',
  ].join('\n');
  const withDefines = (...names: string[]): string => ['#version 300 es', ...names.map((n) => `#define ${n}`), variants].join('\n');

  it('leaves out the outputs of branches the preprocessor drops', () => {
    expect(countOutputs(withDefines())).toBe(3);
    expect(countOutputs(withDefines('GAS'))).toBe(4);
    expect(countOutputs(withDefines('PACKED'))).toBe(1);
    expect(countOutputs(withDefines('PACKED', 'GAS'))).toBe(1);
    expect(countOutputs(withDefines('ONLY', 'GAS'))).toBe(1);
    expect(countOutputs('#ifndef A\nlayout(location = 1) out vec4 b;\n#endif')).toBe(2);
    expect(countOutputs('#define A 1\n#ifndef A\nlayout(location = 1) out vec4 b;\n#endif')).toBe(1);
    expect(countOutputs('#define A\n#undef A\n#if !defined(A)\nlayout(location = 2) out vec4 b;\n#endif')).toBe(3);
  });

  it('counts every branch of a condition it cannot read, as before', () => {
    expect(countOutputs('#if A > 1\nlayout(location = 0) out vec4 a;\n#else\nlayout(location = 3) out vec4 b;\n#endif')).toBe(4);
  });
});

describe('warmAttachments', () => {
  it('takes what the shader writes, or what was asked, within the GPU limit and at least one', () => {
    expect(warmAttachments(4, 8)).toBe(4);
    expect(warmAttachments(4, 3)).toBe(3);
    expect(warmAttachments(2, 8, 3)).toBe(3);
    expect(warmAttachments(1, 8, 0)).toBe(1);
    expect(warmAttachments(4, 0)).toBe(1);
  });
});
