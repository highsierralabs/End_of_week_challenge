// Stand-ins for the views other builders are writing (T15 clip editor, T16 panels, T17 scene,
// play mode and export), so the shell runs and reads as finished before they land. Each is a
// panel labelled plainly with what will be there and what it would show now.
//
// Before changing it: these are replaced one by one in wiring.ts, never edited into the real
// views. They read the store like the real views will, so a slot shows the current selection.

import { findSection, findTrack } from '../state';
import { Button, Dialog, Icon, type IconName, Panel, roleStyle } from '../ui/kit';
import { KIND_LABELS } from '../ui/song/grid';
import { type OverlayViewProps, type ViewProps, type Views } from './views';
import './placeholders.css';

interface StandInProps {
  title: string;
  icon: IconName;
  line: string;
  detail?: string;
  role?: Parameters<typeof roleStyle>[0];
  compact?: boolean;
}

function StandIn({ title, icon, line, detail, role, compact }: StandInProps) {
  const body = (
    <div class="ph-body">
      <span class="ph-mark" aria-hidden="true">
        <Icon name={icon} size={compact ? 20 : 28} />
      </span>
      <p class="ph-line">
        {compact && <span class="ph-name">{title}. </span>}
        {line}
      </p>
      {detail && <p class="ph-detail ag-num">{detail}</p>}
    </div>
  );
  // Compact stand-ins sit in a slot the shell already labels (a drawer tab, the dock bar), so
  // they draw no title row of their own; the name leads their line instead.
  return (
    <div class={`ph${compact ? ' ph--compact' : ''}`} style={role ? roleStyle(role) : undefined} data-placeholder={title}>
      {compact ? (
        <div class="ph-bare" role="region" aria-label={title}>
          {body}
        </div>
      ) : (
        <Panel title={title} tone={role} class="ph-panel">
          {body}
        </Panel>
      )}
    </div>
  );
}

function selected(app: ViewProps['app']) {
  const song = app.store.song.value;
  const sel = app.store.selection.value;
  const track = findTrack(song, sel.trackId);
  const section = findSection(song, sel.sectionId);
  const clip = track?.clips.find((c) => c.id === sel.clipId);
  return { song, track, section, clip };
}

export function ClipEditorPlaceholder({ app }: ViewProps) {
  const { track, section, clip } = selected(app);
  return (
    <StandIn
      title="Notes"
      icon={track?.kind === 'drums' ? 'grid' : 'piano'}
      role={track?.role}
      line="The selected clip opens here: a step grid for drums, a piano roll for everything else."
      detail={track && section ? `${track.name} in ${section.name}: ${clip ? `${clip.name}, ${clip.bars} ${clip.bars === 1 ? 'bar' : 'bars'}, ${clip.notes.length} notes` : 'silent'}` : undefined}
    />
  );
}

export function InstrumentPanelPlaceholder({ app }: ViewProps) {
  const { track } = selected(app);
  return (
    <StandIn
      compact
      title="Sound"
      icon="sliders"
      role={track?.role}
      line="The selected track's instrument: its sounds and its knobs."
      detail={track ? `${track.name}: ${KIND_LABELS[track.kind]}${track.preset ? `, ${track.preset}` : ''}` : undefined}
    />
  );
}

export function MixerPanelPlaceholder({ app }: ViewProps) {
  const n = app.store.song.value.tracks.length;
  return <StandIn compact title="Mixer" icon="mixer" line="Level, pan, mute, solo and effect sends for every track." detail={`${n} ${n === 1 ? 'track' : 'tracks'}`} />;
}

export function FxPanelPlaceholder(_: ViewProps) {
  return <StandIn compact title="Effects" icon="wave" line="Chorus, tape delay and reverb, and the master chain that glues the mix." />;
}

export function SceneDockPlaceholder(_: ViewProps) {
  return <StandIn compact title="Scene" icon="sparkle" line="A picture that moves with the music." />;
}

export function SceneViewPlaceholder(_: ViewProps) {
  return <StandIn title="Scene" icon="sparkle" line="A picture that moves with the music, full width." />;
}

export function ExportDialogPlaceholder({ open, onClose }: OverlayViewProps) {
  return (
    <Dialog open={open} onClose={onClose} title="Export and share" size="sm" actions={<Button onClick={onClose}>Close</Button>}>
      <p>Take the song away as a WAV file, a link anyone can open, or a video of the scene.</p>
    </Dialog>
  );
}

export function PlayModePlaceholder({ open, onClose }: OverlayViewProps) {
  return (
    <Dialog open={open} onClose={onClose} title="Play mode" size="sm" actions={<Button onClick={onClose}>Close</Button>}>
      <p>The scene full screen with the song's title, while the song plays.</p>
    </Dialog>
  );
}

export const PLACEHOLDERS: Views = {
  ClipEditor: ClipEditorPlaceholder,
  InstrumentPanel: InstrumentPanelPlaceholder,
  MixerPanel: MixerPanelPlaceholder,
  FxPanel: FxPanelPlaceholder,
  SceneDock: SceneDockPlaceholder,
  SceneView: SceneViewPlaceholder,
  ExportDialog: ExportDialogPlaceholder,
  PlayMode: PlayModePlaceholder,
};
