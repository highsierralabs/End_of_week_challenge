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
