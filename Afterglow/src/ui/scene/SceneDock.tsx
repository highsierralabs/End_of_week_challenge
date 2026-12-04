// The scene dock: the visualizer small, in a corner of the studio. A tap on the picture (or its
// button) opens the scene view; another button opens play mode. While a larger scene is showing
// (the scene view, play mode or a recording) the dock holds its last frame and says why.
//
// Before changing: the dock is self-sufficient by default (it opens its own scene view in a
// dialog, its own play mode and its own export dialog), so the shell can drop it anywhere. A shell
// that manages those views itself passes `onOpen` and `onPlayMode` instead.

import { useState } from 'preact/hooks';
import { PALETTES, SCENES } from '../../viz';
import { ExportDialog } from '../export/ExportDialog';
import { Dialog, IconButton } from '../kit';
import { type AppLike } from './app';
import { stageArbiter } from './arbiter';
import { PlayMode } from './PlayMode';
import { SCENE_IDS, SceneView, togglePlay } from './SceneView';
import { resolveScene, wrapPalette } from './sceneMath';
import { useStage } from './useStage';
import './scene.css';

export interface SceneDockProps {
  app: AppLike;
  /** Open the scene view yourself (the phone's Scene tab, say); without it the dock opens one in a dialog. */
  onOpen?: () => void;
  /** Open play mode yourself; without it the dock opens its own. */
  onPlayMode?: () => void;
}

export function SceneDock({ app, onOpen, onPlayMode }: SceneDockProps) {
  const { store, host } = app;
  const song = store.song.value;
  const sceneId = resolveScene(song.viz.scene, SCENE_IDS);
  const palette = wrapPalette(song.viz.palette, PALETTES.length);
  const { canvasRef, active, error } = useStage('dock', host, sceneId, palette);
  const [viewOpen, setViewOpen] = useState(false);
  const [playOpen, setPlayOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const sceneLabel = SCENES.find((s) => s.id === sceneId)?.label ?? sceneId;
  const playing = store.transport.value.playing;
  // Paused because a larger stage has the animation (not because the dock is off screen).
  const covered = !active && !error && stageArbiter.list().some((c) => c.active && c.kind !== 'dock');

  const open = (): void => (onOpen ? onOpen() : setViewOpen(true));
  const play = (): void => (onPlayMode ? onPlayMode() : setPlayOpen(true));

  return (
    <figure class={`ag-dock${covered ? ' ag-dock--covered' : ''}`} aria-label="Scene">
      <canvas ref={canvasRef} class="ag-dock__canvas" role="img" aria-label={`The scene: ${sceneLabel}`} onClick={open} />
      {error && <p class="ag-dock__error">{error}</p>}
      {covered && <p class="ag-dock__note" aria-hidden="true">Showing larger</p>}
      <figcaption class="ag-dock__bar">
        <span class="ag-dock__label">{sceneLabel}</span>
        <span class="ag-dock__buttons">
          <IconButton icon={playing ? 'stop' : 'play'} label={playing ? 'Stop' : 'Play'} variant="ghost" size="sm" onClick={() => togglePlay(app)} />
          <IconButton icon="sliders" label="Open the scene view" variant="ghost" size="sm" onClick={open} />
          <IconButton icon="expand" label="Play mode" variant="ghost" size="sm" onClick={play} />
        </span>
      </figcaption>
      {!onOpen && (
        <Dialog open={viewOpen} onClose={() => setViewOpen(false)} title="Scene" size="lg" closeLabel="Close the scene view">
          {viewOpen && (
            <SceneView
              app={app}
              onPlayMode={() => {
                setViewOpen(false);
                setPlayOpen(true);
              }}
              onRecord={() => {
                setViewOpen(false);
                setExportOpen(true);
              }}
            />
          )}
        </Dialog>
      )}
      {!onPlayMode && <PlayMode app={app} open={playOpen} onClose={() => setPlayOpen(false)} />}
      {!onOpen && <ExportDialog app={app} open={exportOpen} onClose={() => setExportOpen(false)} focus="video" />}
    </figure>
  );
}
