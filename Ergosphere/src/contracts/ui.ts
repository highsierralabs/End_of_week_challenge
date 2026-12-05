// What a panel, a tool, the tour and the missions are handed: the app's services
// (architecture.md section 8). FROZEN: a change here is a contract change request recorded in
// plans/T00-foundation.md.
//
// The one thing to know before changing anything: this file may not import Preact (contracts
// are a pure layer), so a component is typed as a plain function and a signal as `Readable`.
// A Preact function component and a `@preact/signals` signal both satisfy these types as they
// are. Views read live values from `snapshot`, never keep their own copy of a body, and change
// the world only through `edit` (undoable) or `send`.
import { type CameraApi } from './camera';
import { type GwHistory } from './gw';
import { type GwObserver, type Scene, type ViewSettings } from './scene';
import { type EditCommand, type Limiter, type SimCommand, type SimEvent, type SimSnapshot } from './sim';
import { type Dimension } from './units';

/** A value that changes over time. `@preact/signals` signals have exactly this shape. */
export interface Readable<T> {
  readonly value: T;
  peek(): T;
  subscribe(fn: (value: T) => void): () => void;
}

/** Per dimension: a unit id from `UNITS`, 'auto', or for lengths 'rg' (gravitational radii of `rgHole`). */
export interface UnitPrefs {
  readonly length: string;
  readonly time: string;
  readonly mass: string;
  readonly speed: string;
  /** Body id of the hole that 'rg' refers to; null means the heaviest hole. */
  readonly rgHole: string | null;
}

export interface TimeState {
  readonly paused: boolean;
  /** Simulation seconds per wall second asked for. */
  readonly warp: number;
  /** What the last frame reached, and what held it back. */
  readonly achieved: number;
  readonly limiter: Limiter;
}

/** A change to the view settings, one level deep: overlay and wave switches merge, they do not replace. */
export type ViewPatch = Partial<Omit<ViewSettings, 'overlays' | 'waves'>> & {
  readonly overlays?: Partial<ViewSettings['overlays']>;
  readonly waves?: Partial<ViewSettings['waves']>;
};

/** The part of the services the store provides by itself (T13). */
export interface StoreServices {
  readonly snapshot: Readable<SimSnapshot | null>;
  readonly selection: Readable<string | null>;
  readonly view: Readable<ViewSettings>;
  readonly observer: Readable<GwObserver>;
  readonly units: Readable<UnitPrefs>;
  readonly time: Readable<TimeState>;
  /** The wave history, null until a system provides one. */
  readonly gw: Readable<GwHistory | null>;

  select(id: string | null): void;
  setView(patch: ViewPatch): void;
  setObserver(patch: Partial<GwObserver>): void;
  setUnits(patch: Partial<UnitPrefs>): void;
  setPaused(paused: boolean): void;
  setWarp(warp: number): void;
  stepOnce(): void;

  /** A sim-unit value as text in the visitor's unit for that dimension, with the unit's label. */
  format(value: number, dimension: Dimension, digits?: number): string;

  /** Change the scene as one undoable step. A drag passes the same `label` repeatedly and is coalesced. */
  edit(label: string, command: EditCommand): void;
  undo(): void;
  redo(): void;
  /** Anything that is not a scene edit (thrust, options, reports). */
  send(command: SimCommand): void;
  /** Hear events as snapshots arrive. Returns the function that stops listening. */
  onEvent(fn: (event: SimEvent) => void): () => void;

  /** Load a registered scenario by id, or any scene, clearing undo. */
  openScenario(id: string): void;
  loadScene(scene: Scene): void;
  /** The live world as a scene, now. */
  exportScene(): Promise<Scene>;
  /** Back to the scene last loaded. */
  reset(): void;
}

/** Everything a panel or tool is handed. The app shell (T14) adds its parts to the store's. */
export interface AppServices extends StoreServices {
  readonly camera: CameraApi;
  /** Open the notes panel at this note. */
  openNote(id: string): void;
  /** Show a short line of text to the visitor (and to screen readers): events, sound captions. */
  caption(text: string): void;
  /** Ids of the worker systems and panels present, so content can hide what is not built yet. */
  has(featureId: string): boolean;
  /** Show or hide a panel by its id (CCR-8, from T29, 2026-12-04). Optional: content checks for it. */
  openPanel?(id: string): void;
  closePanel?(id: string): void;
}

export type Dock = 'left' | 'right' | 'bottom' | 'modal';

export interface PanelDef {
  readonly id: string;
  readonly title: string;
  readonly order: number;
  readonly dock: Dock;
  /** Name of an icon in the kit's set. */
  readonly icon?: string;
  /** A Preact function component. */
  component(props: { readonly app: AppServices }): unknown;
}

/** A pointer event on the canvas, as a tool sees it. Coordinates in CSS pixels from the canvas corner. */
export interface ToolPointer {
  readonly type: 'down' | 'move' | 'up' | 'cancel';
  readonly x: number;
  readonly y: number;
  readonly pointerId: number;
  readonly pointerType: 'mouse' | 'touch' | 'pen';
  readonly buttons: number;
  readonly shift: boolean;
  readonly alt: boolean;
  readonly ctrl: boolean;
}

export interface Tool {
  /** Return true to take the event; the camera then ignores this pointer until it is released. */
  pointer(event: ToolPointer): boolean;
  /** Abandon any gesture in progress, leaving no trace. */
  cancel(): void;
  dispose(): void;
}

export interface ToolDef {
  readonly id: string;
  readonly title: string;
  readonly order: number;
  readonly icon?: string;
  create(app: AppServices): Tool;
  /** Optional Preact component shown while the tool is active (a palette of what to throw). */
  palette?(props: { readonly app: AppServices }): unknown;
}
