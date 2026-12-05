// The "Trace a ray" tool's palette (plan T20 Rev 5): how to use it, the keyboard cursor, the
// rays traced so far with their read-outs, and the moves on them (pin, look from the side,
// remove, next sub-ring, clear, follow the camera).
//
// The one thing to know before changing anything: the palette owns no state. Every control reads
// or sets a signal of the app's one ray session (session.ts), which the canvas also feeds, so a
// click on the picture and Enter on the keyboard cursor are two ways into the same trace. The
// cursor pad is a focusable element, which the camera treats as a control (plan T11's
// `belongsToControl`), so its arrow keys move the cursor and not the view.
import { type AppServices } from '../../contracts/ui';
import { Button, Toggle, useReadable } from '../../ui/kit';
import { DIAGRAM_NOTE_ID } from '../../render/overlays/layer';
import { RAY_TOOL_NOTE, SUBRING_NOTE } from './notes';
import { circledIn, isSubring } from './readout';
import { MAX_RAYS, RAY_TOKENS, type RaySession, type TracedRay, raySessionFor } from './session';

/** Cursor steps in CSS pixels: plain arrows, with Shift, with Alt, with Alt and Shift. */
export const CURSOR_STEPS = { plain: 1, shift: 10, alt: 0.1, altShift: 0.01 } as const;

