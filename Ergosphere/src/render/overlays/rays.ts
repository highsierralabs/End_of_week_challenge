// The paths of traced light rays, drawn into the scene stage as glowing lines (plan T16 Rev 6, for
// the "Trace a ray" tool of plan T20 Rev 5).
//
// The one thing to know before changing anything: a ray's path is a DIAGRAM like the other
// overlays: its coordinate positions in straight-line perspective. But unlike them it is drawn
// in the scene stage, before tone mapping, depth-tested against the lens picture's first-hit
// distance and writing none, the way this plan's trails are (they share the shaders,
// TRAIL_VERT and TRAIL_FRAG of bodies.glsl.ts): so the part of a ray behind the shadow or the
// disk is hidden, and its radiance above one makes it glow through the bloom. Nothing is
// compiled until the first ray exists, so the layer costs the first picture nothing.
import { type FrameContext, type RenderLayer } from '../../contracts/render';
import { BODY_STRIDE, OFF_POS } from '../../contracts/sim';
import { type Geometry, type Gfx, type Program } from '../../gfx/index';
import { HDR_SAFE_CHUNK, SCENE_DEPTH_CHUNK } from '../pipeline/index';
import { TRAIL_FRAG, TRAIL_VERT } from '../bodies/bodies.glsl';
import { apparentRel, createFlatView, pixelScale, setFlatView } from '../bodies/view';
import { rayPaths } from './rayStore';

/** Radiance of a ray's bright core, and of the one being looked at (bloom makes both glow). */
// Kept low enough that tone mapping leaves each ray its colour (at 3.2 a yellow ray came out
// white, seen in the browser 2026-12-05); the halo is what glows.
export const RAY_CORE_RADIANCE = 0.9;
export const RAY_CURRENT_RADIANCE = 1.3;
/** Radiance and half width (CSS pixels) of the soft halo under the core. */
export const RAY_HALO_RADIANCE = 0.35;
export const RAY_HALO_HALF_PX = 4;
export const RAY_CORE_HALF_PX = 1.1;

const srgbToLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

