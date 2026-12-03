/** Scene names, motion and audio contracts for the illustrated field walk.
 * landscape.js exports paintLandscape(ctx, width, height, view). ctx is already
 * scaled to logical CSS pixels. view = {scene, time, tide, reducedMotion}.
 * scene is one of SCENES. The caller may request a fresh still at any size.
 *
 * rubbing.js exports mountRubbing(canvas, stop, {onProgress, onComplete}).
 * Returns {finish(), destroy()}. onProgress receives a fraction. finish()
 * makes the whole mark legible and fires onComplete once, as do enough strokes.
 * It also exports paintImpression(ctx, width, height, stop), a complete
 * standalone ink impression for the fieldbook. The drawing fills its rectangle.
 *
 * audio.js exports createScore() returning {enable(), disable(), setScene(view),
 * cue(name), destroy()}. enable() is called from a gesture and resolves to true
 * if sound is running. view = {phase, stop, route}; stop and route may be null.
 * Cue names: page, wax, impression, fork, home. No audio before enable.
 */
export const STOPS = Object.freeze(['quay', 'orchard', 'slipway', 'school']);
export const ROUTES = Object.freeze(['orchard', 'slipway']);
export const SCENES = Object.freeze(['cover', ...STOPS, 'return-orchard', 'return-slipway']);
export const PHASES = Object.freeze(['cover', 'arrival', 'rubbing', 'found', 'fork', 'shore', 'ending']);