function CursorPad({ session }: { readonly session: RaySession }) {
  const cursor = useReadable(session.cursor);
  const onKey = (e: KeyboardEvent): void => {
    const step = e.altKey && e.shiftKey ? CURSOR_STEPS.altShift : e.altKey ? CURSOR_STEPS.alt : e.shiftKey ? CURSOR_STEPS.shift : CURSOR_STEPS.plain;
    let handled = true;
    if (e.key === 'ArrowLeft') session.moveCursor(-step, 0);
    else if (e.key === 'ArrowRight') session.moveCursor(step, 0);
    else if (e.key === 'ArrowUp') session.moveCursor(0, -step);
    else if (e.key === 'ArrowDown') session.moveCursor(0, step);
    else if (e.key === 'Enter' || e.key === ' ') session.traceCursor();
    else if (e.key === 'Escape' && session.cursor.peek()) session.cursor.value = null;
    else handled = false;
    if (handled) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  const text = cursor ? `Cursor at x ${cursor.x.toFixed(2)}, y ${cursor.y.toFixed(2)} pixels.` : 'Focus here to aim with the keyboard.';
  return (
    <div
      class="rx-pad"
      tabIndex={0}
      role="application"
      aria-roledescription="keyboard cursor"
      aria-label="Keyboard cursor. Arrow keys move it one pixel, with Shift ten, with Alt a tenth, with Alt and Shift a hundredth. Enter traces the ray there. Escape hides it."
      onFocus={() => { if (!session.cursor.peek()) session.moveCursor(0, 0); }}
      onKeyDown={onKey}
      onKeyUp={(e) => { if (e.key === 'Alt') e.preventDefault(); }}
      onClick={() => session.traceCursor()}
    >
      <span>{text}</span>
      <span aria-hidden="true">Arrows move · Shift ×10 · Alt ÷10 · Alt+Shift ÷100 · Enter traces</span>
    </div>
  );
}

function RayItem({ app, session, ray, current }: { readonly app: AppServices; readonly session: RaySession; readonly ray: TracedRay; readonly current: boolean }) {
  const token = RAY_TOKENS[(ray.label - 1) % RAY_TOKENS.length]!;
  return (
    <li class={current ? 'rx-ray rx-ray--current' : 'rx-ray'} style={{ '--ray-colour': `var(${token})` }} aria-label={`Ray ${ray.label}${ray.pinned ? ', pinned' : ''}${current ? ', being looked at' : ''}`}>
      <div class="rx-ray-head">
        <span class="rx-badge" aria-hidden="true">{ray.label}</span>
        <span>{ray.pinned ? `Ray ${ray.label}, pinned` : `Ray ${ray.label}`}</span>
      </div>
      <ul class="ix-lines">
        {ray.lines.map((line, i) => <li key={i}>{line}</li>)}
      </ul>
      <div class="ix-row">
        {!current && <Button variant="quiet" label={`Look at ray ${ray.label}: draw it brighter and step from it to the next sub-ring`} onClick={() => { session.current.value = ray.key; session.publish(); }}>Look at</Button>}
        <Button pressed={ray.pinned} label={ray.pinned ? `Unpin ray ${ray.label}: the next trace may replace it` : `Pin ray ${ray.label}: keep it when the next is traced`} onClick={() => session.setPinned(ray.key, !ray.pinned)}>{ray.pinned ? 'Pinned' : 'Pin'}</Button>
        <Button variant="quiet" label={`Turn the view to see ray ${ray.label}'s path from the side`} onClick={() => session.lookFromSide(ray.key)}>From the side</Button>
        <Button variant="quiet" label={`Remove ray ${ray.label}`} onClick={() => session.remove(ray.key)}>Remove</Button>
      </div>
      {current && isSubring(ray.trace) && (
        <p class="rx-teach">
          This ray went about {ray.trace.orbits.toFixed(2)} times round: it is in the photon ring's n = {ray.trace.order ?? 0} sub-ring.{' '}
          <Button variant="quiet" label="Open the note on photon sub-rings" onClick={() => app.openNote(SUBRING_NOTE)}>About sub-rings</Button>
        </p>
      )}
      {current && circledIn(ray.trace) && (
        <p class="rx-teach">
          This ray circled the hole about {ray.trace.orbits.toFixed(2)} times before falling in: just outside it, light that circles the same way escapes and makes the photon ring.{' '}
          <Button variant="quiet" label="Open the note on photon sub-rings" onClick={() => app.openNote(SUBRING_NOTE)}>About sub-rings</Button>
        </p>
      )}
    </li>
  );
}

/** The palette shown while the ray tool is in hand. */
export function RayPalette({ app }: { readonly app: AppServices }) {
  const session = raySessionFor(app);
  const rays = useReadable(session.rays);
  const current = useReadable(session.current);
  const follow = useReadable(session.follow);
  const notice = useReadable(session.notice);
  const pinned = rays.filter((r) => r.pinned).length;
  return (
    <div class="ix-palette">
      <p class="ix-hint">Click or tap a point of the picture to follow the light that arrives there back to where it came from. A drag still turns the view. Up to {MAX_RAYS} rays; pin one to keep it when you trace the next.</p>
      <CursorPad session={session} />
      <div class="ix-row">
        <Button variant="primary" disabled={current === null} label="Next sub-ring: step from the ray being looked at towards the shadow's edge until the light goes half a turn further round" onClick={() => session.nextSubring()}>Next sub-ring</Button>
        <Button disabled={rays.length === 0} label="Clear every ray" onClick={() => session.clear()}>Clear all</Button>
      </div>
      <Toggle label="Follow camera" hint="On: when the view moves, every ray is traced again from its pixel. Off: paths stay where they were traced." checked={follow} onChange={(on) => { session.follow.value = on; }} />
      {rays.length > 0 && (
        <ul class="rx-list" aria-label={`Traced rays: ${rays.length}, ${pinned} pinned`}>
          {[...rays].reverse().map((r) => <RayItem key={r.key} app={app} session={session} ray={r} current={r.key === current} />)}
        </ul>
      )}
      <p class="ix-hint">
        Paths are diagrams, drawn at their coordinate positions in straight-line perspective; the picture is the light itself.{' '}
        <Button variant="quiet" label="Why the overlays do not line up with the picture" onClick={() => app.openNote(DIAGRAM_NOTE_ID)}>Why</Button>{' '}
        <Button variant="quiet" label="Open the note on what the ray tool computes" onClick={() => app.openNote(RAY_TOOL_NOTE)}>About this tool</Button>
      </p>
      <p class="ix-status">{notice}</p>
    </div>
  );
}
