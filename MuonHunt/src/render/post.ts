// The film: scene, then instruments drawn over it, then bloom on the glows, then a filmic curve,
// a vignette and a little dither against banding in the sky.
import { HalfFloatType, Mesh, PlaneGeometry, Scene as ThreeScene, ShaderMaterial, Vector2, WebGLRenderTarget, type Camera, type Scene, type WebGLRenderer } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

const finalShader = {
  uniforms: {
    tDiffuse: { value: null },
    uExposure: { value: 1.05 },
    uVignette: { value: 0.34 },
  },
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uExposure;
uniform float uVignette;
varying vec2 vUv;

// a shoulder that rolls highlights off without turning the cyan and magenta into other colours
vec3 filmic(vec3 x) {
  float peak = max(x.r, max(x.g, x.b));
  if (peak < 1e-5) return x;
  const float knee = 0.62;
  float mapped = peak <= knee ? peak : knee + (1.0 - knee) * (1.0 - exp(-(peak - knee) / (1.0 - knee)));
  vec3 col = x * (mapped / peak);
  // very bright things drift to white, as on film
  float white = smoothstep(1.2, 8.0, peak);
  col = mix(col, vec3(mapped), white * 0.45);
  return col;
}
vec3 toSRGB(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
void main() {
  vec3 col = texture2D(tDiffuse, vUv).rgb * uExposure;
  vec2 q = vUv - 0.5;
  col *= 1.0 - uVignette * smoothstep(0.18, 0.78, dot(q * vec2(1.05, 1.2), q * vec2(1.05, 1.2)) * 1.9);
  col = toSRGB(filmic(col));
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  col += (n - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`,
};

// One pixel of NaN or infinity would be smeared over the whole frame by the bloom. This pass
// drops such values first, so a rare bad pixel costs one pixel and not the picture.
const guardShader = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: finalShader.vertexShader,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tDiffuse, vUv).rgb;
  bool bad = !(c.r == c.r) || !(c.g == c.g) || !(c.b == c.b);
  c = bad ? vec3(0.0) : min(max(c, vec3(0.0)), vec3(48.0));
  gl_FragColor = vec4(c, 1.0);
}
`,
};

export interface Post {
  render(): void;
  /**
   * Start building the shader programs of these scenes and of the post passes now, all together,
   * so the graphics driver can compile them side by side instead of one after another as each is
   * first drawn. They are built for the render target they will be drawn into (a program is keyed
   * by its output colour space), so the first real frame finds them ready.
   */
  precompile(scenes: Scene[]): void;
  setSize(width: number, height: number, pixelRatio: number): void;
  dispose(): void;
}

export function createPost(renderer: WebGLRenderer, scene: Scene, overlay: Scene, camera: Camera, quality: 'high' | 'low'): Post {
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: quality === 'high' ? 4 : 0 });
  const composer = new EffectComposer(renderer, target);
  const main = new RenderPass(scene, camera);
  const over = new RenderPass(overlay, camera);
  over.clear = false;
  over.clearDepth = true;
  const bloom = new UnrealBloomPass(new Vector2(256, 256), 0.42, 0.5, 1.0);
  const out = new ShaderPass(new ShaderMaterial(finalShader));
  const guard = new ShaderPass(new ShaderMaterial(guardShader));
  composer.addPass(main);
  composer.addPass(over);
  composer.addPass(guard);
  composer.addPass(bloom);
  composer.addPass(out);

  return {
    render: () => composer.render(),
    precompile(scenes) {
      const plane = new PlaneGeometry(2, 2);
      const into = (materials: ShaderMaterial[]) => {
        const quads = new ThreeScene();
        for (const m of materials) quads.add(new Mesh(plane, m));
        return quads;
      };
      const previous = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      for (const s of scenes) renderer.compile(s, camera);
      renderer.compile(into([guard.material as ShaderMaterial, bloom.materialHighPassFilter, ...bloom.separableBlurMaterials, bloom.compositeMaterial, bloom.blendMaterial]), camera);
      // the last pass draws to the window itself
      renderer.setRenderTarget(null);
      renderer.compile(into([out.material as ShaderMaterial]), camera);
      renderer.setRenderTarget(previous);
      plane.dispose();
    },
    setSize(width, height, pixelRatio) {
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);
      // bloom needs no more than half resolution; on phones a quarter
      const k = quality === 'high' ? 1 : 0.5;
      bloom.setSize(width * pixelRatio * k, height * pixelRatio * k);
    },
    dispose() {
      composer.dispose();
      bloom.dispose();
      guard.dispose();
      out.dispose();
      target.dispose();
    },
  };
}
