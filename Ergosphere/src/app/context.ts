// What the shell's views are handed (plan T14): the services every panel gets, plus the few
// things only the shell itself shows and does (which panels are open, the boot line, the
// caption, the debug read-outs). Types only.
//
// The one thing to know before changing anything: panels, tools, the tour and the missions get
// `AppServices` (src/contracts/ui.ts) and nothing from this file. `ShellContext` is for
// src/ui/shell alone; a feature that finds itself wanting something from it needs a contract
// change, not an import.
import { type Signal } from '@preact/signals';
import { type AppServices, type PanelDef, type Readable, type ToolDef } from '../contracts/ui';
import { type TierPick } from '../gfx/index';
import { type CameraController } from '../camera/index';
import { type SimMode } from '../sim/core/client';
import { type ShareLink, type Store } from '../state/index';
import { type LayoutAction, type LayoutState } from '../ui/shell/layout';
import { type ShellPrefs } from './prefs';

export type BootStage = 'starting' | 'compiling' | 'loading' | 'running' | 'failed';

export interface BootState {
  readonly stage: BootStage;
  /** From 0 to 1 while it is known, else null. */
  readonly progress: number | null;
  /** What is going on, or what went wrong, in a visitor's words. */
  readonly message: string;
}

/** An error the visitor is told about and can recover from. */
export interface Fault {
  readonly text: string;
  /** True when the picture has stopped and "Try again" restarts it. */
  readonly stopped: boolean;
}

export type ShellDialog = 'settings' | 'help' | 'share' | null;

/** The debug display's lines. */
export interface HudInfo {
  readonly fps: number;
  readonly frameMs: number;
  readonly gpuMs: number | null;
  readonly tier: string;
  readonly canvas: string;
  readonly lens: string;
  readonly steps: number;
  readonly bodies: number;
  readonly sim: string;
  readonly limiter: string;
  readonly integratorSteps: number;
}

export interface ShellContext {
  /** The services handed to every panel and tool: the store, spread, with the camera and the shell's parts. */
  readonly app: AppServices;
  readonly store: Store;
  readonly camera: CameraController;
  readonly panels: readonly PanelDef[];
  readonly tools: readonly ToolDef[];
  readonly layout: Signal<LayoutState>;
  /** True below 900 CSS px of window width. */
  readonly narrow: Signal<boolean>;
  readonly prefs: Signal<ShellPrefs>;
  /** The newest caption; empty when there is none to show. */
  readonly caption: Signal<string>;
  readonly fault: Signal<Fault | null>;
  /** The quality tier in force and why. */
  readonly tier: Signal<TierPick>;
  /** True when the tier comes from the page address (`?tier=`), which the settings cannot change. */
  readonly tierForced: boolean;
  readonly gpu: { readonly renderer: string | null; readonly notes: readonly string[] };
  readonly simMode: Readable<SimMode>;
  readonly activeTool: Signal<string | null>;
  readonly dialog: Signal<ShellDialog>;
  /** The link the share dialog shows when it could not be put on the clipboard. */
  readonly shareLink: Signal<ShareLink | null>;
  /**
   * Rev 12 (release-candidate test): true when this visit opened a shared link. The visitor came to
   * see what was shared, so the first visit's hint stays away for this visit (and the catalog is
   * not opened by itself, which the boot sees to).
   */
  readonly linked: boolean;
  /** True while any diagram overlay is on (plan T16). */
  readonly diagram: Readable<boolean>;
  /** Id of the note the diagram tag opens, if the build has it. */
  readonly diagramNote: string | null;

  /** True while the scene has the probe the visitor flies, so the ship's rig can be offered (rigs.ts). */
  readonly shipAboard: Readable<boolean>;
  /** True while the gas (plan T22) holds time back; the worker's own limiter cannot know it. */
  readonly fluidPacing: Readable<boolean>;

  panel(action: LayoutAction): void;
  /** The V key: the next camera rig that can draw something now. */
  nextRig(): void;
  /** The I key: allow or forbid the camera to cross a horizon. */
  toggleInside(): void;
  setPrefs(patch: Partial<ShellPrefs>): void;
  /** Take up a pointer tool by id, or put the current one down with null. */
  setTool(id: string | null): void;
  /** Copy a link to the live scene, or show it when the clipboard refuses. */
  share(): Promise<void>;
  /** Centre the camera on the selected body. */
  focusSelection(): void;
  /** Start the picture again after it stopped on an error. */
  retry(): void;
  hud(): HudInfo;
  /** Where the label layer puts its names: the shell's root gives it once mounted. */
  setLabelHost(el: HTMLElement | null): void;
}
