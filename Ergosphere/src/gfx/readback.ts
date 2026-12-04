// Reading pixels back without stalling: the read goes into a pixel-pack buffer on the GPU, a
// fence marks the point where it is done, and the bytes are copied out a few milliseconds later
// when the fence has been passed.
//
// The one thing to know before changing anything: a plain `readPixels` into an array makes the
// browser wait for the GPU to finish everything queued, which can be a whole frame or more. The
// only blocking call here is `getBufferSubData`, made after the fence says the data is ready.
// And the read must ask for the framebuffer's own format (see pixels.ts): a read that needs a
// conversion stalls on ANGLE's Vulkan back end even with a pixel-pack buffer.
import { FORMATS } from './formats';
import { rebind, type Kit } from './kit';
import { rawChannels, unpackPixels, type RawLayout } from './pixels';
import { GfxError, type Rect, type Target, type TargetFormat } from './types';

/** How long a readback may take before it is given up. A lost context never signals its fence. */
const TIMEOUT_MS = 10_000;

const HALF_FLOAT = 0x140b;

/**
 * How to read one format: its own layout when the GPU says that is what it reads natively, else
 * the layout every GPU must accept (RGBA with floats or bytes). The framebuffer to ask about
 * must be bound for reading. Asked once per format per context.
 */
function layoutFor(kit: Kit, format: TargetFormat): RawLayout {
  const known = kit.readLayouts.get(format);
  if (known) return known;
  const gl = kit.gl;
  const info = FORMATS[format];
  let layout: RawLayout = info.float ? 'rgba-float' : 'rgba-byte';
  if (format !== 'rgba32f' && format !== 'rgba8') {
    const nativeFormat: unknown = gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_FORMAT);
    const nativeType: unknown = gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_TYPE);
    if (format === 'rgba16f' && nativeFormat === gl.RGBA && nativeType === HALF_FLOAT) layout = 'rgba-half';
    else if (format === 'r32f' && nativeFormat === gl.RED && nativeType === gl.FLOAT) layout = 'red-float';
    else if (format === 'r16f' && nativeFormat === gl.RED && nativeType === HALF_FLOAT) layout = 'red-half';
    else if (format === 'r8' && nativeFormat === gl.RED && nativeType === gl.UNSIGNED_BYTE) layout = 'red-byte';
  }
  kit.readLayouts.set(format, layout);
  return layout;
}

export function readPixelsAsync(kit: Kit, target: Target | null, rect?: Rect, attachment = 0): Promise<Float32Array | Uint8Array> {
  const gl = kit.gl;
  if (kit.lost || gl.isContextLost()) return Promise.reject(new GfxError('The WebGL context is lost: nothing can be read back.'));
  const fullWidth = target ? target.width : gl.drawingBufferWidth;
  const fullHeight = target ? target.height : gl.drawingBufferHeight;
  const r = rect ?? { x: 0, y: 0, width: fullWidth, height: fullHeight };
  if (r.x < 0 || r.y < 0 || r.width < 1 || r.height < 1 || r.x + r.width > fullWidth || r.y + r.height > fullHeight) {
    return Promise.reject(new GfxError(`The rectangle ${r.x},${r.y} ${r.width}x${r.height} is not inside the ${fullWidth}x${fullHeight} target.`));
  }
  const format = target ? target.formats[attachment] : 'rgba8';
  if (format === undefined) return Promise.reject(new GfxError(`The target has no attachment ${attachment}.`));
  if (!target && attachment !== 0) return Promise.reject(new GfxError('The canvas has one colour buffer.'));

  const buffer = gl.createBuffer();
  if (!buffer) return Promise.reject(new GfxError('Could not create a readback buffer.'));

  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, target ? target.framebuffer : null);
  gl.readBuffer(target ? gl.COLOR_ATTACHMENT0 + attachment : gl.BACK);
  const layout = target ? layoutFor(kit, format) : 'rgba-byte';
  const texels = r.width * r.height;
  const count = texels * rawChannels(layout);
  const half = layout === 'rgba-half' || layout === 'red-half';
  const float = FORMATS[format].float;
  const raw = half ? new Uint16Array(count) : float ? new Float32Array(count) : new Uint8Array(count);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
  gl.bufferData(gl.PIXEL_PACK_BUFFER, raw.byteLength, gl.STREAM_READ);
  gl.readPixels(r.x, r.y, r.width, r.height, rawChannels(layout) === 1 ? gl.RED : gl.RGBA, half ? HALF_FLOAT : float ? gl.FLOAT : gl.UNSIGNED_BYTE, 0);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  if (target) gl.readBuffer(gl.COLOR_ATTACHMENT0);
  rebind(kit);
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  if (!sync) {
    gl.deleteBuffer(buffer);
    return Promise.reject(new GfxError('Could not create a fence for the readback.'));
  }

  return new Promise((resolve, reject) => {
    const started = Date.now();
    const fail = (message: string): void => {
      gl.deleteSync(sync);
      gl.deleteBuffer(buffer);
      reject(new GfxError(message));
    };
    const poll = (): void => {
      if (kit.lost || gl.isContextLost()) return fail('The WebGL context was lost during a readback.');
      const status = gl.clientWaitSync(sync, 0, 0);
      if (status === gl.WAIT_FAILED) return fail('The readback fence failed.');
      if (status === gl.TIMEOUT_EXPIRED) {
        if (Date.now() - started > TIMEOUT_MS) return fail('A readback did not finish in ten seconds.');
        setTimeout(poll, 2);
        return;
      }
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, raw);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.deleteSync(sync);
      gl.deleteBuffer(buffer);
      // The raw data already has the final shape when the layout is the general one.
      if (layout === 'rgba-float' || layout === 'rgba-byte') return resolve(raw as Float32Array | Uint8Array);
      const out = float ? new Float32Array(texels * 4) : new Uint8Array(texels * 4);
      unpackPixels(layout, raw, out);
      resolve(out);
    };
    // The fence can never be passed in the task that made it: the first look is one task later.
    setTimeout(poll, 0);
  });
}
