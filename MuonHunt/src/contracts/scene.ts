// FROZEN contract (plan T00). Implemented by src/render (plan T04):
//   createScene(canvas: HTMLCanvasElement, options?: { quality?: 'high' | 'low' }): SceneApi
//   in src/render/scene.ts
import type { Peak, ReconResult } from './analysis';
import type { Placement } from './detector';
import type { Body, Vec3 } from './geometry';
import type { ClaimSign } from './level';
import type { SiteDef } from './site';

export type SceneEvent =
  /** a pad marker was clicked or tapped */
  | { type: 'pad'; padId: string }
  /** a detector was clicked or tapped */
  | { type: 'detector'; id: string }
  /** the claim marker was dragged */
  | { type: 'claim-move'; center: Vec3 }
  /** a falling muon reached a detector (for sound; at most about 12 a second) */
  | { type: 'muon-hit'; detectorId: string };

export interface ClaimMarker { center: Vec3; radiusM: number; sign: ClaimSign }

export interface ReconView {
  visible: boolean;
  /** show only density differences above this fraction of the strongest, 0..1 */
  threshold: number;
  /** null, or a horizontal cut height as a fraction 0..1 of the analysis box */
  slice: number | null;
}

export interface SceneStats {
  /** frames drawn since creation (for the smoke test's frame-time check) */
  frames: number;
  /** smoothed milliseconds per frame */
  frameMs: number;
}

export interface SceneApi {
  /** build the diorama for a site; `allowedPads` get markers (empty = all pads) */
  setSite(site: SiteDef, allowedPads: string[]): void;
  /** 'title' = slow orbit and heavy muon rain behind menus; 'play' = visitor's camera */
  setMode(mode: 'title' | 'play'): void;
  setDetectors(placements: Placement[], selectedId: string | null): void;
  /** an exposure is running: more muons fall and detectors flash */
  setExposing(on: boolean): void;
  /** sight lines to the peaks, for triangulation */
  setPeaks(peaks: Peak[], visible: boolean): void;
  setRecon(recon: ReconResult | null, view: ReconView): void;
  setClaim(marker: ClaimMarker | null, draggable: boolean): void;
  /** open the stone on these bodies (null hides them again); resolves when the animation ends */
  reveal(secrets: Body[] | null): Promise<void>;
  /** move the camera: angles in degrees as in SiteDef.view */
  flyTo(pose: { target: Vec3; distance: number; azimuthDeg: number; elevationDeg: number }, ms: number): Promise<void>;
  /** keep the drawn scene clear of side panels: pixels of the canvas covered on each side */
  setInsets(insets: { left: number; right: number; top: number; bottom: number }): void;
  on(handler: (event: SceneEvent) => void): () => void;
  stats(): SceneStats;
  resize(): void;
  dispose(): void;
}
