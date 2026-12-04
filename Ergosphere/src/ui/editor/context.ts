// What every part of the editor panel shares (plan T15): the services, the actions, the live
// lists the snapshot is boiled down to, the "pause while I edit" rule and how an action's
// outcome reaches the visitor.
//
// The one thing to know before changing anything: the snapshot arrives every frame, so nothing
// here hands a component the snapshot itself. Components get `Readable`s made with `derive`
// (live.ts) that change only when their own content does: the list changes when a body is
// added, removed, renamed or its mass moves, not when a planet goes round. Preferences that
// belong to this panel alone (pause while editing, the spin axis remembered for a hole with no
// spin) live here for the session and are not saved.
import { signal, type Signal } from '@preact/signals';
import { type Vec3 } from '../../contracts/math';
import { type ScenarioDef } from '../../contracts/scenario';
import { type BodyKind } from '../../contracts/scene';
import { type Readable, type UnitPrefs } from '../../contracts/ui';
import { type UnitReference } from '../kit/quantity-core';
import { toast } from '../kit/Toast';
import { type EditorActions, type Outcome, createActions } from './actions';
import { type EditPause, createEditPause, derive, sameList, sameRecord } from './live';
import { type BodyView, bodiesOf, bodyOf } from './model';
import { type EditorApp } from './scene-io';

/** A body as the list shows it. */
export interface BodyItem {
  readonly id: string;
  readonly kind: BodyKind;
  readonly name: string;
  readonly mass: number;
}

/** A star as the tidal read-outs need it. */
export interface StarItem {
  readonly id: string;
  readonly name: string;
  readonly mass: number;
  readonly radius: number;
}

/** A hole as the tidal read-outs need it. */
export interface HoleItem {
  readonly id: string;
  readonly name: string;
  readonly mass: number;
  readonly chi: Vec3;
}

/** A body without the numbers that change every frame: what an inspector redraws on. */
export type SteadyBody = Omit<BodyView, 'pos' | 'vel' | 'tau' | 'index'>;

export interface EditorContext {
  readonly app: EditorApp;
  readonly actions: EditorActions;
  /** Every body, for the list and for the "relative to" menus. */
  readonly items: Readable<readonly BodyItem[]>;
  /** The stars and the holes of the scene, for the tidal read-outs. */
  readonly stars: Readable<readonly StarItem[]>;
  readonly holes: Readable<readonly HoleItem[]>;
  /** The live body with this id, or null once it is gone. */
  body(id: string): Readable<BodyView | null>;
  /** The same without position, velocity and clock. */
  steady(id: string): Readable<SteadyBody | null>;
  /** Whether time stops while a field is being edited. On by default. */
  readonly pauseWhileEditing: Signal<boolean>;
  /** Handed to every control's `onEditing`. */
  onEditing(on: boolean): void;
  /** Show the visitor what came of an action, and pass the outcome on. */
  run<T extends Outcome>(outcome: T): T;
  /** The axis shown for a hole while its spin is zero, by body id: a spin of nothing has no direction of its own. */
  readonly spinAxes: Map<string, { tilt: number; turn: number }>;
  /** Ids of the physics notes in the build, so a link is offered only to a note that exists. */
  readonly noteIds: ReadonlySet<string>;
  /** The scenarios of the build, so "New blank scene" can open the same one as the catalog's "Build your own". */
  readonly scenarios: readonly ScenarioDef[];
  dispose(): void;
}

function steadyOf(b: BodyView | null): SteadyBody | null {
  if (!b) return null;
  const { pos: _pos, vel: _vel, tau: _tau, index: _index, ...rest } = b;
  return rest;
}

/** The session's choice, kept across the panel being closed and shown again. */
const pauseWhileEditing = signal(true);
const spinAxes = new Map<string, { tilt: number; turn: number }>();

export function createEditorContext(app: EditorApp, noteIds: ReadonlySet<string> = new Set(), scenarios: readonly ScenarioDef[] = []): EditorContext {
  const actions = createActions(app);
  const pause: EditPause = createEditPause({
    enabled: () => pauseWhileEditing.peek(),
    isPaused: () => app.time.peek().paused,
    setPaused: (paused) => app.setPaused(paused),
  });
  const stopPref = pauseWhileEditing.subscribe((on) => { if (!on) pause.release(); });
  const items = derive(
    app.snapshot,
    (snap) => bodiesOf(snap).map((b): BodyItem => ({ id: b.id, kind: b.kind, name: b.name, mass: b.mass })),
    sameList<BodyItem>(sameRecord),
  );
  const stars = derive(
    app.snapshot,
    (snap) => bodiesOf(snap).filter((b) => b.kind === 'star').map((b): StarItem => ({ id: b.id, name: b.name, mass: b.mass, radius: b.radius })),
    sameList<StarItem>(sameRecord),
  );
  const holes = derive(
    app.snapshot,
    (snap) => bodiesOf(snap).filter((b) => b.kind === 'blackhole').map((b): HoleItem => ({ id: b.id, name: b.name, mass: b.mass, chi: b.chi })),
    sameList<HoleItem>(sameRecord),
  );
  const bodies = new Map<string, Readable<BodyView | null>>();
  const steadies = new Map<string, Readable<SteadyBody | null>>();
  const body = (id: string): Readable<BodyView | null> => {
    let r = bodies.get(id);
    if (!r) { r = derive(app.snapshot, (snap) => bodyOf(snap, id), sameRecord); bodies.set(id, r); }
    return r;
  };

  return {
    app,
    actions,
    items,
    stars,
    holes,
    body,
    steady(id) {
      let r = steadies.get(id);
      if (!r) { r = derive(body(id), steadyOf, sameRecord); steadies.set(id, r); }
      return r;
    },
    pauseWhileEditing,
    onEditing: (on) => pause.editing(on),
    run(outcome) {
      if (!outcome.ok) toast(outcome.reason, { tone: 'danger' });
      else if (outcome.notice) toast(outcome.notice);
      return outcome;
    },
    spinAxes,
    noteIds,
    scenarios,
    dispose() {
      stopPref();
      pause.dispose();
      bodies.clear();
      steadies.clear();
    },
  };
}

/** The hole lengths may be measured against: the one the visitor chose, else the heaviest. Null in a scene without holes. */
export function referenceHole(items: readonly BodyItem[], prefs: Pick<UnitPrefs, 'rgHole'>): UnitReference | null {
  let best: BodyItem | null = null;
  for (const item of items) {
    if (item.kind !== 'blackhole' || !(item.mass > 0)) continue;
    if (item.id === prefs.rgHole) return { mass: item.mass, name: item.name };
    if (!best || item.mass > best.mass) best = item;
  }
  return best ? { mass: best.mass, name: best.name } : null;
}
