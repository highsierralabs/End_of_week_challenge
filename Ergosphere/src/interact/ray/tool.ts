// The "Trace a ray" tool as the registry finds it (`src/interact/*/tool.ts` exports `tools`):
// click, tap or aim the keyboard cursor at a point of the picture, and the light arriving there is
// followed back through the Kerr spacetime with plan T02's reference tracer; its path is drawn in
// the scene and the palette says where it came from (plan T20 Rev 5).
//
// The one thing to know before changing anything: this file only joins the session (the
// behaviour, no page), the marks over the canvas and the palette. Creating the tool shows the
// session's rays (the ray-path layer draws what the session publishes) and disposing it hides
// them; the rays themselves outlive the tool, so taking it up again brings them back.
import { type AppServices, type Tool, type ToolDef } from '../../contracts/ui';
import { createRayMarks } from './marks';
import { RayPalette } from './palette';
import { raySessionFor } from './session';

export const RAY_TOOL_ID = 'ray';

function create(app: AppServices): Tool {
  const session = raySessionFor(app);
  session.active.value = true;
  session.publish();
  // No page (a test in Node): the tool still traces, it just draws no marks.
  const marks = typeof document === 'undefined' ? null : createRayMarks(app, session);
  return {
    pointer: (event) => session.pointer(event),
    cancel: () => session.cancel(),
    dispose(): void {
      session.cancel();
      session.active.value = false;
      session.cursor.value = null;
      session.publish();
      marks?.dispose();
    },
  };
}

export const tools: ToolDef[] = [
  { id: RAY_TOOL_ID, title: 'Trace a ray', order: 30, icon: 'search', create, palette: RayPalette },
];
