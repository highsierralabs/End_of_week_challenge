// The throw tool as the registry finds it (`src/interact/*/tool.ts` exports `tools`): pick a
// kind of body, press to place it on the working plane, drag to set its velocity with a
// predicted path, release (plan T20, architecture.md section 8).
//
// The one thing to know before changing anything: this file only joins three things that live
// elsewhere: the session (the behaviour, no page), the overlay (the drawing) and the palette.
// The tool is handed pointer events by the camera's input layer through the shell's `setTool`;
// it adds no listener of its own. Creating a tool puts the overlay up and disposing it takes
// the overlay down, but the session, with what the visitor chose, outlives both.
import { type AppServices, type Tool, type ToolDef } from '../../contracts/ui';
import { bodiesOf } from '../../ui/editor/model';
import { createOverlay } from '../overlay';
import { throwOverlay } from '../overlay-model';
import { throwSessionFor } from '../session';
import { ThrowPalette } from './palette';

export const THROW_TOOL_ID = 'throw';

function create(app: AppServices): Tool {
  const session = throwSessionFor(app);
  session.active.value = true;
  // No page (a test in Node): the tool still works, it just draws nothing.
  const overlay = typeof document === 'undefined' ? null : createOverlay(() => throwOverlay(session, app, bodiesOf(app.snapshot.peek())), (now) => session.refresh(now));
  // Escape calls off the throw being aimed. A key listener on the window, not a pointer
  // listener on the canvas: the tool contract has no key hook, and the camera reads no Escape.
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && session.abort()) event.preventDefault();
  };
  if (typeof window !== 'undefined') window.addEventListener('keydown', onKey);
  return {
    pointer: (event) => session.pointer(event),
    cancel: () => session.cancel(),
    dispose(): void {
      session.cancel();
      session.active.value = false;
      if (typeof window !== 'undefined') window.removeEventListener('keydown', onKey);
      overlay?.dispose();
    },
  };
}

export const tools: ToolDef[] = [
  { id: THROW_TOOL_ID, title: 'Throw', order: 20, icon: 'throw', create, palette: ThrowPalette },
];