export function createRayPaths(gfx: Gfx): RenderLayer {
  const view = createFlatView();
  let program: Program | null = null;
  let geometry: Geometry | null = null;
  let p0 = new Float32Array(4 * 4096);
  let p1 = new Float32Array(4 * 4096);
  let tint = new Float32Array(4 * 4096);
  let built = p0;
  let seen = new Float64Array(3 * 4096);
  const uniforms = { u_right: new Float32Array(3), u_up: new Float32Array(3), u_fwd: new Float32Array(3), u_tan: new Float32Array(2), u_focal: 1, u_viewport: new Float32Array(2) };

  const room = (n: number): void => {
    if (n * 4 <= p0.length) return;
    let size = p0.length;
    while (size < n * 4) size *= 2;
    p0 = new Float32Array(size);
    p1 = new Float32Array(size);
    tint = new Float32Array(size);
  };

  return {
    draw(ctx: FrameContext): void {
      const list = rayPaths.list;
      if (list.length === 0) return;
      if (!program) {
        if (!gfx.hasChunk('scenedepth')) gfx.registerChunk('scenedepth', SCENE_DEPTH_CHUNK);
        if (!gfx.hasChunk('hdrsafe')) gfx.registerChunk('hdrsafe', HDR_SAFE_CHUNK);
        program = gfx.program(TRAIL_VERT, TRAIL_FRAG, { name: 'ray paths' });
      }
      setFlatView(view, ctx.camera, ctx.frame, ctx.width, ctx.height);
      const scale = pixelScale(gfx.canvas, ctx.width);
      const snap = ctx.snapshot;
      const u = view.unit;

      let total = 0;
      for (const r of list) total += 2 * Math.max(0, r.count - 1);
      room(total);
      let n = 0;
      // Halos first, then cores, so a core is never under another ray's halo.
      for (let pass = 0; pass < 2; pass++) {
        for (const r of list) {
          // The anchor hole where it is now; where it was if it is gone.
          let ax = r.anchor[0];
          let ay = r.anchor[1];
          let az = r.anchor[2];
          if (r.anchorId !== null) {
            const m = Math.min(snap.n, snap.meta.length);
            for (let i = 0; i < m; i++) {
              if (snap.meta[i]!.id !== r.anchorId) continue;
              ax = snap.state[i * BODY_STRIDE + OFF_POS] ?? ax;
              ay = snap.state[i * BODY_STRIDE + OFF_POS + 1] ?? ay;
              az = snap.state[i * BODY_STRIDE + OFF_POS + 2] ?? az;
              break;
            }
          }
          const ox = ax - view.cx;
          const oy = ay - view.cy;
          const oz = az - view.cz;
          const radiance = pass === 0 ? RAY_HALO_RADIANCE : r.current ? RAY_CURRENT_RADIANCE : RAY_CORE_RADIANCE;
          const half = (pass === 0 ? RAY_HALO_HALF_PX : RAY_CORE_HALF_PX) * scale * (r.current ? 1.25 : 1);
          const red = srgbToLinear(r.rgb[0]) * radiance;
          const green = srgbToLinear(r.rgb[1]) * radiance;
          const blue = srgbToLinear(r.rgb[2]) * radiance;
          const tailLen = Math.max(1, r.count - 1 - r.tailFrom);
          const pts = r.points;
          if (seen.length < r.count * 3) seen = new Float64Array(r.count * 3 * 2);
          // Each point where the camera's own optics put it (T16 Rev 2's `apparentRel`, as the
          // bodies and trails are drawn), so a ray seen from the camera it was traced from starts
          // on the pixel that was clicked, aberration of the moving camera included.
          for (let i = 0; i < r.count; i++) apparentRel(view, ox + pts[i * 3]!, oy + pts[i * 3 + 1]!, oz + pts[i * 3 + 2]!, seen, i * 3);
          for (let i = 0; i + 1 < r.count; i++) {
            const o = n * 4;
            // Opacity fades along the straight tail, which only says where the light went on to.
            const a0 = i < r.tailFrom ? 1 : Math.max(0, 1 - (i - r.tailFrom + 1) / (tailLen + 1));
            const a1 = i + 1 < r.tailFrom ? 1 : Math.max(0, 1 - (i + 1 - r.tailFrom + 1) / (tailLen + 1));
            p0[o] = seen[i * 3]! / u;
            p0[o + 1] = seen[i * 3 + 1]! / u;
            p0[o + 2] = seen[i * 3 + 2]! / u;
            p0[o + 3] = a0;
            p1[o] = seen[i * 3 + 3]! / u;
            p1[o + 1] = seen[i * 3 + 4]! / u;
            p1[o + 2] = seen[i * 3 + 5]! / u;
            p1[o + 3] = a1;
            tint[o] = red;
            tint[o + 1] = green;
            tint[o + 2] = blue;
            tint[o + 3] = half;
            n++;
          }
        }
      }
      if (n === 0) return;
      if (!geometry || built !== p0) {
        geometry?.dispose();
        geometry = gfx.quads({ a_p0: { data: p0, size: 4 }, a_p1: { data: p1, size: 4 }, a_tint: { data: tint, size: 4 } }, true);
        built = p0;
      } else {
        geometry.set('a_p0', p0);
        geometry.set('a_p1', p1);
        geometry.set('a_tint', tint);
      }
      uniforms.u_right[0] = view.rx;
      uniforms.u_right[1] = view.ry;
      uniforms.u_right[2] = view.rz;
      uniforms.u_up[0] = view.ux;
      uniforms.u_up[1] = view.uy;
      uniforms.u_up[2] = view.uz;
      uniforms.u_fwd[0] = view.fx;
      uniforms.u_fwd[1] = view.fy;
      uniforms.u_fwd[2] = view.fz;
      uniforms.u_tan[0] = view.tanX;
      uniforms.u_tan[1] = view.tanY;
      uniforms.u_focal = view.focal;
      uniforms.u_viewport[0] = view.width;
      uniforms.u_viewport[1] = view.height;
      gfx.state({ blend: 'premultiplied', depthTest: true, depthWrite: false });
      gfx.uniforms(program, uniforms);
      geometry.draw(program, n);
      gfx.state();
    },
    dispose(): void {
      geometry?.dispose();
      program?.dispose();
    },
  };
}
