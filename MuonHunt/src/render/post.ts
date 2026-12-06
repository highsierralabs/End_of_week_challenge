// The film: scene, then instruments drawn over it, then bloom on the glows, then a filmic curve,
// a vignette and a little dither against banding in the sky.
import { HalfFloatType, Mesh, PlaneGeometry, Scene as ThreeScene, ShaderMaterial, UnsignedByteType, Vector2, WebGLRenderTarget, type Camera, type Scene, type WebGLRenderer } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { Film } from './film';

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
  /**
   * What the film costs, changeable while it runs: whether the scene is drawn with multisampling
   * (as many samples as the device gave, see film.ts), the size of the bloom relative to the build's
   * own (1, 0.5, 0.25), whether there is bloom at all (0), and whether the buffers are 8 bits a
   * channel (`cheap`: half the memory, but the sun and glows clip at white; moot when the device
   * could only give those).
   */
  configure(options: { msaa: boolean; bloom: number; cheap: boolean }): void;
  /**
   * Draw into a different film from now on (a context that came back could give less than the one
   * before it: see film.ts). The buffers are made again at their next use.
   */
  setFilm(next: Film): void;
  dispose(): void;
}

export function createPost(renderer: WebGLRenderer, scene: Scene, overlay: Scene, camera: Camera, quality: 'high' | 'low', film: Film): Post {
  let current = film;
  const target = new WebGLRenderTarget(1, 1, { type: film.type === 'half' ? HalfFloatType : UnsignedByteType, samples: film.samples });
  const composer = new EffectComposer(renderer, target);
  // Only the second buffer takes the scene (RenderPass draws into the read buffer, which is it at
  // the start of every frame). The first only holds the result of full-screen passes, where every
  // sample is alike, so multisampling it costs memory traffic and changes no pixel.
  composer.renderTarget1.samples = 0;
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

  // every buffer of the film, to be given another type together
  const buffers = (): WebGLRenderTarget[] => [composer.renderTarget1, composer.renderTarget2, bloom.renderTargetBright, ...bloom.renderTargetsHorizontal, ...bloom.renderTargetsVertical];
  let bytes = film.type === 'byte';
  const setBytes = (on: boolean) => {
    if (on === bytes) return;
    bytes = on;
    for (const b of buffers()) {
      b.texture.type = on ? UnsignedByteType : HalfFloatType;
      // three builds a target's framebuffers and texture again at its next use
      b.dispose();
    }
  };
  // a device that could give only 8 bits has them everywhere from the start (bloom builds half-float ones)
  if (bytes) for (const b of buffers()) b.texture.type = UnsignedByteType;

  // what the level asked for, and the samples and type the film allows: both decide the buffers
  let asked = { msaa: true, cheap: false };
  const applyFilm = () => {
    const want = asked.msaa ? current.samples : 0;
    if (composer.renderTarget2.samples !== want) {
      composer.renderTarget2.samples = want;
      // three builds a target's framebuffers again at its next use
      composer.renderTarget2.dispose();
    }
    // a device that can only give 8 bits has them always; the cheap levels choose them on one that can do both
    setBytes(current.type === 'byte' || asked.cheap);
  };

  let size = { width: 1, height: 1, pixelRatio: 1 };
  let bloomScale = 1;
  const fitBloom = () => {
    // bloom needs no more than half resolution; on phones a quarter
    const k = (quality === 'high' ? 1 : 0.5) * bloomScale;
    bloom.setSize(Math.max(8, size.width * size.pixelRatio * k), Math.max(8, size.height * size.pixelRatio * k));
  };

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
      size = { width, height, pixelRatio };
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);
      fitBloom();
    },
    configure(options) {
      asked = { msaa: options.msaa, cheap: options.cheap };
      applyFilm();
      bloom.enabled = options.bloom > 0;
      if (options.bloom > 0 && options.bloom !== bloomScale) {
        bloomScale = options.bloom;
        fitBloom();
      }
    },
    setFilm(next) {
      current = next;
      applyFilm();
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
