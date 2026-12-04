// The scene view: the visualizer large, with its controls (the phone's Scene tab, or the dock
// opened up). Scene and colours are the song's (`song.viz`), changed through `store.edit`, so
// they are saved, shared and undone like any other edit. Also: play and stop, play mode, a
// picture of the scene as a PNG, and recording a video (the export dialog's video card).
//
// Before changing: by default the view brings its own play mode and export dialog; a shell that
// manages those itself passes `onPlayMode` and `onRecord`, and then the view renders neither.

import { useState } from 'preact/hooks';
import { fileNameFor, saveBlob } from '../../audio';
import { setViz } from '../../state';
import { PALETTES, SCENES } from '../../viz';
import { ExportDialog } from '../export/ExportDialog';
import { Button, Segmented, toast } from '../kit';
import { type AppLike } from './app';
import { PalettePicker } from './PalettePicker';
import { PlayMode } from './PlayMode';
import { resolveScene, wrapPalette } from './sceneMath';
import { useStage } from './useStage';
import './scene.css';

export const SCENE_IDS: readonly string[] = SCENES.map((s) => s.id);

export interface SceneViewProps {
  app: AppLike;
  /** Open play mode yourself; without it the view opens its own. */
  onPlayMode?: () => void;
  /** Open the export dialog at its video card yourself; without it the view opens its own. */
  onRecord?: () => void;
}

/** Make sure sound is on before playing: `start` must run inside the visitor's gesture. */
export function togglePlay(app: AppLike): void {
  if (app.host.state !== 'running') void app.host.start();
  app.store.togglePlay();
}

export function SceneView({ app, onPlayMode, onRecord }: SceneViewProps) {
  const { store, host } = app;
  const song = store.song.value;
  const sceneId = resolveScene(song.viz.scene, SCENE_IDS);
  const palette = wrapPalette(song.viz.palette, PALETTES.length);
  const { canvasRef, stageRef, error } = useStage('view', host, sceneId, palette);
  const playing = store.transport.value.playing;
  const [playOpen, setPlayOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const sceneLabel = SCENES.find((s) => s.id === sceneId)?.label ?? sceneId;
  const paletteLabel = PALETTES[palette]?.label ?? '';

  const picture = async (): Promise<void> => {
    const stage = stageRef.current;
    if (!stage) return;
    try {
      const blob = await stage.snapshot();
      const name = fileNameFor(song.title, 'png');
      saveBlob(blob, name);
      toast(`Saved ${name}.`, { tone: 'ok' });
    } catch {
      toast('The picture could not be taken.', { tone: 'danger' });
    }
  };

  return (
    <section class="ag-sv" aria-label="Scene">
      <div class="ag-sv__layout">
      <div class="ag-sv__stage">
        <canvas ref={canvasRef} class="ag-sv__canvas" role="img" aria-label={`The scene: ${sceneLabel}, in ${paletteLabel} colours`} />
        {error && <p class="ag-sv__error">{error}</p>}
      </div>
      <div class="ag-sv__controls">
        <div class="ag-sv__row">
          <span class="ag-sv__label" aria-hidden="true">Scene</span>
          <Segmented
            label="Scene"
            options={SCENES.map((s) => ({ value: s.id, label: s.label }))}
            value={sceneId}
            onChange={(id) => store.edit('Change scene', (s) => setViz(s, { scene: id }))}
          />
        </div>
        <div class="ag-sv__row">
          <span class="ag-sv__label" aria-hidden="true">Colours</span>
          <PalettePicker value={palette} onChange={(i) => store.edit('Change scene colours', (s) => setViz(s, { palette: i }))} />
          <span class="ag-sv__palette-name">{paletteLabel}</span>
        </div>
        <div class="ag-sv__actions">
          <Button variant={playing ? 'lit' : 'solid'} tone="accent" icon={playing ? 'stop' : 'play'} onClick={() => togglePlay(app)}>
            {playing ? 'Stop' : 'Play'}
          </Button>
          <Button icon="expand" onClick={() => (onPlayMode ? onPlayMode() : setPlayOpen(true))}>Play mode</Button>
          <Button variant="ghost" icon="download" onClick={() => void picture()}>Take a picture</Button>
          <Button variant="ghost" icon="video" onClick={() => (onRecord ? onRecord() : setExportOpen(true))}>Record video</Button>
        </div>
      </div>
      </div>
      {!onPlayMode && <PlayMode app={app} open={playOpen} onClose={() => setPlayOpen(false)} />}
      {!onRecord && <ExportDialog app={app} open={exportOpen} onClose={() => setExportOpen(false)} focus="video" />}
    </section>
  );
}
