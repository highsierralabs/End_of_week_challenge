// The deposit of the fluid into the lens pass's gas volume (plan T23 Rev 6, with T04 Rev 7;
// backlog B2): each frame, before the lens pass marches, every particle whose light belongs to
// the volume (volume.ts `gasVolumeWeight`) is spread by its kernel over the cells of an atlas of
// slices, which the march then reads along its bent rays.
//
// The one thing to know before changing anything: this runs inside the lens stage, called by the
// lens layer through T04's `LensGasSource`, so it may bind and draw into its own target but must
// leave the blend state off when it returns (the lens layer binds its own target again). Nothing
// is read back. The atlas is two RGBA16F attachments with linear filtering; sums of many small
// contributions are added by blending, so the emission is kept in the gas layer's accumulated
// units (times the frame's accumulation scale, Rev 9), the range its own half-float target holds.
import { type FluidTextures } from '../../contracts/sph';
import { type Geometry, type Gfx, type Target } from '../../gfx/index';
import { lensGasTiles, type LensGasFrame, type LensGasVolume } from '../lens/volume';
import { GAS_DEPOSIT_FRAG, GAS_DEPOSIT_VERT } from './gas.glsl';
import { type GasUniforms } from './pack';
import { KELVIN_PER_C2 } from './physics';
import { GAS_VOLUME_SLICES, packGasVolume, type GasVolumeState } from './volume';

export interface GasDeposit {
  /** Fill the volume from this frame's particles; null when it cannot be (no unit, a failed program). */
  deposit(frame: LensGasFrame, fluid: FluidTextures, uniforms: GasUniforms, state: GasVolumeState, accumScale: number): LensGasVolume | null;
  dispose(): void;
}

export function createGasDeposit(gfx: Gfx, maxParticles: number): GasDeposit {
  const program = gfx.program(GAS_DEPOSIT_VERT, GAS_DEPOSIT_FRAG, { name: 'gas.deposit' });
  const instances = maxParticles * GAS_VOLUME_SLICES;
  // The shader uses gl_InstanceID alone; the attribute only tells the kit how many instances there are.
  const index = new Float32Array(instances);
  const quads: Geometry = gfx.quads({ a_index: { data: index, size: 1 } });
  let atlas: Target | null = null;
  const volumeCell = new Float32Array(4);
  const volume = new Float32Array(4);
  const atlasSize = new Float32Array(2);

  return {
    deposit(frame, fluid, uniforms, state, accumScale) {
      state.on = false;
      if (program.status === 'failed' || program.status === 'disposed') return null;
      const tiles = lensGasTiles(frame.grid.cells);
      if (!packGasVolume(frame, fluid, tiles, state, accumScale)) return null;
      const side = tiles * frame.grid.cells;
      if (!atlas || atlas.width !== side) {
        atlas?.dispose();
        atlas = gfx.target({ width: side, height: side, format: ['rgba16f', 'rgba16f'], filter: 'linear' });
      }
      volume[0] = state.centre[0]!;
      volume[1] = state.centre[1]!;
      volume[2] = state.centre[2]!;
      volume[3] = state.halfSize;
      volumeCell[0] = state.cell;
      volumeCell[1] = 1;
      volumeCell[2] = state.cells;
      volumeCell[3] = state.tiles;
      atlasSize[0] = atlas.width;
      atlasSize[1] = atlas.height;
      gfx.bind(atlas);
      gfx.clear(0, 0, 0, 0);
      gfx.state({ blend: 'add' });
      gfx.uniforms(program, {
        u_pos: fluid.position,
        u_vel: fluid.velocity,
        u_state: fluid.state,
        u_texWidth: fluid.width,
        u_poolRef: uniforms.u_poolRef,
        u_poolShift: uniforms.u_poolShift,
        u_law: uniforms.u_law,
        u_kelvinPerC2: KELVIN_PER_C2,
        u_trueColour: uniforms.u_trueColour,
        u_volume: volume,
        u_volumeCell: volumeCell,
        u_volumeRot: state.rot,
        u_atlasSize: atlasSize,
        u_depositScale: state.depositScale,
      });
      quads.draw(program, Math.min(fluid.count, maxParticles) * GAS_VOLUME_SLICES);
      gfx.state();
      state.on = true;
      return { emission: atlas.textures[0]!, colour: atlas.textures[1]!, tiles, width: atlas.width, height: atlas.height };
    },
    dispose() {
      quads.dispose();
      atlas?.dispose();
      program.dispose();
    },
  };
}
