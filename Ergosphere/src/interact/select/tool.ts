// The select tool as the registry finds it (`src/interact/*/tool.ts` exports `tools`): point at
// a body to light it up, press to select it, drag the selected body to move it on the working
// plane, drag the end of its velocity arrow to re-aim it (plan T20).
//
// The one thing to know before changing anything: the tool takes a pointer only when the press
// lands on a body or on the velocity handle. A press on empty space is left to the camera, so
// with this tool active a drag on the sky still turns the view, and the shell still hears taps
// there. Moving and re-aiming send the editor's own edits (select-session.ts); the keyboard's
// way to do the same is the editor panel's numeric fields.
import { type AppServices, type Tool, type ToolDef } from '../../contracts/ui';
import { bodiesOf } from '../../ui/editor/model';
import { createOverlay } from '../overlay';
import { selectOverlay } from '../overlay-model';
import { selectSessionFor } from '../select-session';

export const SELECT_TOOL_ID = 'select';

function create(app: AppServices): Tool {
  const session = selectSessionFor(app);
  const overlay = typeof document === 'undefined' ? null : createOverlay(() => selectOverlay(session, app, bodiesOf(app.snapshot.peek())), (now) => session.refresh(now));
  return {
    pointer: (event) => session.pointer(event),
    cancel: () => session.cancel(),
    dispose(): void {
      session.cancel();
      overlay?.dispose();
    },
  };
}

export const tools: ToolDef[] = [
  { id: SELECT_TOOL_ID, title: 'Select and move', order: 10, icon: 'pointer', create },
];
