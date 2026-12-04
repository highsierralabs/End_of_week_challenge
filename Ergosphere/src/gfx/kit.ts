// The state every part of the kit shares: the context, what was probed, whether the context is
// lost, and the list of resources to rebuild when it comes back. Internal: nothing outside
// src/gfx imports this file.
//
// The one thing to know before changing anything: every GL object the kit makes belongs to a
// `Resource` in `kit.resources`. `allocate` must be able to run twice on the same wrapper: the
// second time is after a restored context, when the old handles are dead and must simply be
// forgotten, not deleted.
import { type TargetCore } from '../contracts/render';
import { type KitExtensions } from './caps';
import { type RawLayout } from './pixels';
import { GfxError, type Caps, type TargetFormat } from './types';

export interface Resource {
  /** Create the GL objects from what the wrapper remembers. Called at creation and after each restore. */
  allocate(): void;
  /** Delete the GL objects. */
  release(): void;
}

export interface Kit {
  readonly gl: WebGL2RenderingContext;
  caps: Caps;
  ext: KitExtensions;
  lost: boolean;
  readonly resources: Set<Resource>;
  /** The target `bind` last bound, null for the canvas: helpers that must bind another framebuffer put this one back. */
  bound: TargetCore | null;
  /** Size of the bound target, for tiled draws and readback. */
  viewWidth: number;
  viewHeight: number;
  /** How each format is read back on this context, found on first use (readback.ts). */
  readonly readLayouts: Map<TargetFormat, RawLayout>;
}

/** Register a resource and build it now, unless the context is lost: then the restore builds it. */
export function track(kit: Kit, resource: Resource): void {
  kit.resources.add(resource);
  if (!kit.lost) resource.allocate();
}

export function untrack(kit: Kit, resource: Resource): void {
  kit.resources.delete(resource);
  resource.release();
}

/** A creation call returns null only on a lost context or with no memory left: both end the operation. */
export function must<T>(value: T | null, what: string): T {
  if (value === null) throw new GfxError(`Could not create ${what}: the WebGL context is lost or out of memory.`);
  return value;
}

/**
 * Make the last texture unit active, for the kit's own uploads and allocations. Units from 0 up
 * belong to samplers (`uniforms()` binds there), so work done here never unbinds a texture a
 * pass is about to read.
 */
export function useScratchUnit(kit: Kit): void {
  kit.gl.activeTexture(kit.gl.TEXTURE0 + Math.max(0, kit.caps.maxTextureUnits - 1));
}

/** Put back the framebuffer that `bind` last bound. */
export function rebind(kit: Kit): void {
  kit.gl.bindFramebuffer(kit.gl.FRAMEBUFFER, kit.bound ? kit.bound.framebuffer : null);
}
