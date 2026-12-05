// The lens pass's debug setting (plan T04): which diagnostic picture, if any, the shader draws
// in place of the image. The dev page and the smoke test set it; the app leaves it off.
//
// The one thing to know before changing anything: this is module state shared by every lens
// layer on the page, on purpose. A debug view is a tool for whoever is looking at the page, not
// a property of a scene, so it is not in `ViewSettings` and is never saved or shared.
import { LENS_DEBUG_VIEWS, type LensDebugView } from './constants';

let current: LensDebugView = 'off';

/** The debug picture in force. */
export function lensDebugView(): LensDebugView {
  return current;
}

/**
 * Choose the debug picture: 'steps' (how many steps each ray took, as a heat map), 'redshift'
 * (the shift factor of what each pixel shows), 'distance' (the first-hit distance), 'branch'
 * (which path each pixel took: closed form, marched to the sky, lost, disk, sphere, out of
 * steps), 'nan' (red where a number went wrong), 'direction' (the sky direction and outcome as
 * raw numbers, for reading back from a float target), 'grid' (a lattice in place of the stars),
 * or 'off'. An unknown name turns it off.
 */
export function setLensDebugView(view: LensDebugView): void {
  current = LENS_DEBUG_VIEWS.includes(view) ? view : 'off';
}

/** The number the shader's `u_debugView` takes for a view. */
export function lensDebugIndex(view: LensDebugView = current): number {
  return Math.max(0, LENS_DEBUG_VIEWS.indexOf(view));
}
