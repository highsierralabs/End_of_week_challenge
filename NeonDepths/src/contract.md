# T00 interfaces, revision 1

ES modules, named exports. model.js is definitive for types, bounds and defaults. All modules must pass checkJs (non-strict), ESLint and Node tests. No runtime dependencies.

## T01 fields

WebGL 2, highp. fields.glsl defines **vec4 field(vec3 p)** only plus uniquely named helpers. Already declared by renderer before include are uniform int uKind and uniform vec3 uParams. x is a signed distance or exterior estimator in world units, yzw are useful bounded orbit traps for lighting (describe in plan). Object roughly centred at origin and radius 1 to 1.4, all clipped to radius 2.5. World Y up. For kind 0 use Y polar axis, add twist to azimuth each iteration, default zero. For kind 1 scale input to native domain so the standard box is well framed. Kind 2 is quaternion Julia slice with first and second constant components controlled, choose remaining constants so the default and generated views are beautiful, nonempty and varied. Kind 3 scale the cube to half-side 0.84, twist by height before cuts, bevel in world units. Document any modification to classic math. Avoid NaN, infinite or undefined math. probe.js exports distance(p,kind,params) returning a JS scalar for tests. GPU picking is T02.

## T02 rendering and T03 navigation

Vectors are number arrays. Camera offset unit vector b = [sin(yaw) cos(pitch),sin(pitch),cos(yaw) cos(pitch)]. Eye = target + b * range. Right = [cos(yaw),0,-sin(yaw)], up = cross(b,right). Ray = normalize(-b*focal + right*x + up*y), where x,y are centred screen coordinates scaled by HALF the shorter dimension of the unobstructed view, y up. The app passes the interactive view element to navigation, separate from the full-window canvas. The renderer uses the view rectangle to frame the composition. render.js exports createRenderer(canvas,view) returning {draw(scene,moving), pick(scene,clientX,clientY), preview(scene), restore(), capture(scene,width,height,live), section(scene,z,width,extent)}. pick returns a world point or null using the shader, synchronously. preview returns a data URL. capture returns a PNG Blob promise. section returns an ImageData and count of field samples at or below the cut threshold. Raw client coordinates are CSS pixels.

navigation.js exports createNavigation(view, hooks). hooks.get() returns current Scene, hooks.pick(clientX,clientY) returns a world point or null, hooks.change(cam,moving) replaces current camera and draws it, hooks.interrupt() stops tour/automatic spin, hooks.notice(text) displays a transient message, hooks.history(canBack) updates the back button. API returns {zoom(factor),back(),reset(),clear(),dive(clientX,clientY),cancel(),suspend(),resume(history)}. factor >1 means closer. clear() cancels motion and clears history on a new scene. cancel() stops active motion. Double-click/double-tap to dive. Wheel and pinch should zoom toward the surface without passing through the object, and be reversible. Plain drag orbits, shift-drag or secondary drag pans. Support keyboard on focused view. Global key bindings, panel, tour, rendering loop and markup are owned by T05.

## T04 audio

score.js exports createScore() returning {setEnabled(on):Promise<void>,dispose(),setLevel(value)}. Start only from user gesture. Level normalized 0 to 1. No DOM or automatic global event side effects on import. Rejection propagated to interface on unavailable audio. Provide an offline check as appropriate. T05 owns tab visibility handling.

## T05 and T06

src/index.html contains one each of <!--CSS-->, <!--JS-->, a single main canvas and a separate interactive view. The build embeds the font as Orbitron weight 800. src/main.js owns listeners, DOM updates, scheduling, scene replacement and preview selection. Redraw at rest. T06 uses end-user controls and rendered pixels. No permanent test API required.
