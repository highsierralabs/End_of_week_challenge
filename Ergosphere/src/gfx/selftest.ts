// The shader self-test harness (architecture.md section 10): run a GLSL function on a table of
// inputs on the real GPU and give the results back as floats, so that the plan that owns the
// function can compare them with its Float64 TypeScript reference.
//
// The one thing to know before changing anything: this is the contract between the kit and the
// test shaders of other plans (T02, T03, T21, T22, T26), which are written like this:
//
//   #version 300 es
//   precision highp float;
//   precision highp int;
//   #include <selftest>
//   #include <kerr>
//   out vec4 o_result;                    // or layout(location = n) out vec4 for several outputs
//   void main() {
//     vec4 a = selfTestInput(0);          // the first RGBA texel of this fragment's case
//     o_result = vec4(horizonRadius(a.x, a.y), 0.0, 0.0, 0.0);
//   }
//
// One fragment is one case. `inputs` holds `4 * texelsIn` floats per case and the result holds
// `4 * outputs` floats per case, in case order. Everything is RGBA32F: a self-test on half
// floats would compare rounding, not the function, so without a real 32F target it rejects.
import { FULLSCREEN_VERT } from './kit.glsl';
import { selfTestLayout } from './tiles';
import { GfxError, type Gfx, type Program, type SelfTestOptions } from './types';

export async function runSelfTest(
  gfx: Gfx,
  whenLinked: (program: Program) => Promise<void>,
  name: string,
  fragmentSource: string,
  inputs: Float32Array,
  options: SelfTestOptions = {},
): Promise<Float32Array> {
  const texelsIn = options.texelsIn ?? 1;
  const outputs = options.outputs ?? 1;
  if (!Number.isInteger(outputs) || outputs < 1 || outputs > 4) throw new GfxError(`Self-test ${name}: outputs is 1 to 4, not ${String(outputs)}.`);
  if (gfx.lost) throw new GfxError(`Self-test ${name}: the WebGL context is lost.`);
  if (!gfx.caps.colorFloat32) throw new GfxError(`Self-test ${name}: this GPU cannot draw into 32-bit float textures, so GLSL cannot be compared with its reference here.`);
  const layout = selfTestLayout(inputs.length, texelsIn, gfx.caps.maxTextureSize);

  // Pad the last row with zeros: those fragments are computed and thrown away.
  const padded = new Float32Array(layout.inputWidth * layout.rows * 4);
  padded.set(inputs);
  const input = gfx.dataTexture({ width: layout.inputWidth, height: layout.rows, format: 'rgba32f', data: padded });
  const target = gfx.target({ width: layout.cols, height: layout.rows, format: 'rgba32f', count: outputs });
  const program = gfx.program(FULLSCREEN_VERT, fragmentSource, {
    name: `selftest:${name}`,
    defines: { ...options.defines, SELFTEST_TEXELS_IN: texelsIn, SELFTEST_COLS: layout.cols },
  });
  try {
    await whenLinked(program);
    gfx.state();
    gfx.pass(program, target, { ...options.uniforms, u_selfTestInput: input.texture });
    gfx.bind(null);
    const result = new Float32Array(layout.cases * outputs * 4);
    for (let k = 0; k < outputs; k++) {
      const texels = await gfx.readFloatsAsync(target, undefined, k);
      for (let i = 0; i < layout.cases; i++) {
        const at = (i * outputs + k) * 4;
        result[at] = texels[i * 4]!;
        result[at + 1] = texels[i * 4 + 1]!;
        result[at + 2] = texels[i * 4 + 2]!;
        result[at + 3] = texels[i * 4 + 3]!;
      }
    }
    return result;
  } finally {
    program.dispose();
    target.dispose();
    input.dispose();
  }
}
