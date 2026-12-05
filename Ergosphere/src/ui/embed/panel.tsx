// Plug-in point of the "Shape of space" panel (plan T36): the switch of the embedding diagram,
// its depth scale and a way to its note. The registry finds this file by its name and the app
// shell docks the panel it lists.
//
// The one thing to know before changing anything: the switch is not part of the scene's view
// settings (the contracts have no generic layer switch); it is the signal in
// src/render/embed/settings.ts, which the render layer reads every frame. Showing a diagram is
// not a change to the scene, so it is not part of undo.
import { type AppServices, type PanelDef } from '../../contracts/ui';
import { Button, Segmented, Toggle, useReadable } from '../kit';
import { PanelSection } from '../kit/Panel';
import { EMBED_NOTE_ID } from '../../render/embed/notes';
import { EMBED_EXAGGERATIONS, embedSettings, setEmbed } from '../../render/embed/settings';
import './embed.css';

const DEPTH_OPTIONS = EMBED_EXAGGERATIONS.map((n) => ({ value: String(n), label: n === 1 ? 'True' : `${n.toLocaleString('en-US')}x` }));

function EmbedPanel({ app }: { readonly app: AppServices }) {
  const s = useReadable(embedSettings);
  return (
    <div class="embed">
      <PanelSection>
        <Toggle
          label="Shape of space"
          hint="A funnel below each hole: the curvature of space at one instant, as a diagram."
          checked={s.on}
          onChange={(on) => setEmbed({ on })}
        />
      </PanelSection>
      <PanelSection title="Depth drawn">
        <Segmented label="Depth drawn" value={String(s.exaggeration)} options={DEPTH_OPTIONS} disabled={!s.on} onChange={(v) => setEmbed({ exaggeration: Number(v) })} />
        <p class="embed-label">Far from a hole the true dip is tiny; the deeper settings stretch it so it can be seen.</p>
      </PanelSection>
      <PanelSection>
        <p class="embed-text">
          Not what a camera sees. Each funnel is the hole's equatorial plane at one instant, bent into flat space so that
          distances along it are true. It shows the curvature of space only: the slowing of time, which steers almost every
          orbit far from a hole, is not in it.
        </p>
        <Button onClick={() => app.openNote(EMBED_NOTE_ID)}>What the diagram shows and leaves out</Button>
      </PanelSection>
    </div>
  );
}

export const panels: PanelDef[] = [
  { id: 'embed', title: 'Shape of space', order: 45, dock: 'right', icon: 'layers', component: EmbedPanel },
];
