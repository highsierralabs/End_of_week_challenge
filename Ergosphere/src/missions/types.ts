// The shapes of a mission (plan T30): what a mission is, what its goals are made of, and what
// one frame of the simulation looks like to a goal. Mission and tour contracts were left out of
// src/contracts on purpose (T00), so they live here, owned by this plan.
//
// The one thing to know before changing anything: a goal is judged only from what the worker
// sends (snapshots and their events), never from the scene the mission built. A mission whose
// success could be read off its own set-up would be a mission the visitor could pass by typing
// the answer into the editor; reading the simulation's own output keeps every result earned.
import { type Scene } from '../contracts/scene';
import { type SimCommand, type SimEvent, type SimSnapshot } from '../contracts/sim';
import { type Dimension } from '../contracts/units';

/** A sim-unit value as text in the visitor's units (`AppServices.format`). */
export type Format = (value: number, dimension: Dimension, digits?: number) => string;

/** What a goal sees each time the worker answers. */
export interface Frame {
  readonly snapshot: SimSnapshot;
  /** The events of that snapshot (the same list as `snapshot.events`). */
  readonly events: readonly SimEvent[];
  readonly format: Format;
}

/** Where a goal stands after a frame. */
export interface GoalStatus {
  /** 0 to 1, for the progress bar. Never decreases unless the goal says so in `detail`. */
  readonly progress: number;
  readonly met: boolean;
  /** Set once the goal can no longer be met in this attempt: why, in a sentence. */
  readonly failed: string | null;
  /** The numbers behind the bar, in the visitor's words ("Closest approach about 6.8 M"). */
  readonly detail: string | null;
}

/** One attempt's tracker of one goal. It may keep state between frames; it never changes the world. */
export interface GoalTracker {
  update(frame: Frame): GoalStatus;
}

export interface GoalDef {
  readonly id: string;
  /** The goal as the visitor reads it in the brief: short, in the imperative. */
  readonly text: string;
  create(): GoalTracker;
}

/** A value the visitor sets before a launch: a number from a slider or one of a few choices. */
export type LeverValue = number | string;
export type Levers = Readonly<Record<string, LeverValue>>;

export interface SliderLever {
  readonly kind: 'slider';
  readonly id: string;
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly scale: 'linear' | 'log';
  /** Significant figures a drag lands on. */
  readonly digits: number;
  readonly initial: number;
  /** The value as the visitor reads it. */
  text(value: number, format: Format): string;
}

export interface ChoiceLever {
  readonly kind: 'choice';
  readonly id: string;
  readonly label: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
  readonly initial: string;
}

export type Lever = SliderLever | ChoiceLever;

/** In-play controls a mission allows besides its own levers. Scene edits by hand are never allowed. */
export const ALLOWED_TOOLS = ['ship'] as const;
export type AllowedTool = (typeof ALLOWED_TOOLS)[number];

/** One command of a recorded solution, sent the first time `when` is true. */
export interface SolutionStep {
  /** What the step does, for the test's output. */
  readonly what: string;
  when(frame: Frame): boolean;
  command(frame: Frame): SimCommand;
}

/** A way to win, replayed by the tests on the headless core: lever settings and the commands of the play. */
export interface Solution {
  readonly levers: Levers;
  /** A fresh set of steps for one replay: a step may remember what it saw before. */
  steps(): readonly SolutionStep[];
  /** Simulation time to give up at, in sim times from the start. */
  readonly within: number;
  /** Simulation time between two looks, sim times: about what the app's frames give at the mission's warp. */
  readonly look: number;
}

/**
 * A number an attempt is scored by (Rev 4, the daily challenge): read from the frames like a
 * goal, larger is better. The attempt's score is the tracker's last number when it is won.
 */
export interface ScoreTracker {
  update(frame: Frame): number | null;
}

export interface ScoreDef {
  /** What the number is, for the result card: "Accuracy", "Kick". */
  readonly label: string;
  /** The number as the visitor reads it: "87 of 100", "2,940 km/s". */
  text(score: number): string;
  create(): ScoreTracker;
}

export const MISSION_GROUPS = ['orbits', 'planets', 'ship', 'disruption', 'merger'] as const;
export type MissionGroup = (typeof MISSION_GROUPS)[number];

export interface MissionDef {
  readonly id: string;
  readonly title: string;
  readonly group: MissionGroup;
  readonly order: number;
  /** Feature ids (`AppServices.has`) it needs; the list hides it until all are present. */
  readonly needs: readonly string[];
  /** A paragraph: the situation and what to do, as it reads with the levers at their starting values. */
  readonly brief: string;
  /**
   * QA rev 2 (2026-12-05): the brief for the levers as the visitor has set them, for a brief that
   * quotes what the set-up does ("as set, it rings at about 0.2 Hz"). Without it, `brief` is shown
   * whatever the levers say. With the starting levers it must give `brief` word for word.
   */
  briefFor?(levers: Levers, format: Format): string;
  readonly levers: readonly Lever[];
  /** The starting scene for these lever values. Pure: the same values give the same scene. */
  build(levers: Levers): Scene;
  /** Simulation seconds per wall second to start at, for these lever values (a heavier hole is slower). */
  warp(levers: Levers): number;
  readonly allow: readonly AllowedTool[];
  /** All must be met to win. Each is met once and stays met. */
  readonly goals: readonly GoalDef[];
  /** Counted if they stand met at the moment the goals are all met. */
  readonly bonus: readonly GoalDef[];
  /** The attempt is lost when this much simulation time has passed without a win, sim times. */
  timeLimit(levers: Levers): number;
  /** Up to three, revealed one at a time. */
  readonly hints: readonly string[];
  /** One paragraph shown on success: why it worked. */
  readonly why: string;
  /** The physics note the result card links to. */
  readonly note: string;
  readonly solution: Solution;
  /** Rev 4: a number to score a won attempt by (the daily challenge's). */
  readonly score?: ScoreDef;
}
