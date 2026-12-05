// The shape of the guided tour (plan T29): a list of stops, each a caption over a state of the
// live app. Tour types were left out of the frozen contracts on purpose (T00); they live here
// because nothing outside src/tour reads them.
//
// The one thing to know before changing anything: a stop says what the app should look like,
// not what to do to it. The engine works out the difference from where the app is, so stepping
// back restores what a later stop changed, and a stop can be entered from any other.
import { type DiskSpec } from '../contracts/physics';
import { type OverlaySettings, type WaveViewSettings } from '../contracts/scene';
import { type AppServices } from '../contracts/ui';

/** Ids of the scenes the tour builds for itself (src/tour/scenes.ts). */
export type TourSceneId = 'hole';

/** Where a stop's scene comes from: a registered scenario, or one the tour builds. */
export type SceneRef = { readonly scenario: string } | { readonly tour: TourSceneId };

/** One camera move, in the target's own frame. Distance is in units of the target's mass. */
export interface CameraMove {
  /** Body id to look at; the scene's focus when absent. */
  readonly target?: string;
  /** Distance from the target, in units of the target's mass M (G = c = 1). */
  readonly distanceM: number;
  /** Where the camera stands, about the scene's +z from +x, degrees. */
  readonly azimuthDeg: number;
  /** Height above the scene's xy plane, degrees: 0 is edge-on, 90 looks down +z. */
  readonly elevationDeg: number;
  readonly fovDeg?: number;
  /** Wall seconds the move takes; reduced motion makes it a cut. */
  readonly seconds: number;
}

/** What the tour sets on the scene's main hole. Unset fields keep the scene's own value. */
export interface HoleState {
  /** Spin along the scene's +z, signed, at most SPIN_MAX. */
  readonly spin?: number;
  readonly disk?: DiskSpec | null;
}

/** What the visitor's own action is checked against, once per snapshot while the stop is shown. */
export interface TryContext {
  readonly app: AppServices;
  /** The time warp the stop set. */
  readonly warp: number;
  /** The direction the camera looked from when the stop's own move ended (unit vector, scene axes). */
  readonly back: readonly [number, number, number] | null;
}

export interface TryIt {
  /** One short sentence: what to do. */
  readonly prompt: string;
  /** What has to be true; fires once. */
  readonly done: (ctx: TryContext) => boolean;
}

export interface TourStop {
  readonly id: string;
  /** A few words. */
  readonly title: string;
  /** Two or three short sentences, at most 320 characters. */
  readonly caption: string;
  /** Notes that back every physical claim in the caption; the first is the one "Read more" opens. */
  readonly notes: readonly string[];
  /** Feature ids that must all be present (`AppServices.has`). */
  readonly needs?: readonly string[];
  /** At least one of these must be present. */
  readonly needsAny?: readonly string[];
  /**
   * The scene from here on; absent means "the scene of the stop before". 'current' leaves
   * whatever is loaded, for a closing stop that must not depend on the stops before it.
   */
  readonly scene?: SceneRef | 'current';
  /** Load the scene again on entering, even when it is already loaded (a set piece that runs once). */
  readonly fresh?: boolean;
  /** Sticky within a scene: later stops of the same scene keep what is not set again. */
  readonly hole?: HoleState;
  /** Sticky within a scene, merged over the scene's own switches. */
  readonly overlays?: Partial<OverlaySettings>;
  readonly waves?: Partial<WaveViewSettings>;
  /** Stops added to the automatic exposure; sticky within a scene, over the scene's own. */
  readonly exposureTrim?: number;
  /** Not sticky: absent means the scene's own warp, playing. */
  readonly time?: { readonly warp?: number; readonly paused?: boolean };
  /** Moves made one after another on entering. */
  readonly camera?: readonly CameraMove[];
  /** Panels to show at this stop, where the app can open panels; the tour closes those it opened when they are no longer wanted. */
  readonly panels?: readonly string[];
  /** Accessible names of a control to ring; the first one found on the page is used. */
  readonly highlight?: readonly string[];
  readonly tryIt?: TryIt;
  /**
   * Rev 3: a line under the caption that reads what the scene is doing now (src/tour/live.ts),
   * for a set piece that takes a while to happen. Asked again a few times a second.
   */
  readonly live?: (app: AppServices) => string | null;
}

/**
 * Rev 4: a side branch, offered at a stop of the main tour ("Go deeper"). It is a short tour of
 * its own, played by the same engine; at its end the card offers a related mission and the way
 * back to the main tour, at the stop the branch was entered from.
 */
export interface TourBranch {
  readonly id: string;
  /** One or two words: "Spin". */
  readonly title: string;
  /** One short sentence: what the branch shows. */
  readonly offer: string;
  /** Ids of main-tour stops it is offered at; the first one this build shows is used. */
  readonly from: readonly string[];
  /** Three to five stops. The first names its scene. */
  readonly stops: readonly TourStop[];
  /** Ids of missions (plan T30) to offer at the end, best first; the first this build has is offered. */
  readonly missions: readonly string[];
}
