// The hook every scene view uses to run a visualizer stage on its canvas: it makes the stage when
// the canvas mounts, keeps its scene and palette in step with the song, animates it only while
// the arbiter says this view may (one stage at a time, see arbiter.ts) and the canvas can be seen,
// and frees the WebGL context when the view goes away.
//
// Before changing: a stage that is not animating keeps its last picture on screen, so a change of
// scene or palette while paused draws one frame at once; otherwise the visitor would click a
// swatch and see nothing happen.

import { useEffect, useRef, useState } from 'preact/hooks';
import { type AudioHost } from '../../audio';
import { createStage, type Stage } from '../../viz';
import { type StageKind, stageArbiter } from './arbiter';

/** A stage that is alive somewhere on the page, for the dev page's checks. */
export interface LiveStage {
  readonly kind: StageKind;
  readonly running: boolean;
  readonly sceneId: string;
  readonly width: number;
  readonly height: number;
  readonly canvas: HTMLCanvasElement;
}

const live = new Set<LiveStage>();

/** Every live stage on the page: which kind, whether it animates, its size. */
export function liveStages(): { kind: StageKind; running: boolean; sceneId: string; width: number; height: number }[] {
  return [...live].map((s) => ({ kind: s.kind, running: s.running, sceneId: s.sceneId, width: s.width, height: s.height }));
}

/** Register a stage that is not run by this hook (the video recorder's). Returns the unregister. */
export function registerStage(s: LiveStage): () => void {
  live.add(s);
  return () => live.delete(s);
}

export interface UseStageResult {
  canvasRef: { current: HTMLCanvasElement | null };
  stageRef: { current: Stage | null };
  /** Whether this view's stage is the one animating. */
  active: boolean;
  /** A sentence for the visitor when the stage could not be made (no WebGL2). */
  error: string;
}

export function useStage(kind: StageKind, host: AudioHost, scene: string, palette: number): UseStageResult {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<Stage | null>(null);
  const [active, setActive] = useState(false);
  const [error, setError] = useState('');
  const initial = useRef({ scene, palette });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    let stage: Stage;
    try {
      stage = createStage(canvas, () => host.vizFrame(), {
        scene: initial.current.scene,
        palette: initial.current.palette,
        onError: (e) => console.error(`Visualizer: ${e.message}`),
      });
    } catch {
      setError('This browser cannot draw the scene: WebGL 2 is turned off or not available.');
      return undefined;
    }
    stageRef.current = stage;
    const entry: LiveStage = {
      kind,
      get running() { return stage.running; },
      get sceneId() { return stage.sceneId; },
      get width() { return stage.width; },
      get height() { return stage.height; },
      canvas,
    };
    const unregister = registerStage(entry);
    const claim = stageArbiter.claim(kind, (on) => {
      setActive(on);
      if (on) stage.start();
      else stage.stop();
    }, false);
    // Seen means: laid out (not in a hidden tab or a collapsed dock) and on screen.
    const io = typeof IntersectionObserver === 'function'
      ? new IntersectionObserver((entries) => {
        const e = entries[entries.length - 1];
        if (e) claim.setVisible(e.isIntersecting);
      })
      : null;
    if (io) io.observe(canvas);
    else claim.setVisible(true);
    stage.renderOnce();
    return () => {
      io?.disconnect();
      claim.release();
      unregister();
      stage.dispose();
      stageRef.current = null;
    };
  }, [kind, host]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    stage.setScene(scene);
    stage.setPalette(palette);
    if (!stage.running) stage.renderOnce();
  }, [scene, palette]);

  return { canvasRef, stageRef, active, error };
}
