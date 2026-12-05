// The camera as the rest of the app uses it: which rig is live, moves between poses, focus and
// framing, and picking. No DOM in here; index.ts adds the browser's input to it.
//
// The one thing to know before changing anything: a move the visitor did not make (`goTo`,
// `focus`, `frame`) is the only thing here that animates by itself, and it is the thing
// `prefers-reduced-motion` turns into a cut. It works by handing the live rig one pose per
// frame, so a rig needs to know nothing about transitions, and it gives way the moment the
// visitor touches a control: the camera is always theirs first.
import { signal } from '@preact/signals';
import { type CameraApi, type CameraRig, type CameraRigDef, type InputFrame } from '../contracts/camera';
import { type Vec3, ZERO3, add, norm, sub } from '../contracts/math';
import { type CameraState } from '../contracts/render';
import { type CameraPose, type Scene } from '../contracts/scene';
import { OFF_MASS, OFF_POS, indexOfBody, numOf, vecOf, type SimSnapshot } from '../contracts/sim';
import { type Readable } from '../contracts/ui';
import { MOTION_KEYS, held, isFreeRig, lensHoles } from './freecam';
import { FOV_DEFAULT, FOV_MAX, FOV_MIN, cleanPose, fitDistance, placementOf, poseLookingAt, poseOf, type Placement } from './pose';
import { axesFromState, projectPoint, rayThroughPoint, type Pinhole } from './project';
import { axesOf, clamp } from './quat';
import { viewNotice, type ViewNotice } from './notice';
import { extentOf, holeSolid, radiusAt, solidsOf } from './solids';
import { avoid, ease, obstaclesFor, pathPoint, type Obstacle } from './transition';

/** Seconds a focus or a framing takes. */
export const FOCUS_SECONDS = 1.4;
/** Seconds a view must stay black (or stop being) before the notice says so: a fast flight past a hole says nothing. */
export const NOTICE_HOLD_S = 0.6;
/**
 * Seconds between two publications of the same notice while the view stays black (Rev 5, visitor
 * QA 2026-12-05). The shell captions each new value, and its caption fades after 7 seconds
 * (`CAPTION_MS` in src/app/boot.ts), so a notice said once was gone while the screen was still
 * black; a fresh copy every 4 seconds keeps the caption up for as long as the view stays so.
 */
export const NOTICE_REPEAT_S = 4;
/** Where a scene with no saved camera is first seen from: the -y side, twelve degrees above the xy plane. */
const HOME_AZIMUTH = -Math.PI / 2;
const HOME_ELEVATION = 0.21;

export interface CameraCoreOptions {
  /** The rigs to offer, normally the registry's. */
  readonly rigs: readonly CameraRigDef[];
  /** True while the visitor prefers reduced motion. Read every frame. */
  readonly reducedMotion?: () => boolean;
  /** The newest snapshot, for calls that arrive before the first `update`. */
  readonly snapshot?: () => SimSnapshot | null;
  /** False leaves V (change rig) and I (go inside) to the caller. Default true. */
  readonly shortcuts?: boolean;
}

export interface CameraCore extends CameraApi {
  /** Id of the live rig. */
  readonly rig: Readable<string>;
  /** Whether the camera may cross a horizon. */
  readonly goInside: Readable<boolean>;
  /**
   * Why the picture is black, when physics makes it so: the camera inside a horizon, or a hole's
   * shadow filling the view (notice.ts). Null otherwise. It changes only after the view has been
   * so for `NOTICE_HOLD_S`, so the shell can caption each new value as it comes (QA rev). While the
   * view stays black a fresh copy (a new object, its distance in the text brought up to date) is
   * published every `NOTICE_REPEAT_S`, so a caption that fades is said again (Rev 5).
   */
  readonly notice: Readable<ViewNotice | null>;
  /** The rigs with the titles a switch shows, in order. */
  rigList(): readonly { readonly id: string; readonly title: string }[];
  /** Advance by `dt` wall seconds with this frame's input and give the camera for the frame. */
  update(dt: number, input: InputFrame, snapshot: SimSnapshot): CameraState;
  /** Cut to a pose, changing rig when the pose names one that exists. */
  applyPose(pose: CameraPose): void;
  /** Place the camera for a scene just loaded: its saved pose, or a first view of its focus. */
  placeFor(scene: Scene): void;
  /** True while input, a glide or a move is changing the camera. */
  isMoving(): boolean;
  setGoInside(on: boolean): void;
  /** Set the vertical field of view, radians, within the camera's limits. */
  setFov(fovY: number): void;
}

interface Move {
  readonly to: CameraPose;
  readonly seconds: number;
  elapsed: number;
  /** Made on the first frame, from the snapshot that frame draws. */
  plan: { readonly from: Placement; readonly to: Placement; readonly obstacles: readonly Obstacle[] } | null;
  /** Where the destination's target was last seen. */
  origin: Vec3;
  readonly resolve: () => void;
}

const positionOf = (snapshot: SimSnapshot | null, id: string | null): Vec3 | null => {
  if (id === null) return ZERO3;
  if (!snapshot) return null;
  const i = indexOfBody(snapshot, id);
  return i < 0 ? null : vecOf(snapshot, i, OFF_POS);
};

function inputActive(input: InputFrame): boolean {
  return input.dragX !== 0 || input.dragY !== 0 || input.panX !== 0 || input.panY !== 0 || input.zoom !== 1 || input.twist !== 0
    || input.stick[0] !== 0 || input.stick[1] !== 0 || input.stick[2] !== 0 || held(input.keys, ...MOTION_KEYS);
}

export function createCameraCore(options: CameraCoreOptions): CameraCore {
  const defs = [...options.rigs].sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
  const first = defs.find((d) => d.id === 'orbit') ?? defs[0];
  if (!first) throw new Error('The camera needs at least one rig.');
  const reduced = options.reducedMotion ?? ((): boolean => false);
  const shortcuts = options.shortcuts ?? true;

  const made = new Map<string, CameraRig>();
  const rigOf = (id: string): CameraRig => {
    let r = made.get(id);
    if (!r) {
      const def = defs.find((d) => d.id === id) ?? first;
      r = def.create();
      made.set(id, r);
    }
    return r;
  };
  const rigId = signal(first.id);
  const inside = signal(false);
  const notice = signal<ViewNotice | null>(null);
  /** The notice the view asks for now, and for how long it has asked, wall seconds. */
  let wanted: ViewNotice | null = null;
  let wantedFor = 0;
  let rig = rigOf(first.id);
  let last: CameraState | null = null;
  let lastSnap: SimSnapshot | null = null;
  let width = 1280;
  let height = 720;
  let move: Move | null = null;
  /** A whole pose was just applied: see whether it sits inside a horizon. */
  let fresh = false;
  let wasV = false;
  let wasI = false;

  const snapshotNow = (): SimSnapshot | null => lastSnap ?? options.snapshot?.() ?? null;

  const endMove = (): void => {
    const m = move;
    move = null;
    m?.resolve();
  };

  const switchRig = (id: string): void => {
    if (id === rigId.peek() || !defs.some((d) => d.id === id)) return;
    const pose = rig.pose();
    const next = rigOf(id);
    next.applyPose({ ...pose, rig: id });
    rig = next;
    rigId.value = id;
  };

  /** Whether the live pose puts the camera inside a horizon; null while its target is not in the snapshot yet. */
  const poseInside = (snapshot: SimSnapshot): boolean | null => {
    const pose = rig.pose();
    const origin = positionOf(snapshot, pose.target);
    if (!origin) return null;
    const pos = placementOf(pose, origin).pos;
    return solidsOf(snapshot, false).some((s) => s.kind === 'blackhole' && radiusAt(s, pos) < s.size);
  };

  const cut = (pose: CameraPose): void => {
    const p = cleanPose(pose);
    switchRig(p.rig);
    rig.applyPose(p);
    fresh = true;
  };

  const stepMove = (m: Move, dt: number, snapshot: SimSnapshot): void => {
    const origin = positionOf(snapshot, m.to.target);
    if (origin) m.origin = origin;
    if (reduced() || (!origin && !m.plan)) {
      // Reduced motion came on, or the destination's body is not there: arrive at once.
      rig.applyPose(m.to);
      fresh = true;
      endMove();
      return;
    }
    const solids = solidsOf(snapshot, false);
    if (!m.plan) {
      const now = rig.pose();
      const start = placementOf(now, positionOf(snapshot, now.target) ?? ZERO3);
      const to = placementOf(m.to, ZERO3);
      const end = add(to.pos, m.origin);
      // A move that ends inside a horizon is going in on purpose.
      if (solids.some((s) => s.kind === 'blackhole' && radiusAt(s, end) < s.size)) inside.value = true;
      m.plan = { from: { ...start, pos: sub(start.pos, m.origin) }, to, obstacles: obstaclesFor(solids, start.pos, end) };
    }
    m.elapsed += Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 0;
    if (m.elapsed >= m.seconds) {
      rig.applyPose(m.to);
      fresh = true;
      endMove();
      return;
    }
    const s = ease(m.elapsed / m.seconds);
    const at = pathPoint(m.plan.from, m.plan.to, m.to.offset, s);
    const pos = avoid(add(at.pos, m.origin), solids, m.plan.obstacles, add(m.plan.from.pos, m.origin), add(m.plan.to.pos, m.origin));
    rig.applyPose(poseOf({ pos: sub(pos, m.origin), q: at.q, dist: at.dist, fovY: at.fovY }, m.to.rig, m.to.target, ZERO3));
  };

  const pinhole = (): Pinhole => {
    if (last) return { pos: last.pos, axes: isFreeRig(rig) ? rig.axes() : axesFromState(last), fovY: last.fovY, width, height };
    const pose = rig.pose();
    const place = placementOf(pose, positionOf(snapshotNow(), pose.target) ?? ZERO3);
    const a = axesOf(place.q);
    return { pos: place.pos, axes: { right: a.right, up: a.up, forward: a.forward }, fovY: place.fovY, width, height };
  };

  const goTo = (pose: CameraPose, seconds: number): Promise<void> => {
    endMove();
    const p = cleanPose(pose);
    switchRig(p.rig);
    const to: CameraPose = { ...p, rig: rigId.peek() };
    if (reduced() || !(seconds > 0) || !snapshotNow()) {
      rig.applyPose(to);
      fresh = true;
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      move = { to, seconds, elapsed: 0, plan: null, origin: ZERO3, resolve };
    });
  };

  /** Hold the notice the view asks for until it has asked for `NOTICE_HOLD_S`, then publish it. */
  let sinceLook = 0;
  /** Wall seconds since the notice was last published (Rev 5). */
  let sinceSaid = 0;
  const watchView = (state: CameraState, snapshot: SimSnapshot, dt: number): void => {
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 0;
    // Looked at ten times a second, not every frame: the answer allocates a little, and a line of
    // text need not follow the camera more closely than that.
    sinceLook += step;
    if (sinceLook < 0.1) return;
    const elapsed = sinceLook;
    sinceLook = 0;
    // Not during a move the visitor did not make: it is passing through.
    const now = move ? notice.peek() : viewNotice(state, solidsOf(snapshot, false), width / height, (id) => snapshot.meta.find((m) => m.id === id)?.name ?? 'the hole', inside.peek(), lensHoles(snapshot));
    const same = (a: ViewNotice | null, b: ViewNotice | null): boolean => (a === null ? b === null : b !== null && a.kind === b.kind && a.holeId === b.holeId);
    if (!same(now, wanted)) {
      wanted = now;
      wantedFor = 0;
    } else wantedFor += elapsed;
    if (wantedFor >= NOTICE_HOLD_S && !same(wanted, notice.peek())) {
      notice.value = wanted;
      sinceSaid = 0;
    } else if (now !== null && wanted !== null && notice.peek() !== null && same(now, notice.peek())) {
      // Still black for the same reason: say it again before the shell's caption fades.
      sinceSaid += elapsed;
      if (sinceSaid >= NOTICE_REPEAT_S) {
        notice.value = { ...now };
        sinceSaid = 0;
      }
    }
  };

  return {
    rig: rigId,
    goInside: inside,
    notice,
    rigList: () => defs.map((d) => ({ id: d.id, title: d.title })),

    update(dt: number, input: InputFrame, snapshot: SimSnapshot): CameraState {
      lastSnap = snapshot;
      if (input.width > 0 && input.height > 0) {
        width = input.width;
        height = input.height;
      }
      if (shortcuts) {
        const v = input.keys.has('KeyV');
        const i = input.keys.has('KeyI');
        if (v && !wasV) {
          endMove();
          const at = defs.findIndex((d) => d.id === rigId.peek());
          switchRig(defs[(at + 1) % defs.length]!.id);
        }
        if (i && !wasI) inside.value = !inside.peek();
        wasV = v;
        wasI = i;
      }
      if (move) {
        if (inputActive(input)) endMove();
        else stepMove(move, dt, snapshot);
      }
      if (fresh) {
        const answer = poseInside(snapshot);
        if (answer !== null) fresh = false;
        if (answer) inside.value = true;
      }
      if (isFreeRig(rig)) rig.setOptions({ goInside: inside.peek(), smooth: !reduced() });
      const state = rig.update(dt, input, snapshot);
      last = move ? { ...state, moving: true } : state;
      watchView(state, snapshot, dt);
      return last;
    },

    rigs: () => defs.map((d) => d.id),

    setRig(id: string): void {
      if (id === rigId.peek()) return;
      endMove();
      switchRig(id);
    },

    focus(bodyId: string): void {
      const snapshot = snapshotNow();
      if (!snapshot) {
        // Before the first snapshot there is nothing to fly to: follow the body from where the camera is.
        endMove();
        rig.setTarget(bodyId);
        return;
      }
      const i = indexOfBody(snapshot, bodyId);
      if (i < 0) return;
      const now = rig.pose();
      void goTo({ rig: now.rig, target: bodyId, offset: ZERO3, distance: fitDistance(extentOf(snapshot, i), now.fovY, width / height), orientation: now.orientation, fovY: now.fovY }, FOCUS_SECONDS);
    },

    frame(bodyIds: readonly string[]): void {
      const snapshot = snapshotNow();
      if (!snapshot) return;
      const found = bodyIds.map((id) => indexOfBody(snapshot, id)).filter((i) => i >= 0);
      if (found.length === 0) return;
      // The middle of the box that holds them, and the sphere about it that holds each with its extent.
      const lo: [number, number, number] = [Infinity, Infinity, Infinity];
      const hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
      let heaviest = found[0]!;
      for (const i of found) {
        const p = vecOf(snapshot, i, OFF_POS);
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k]!, p[k]!);
          hi[k] = Math.max(hi[k]!, p[k]!);
        }
        if (numOf(snapshot, i, OFF_MASS) > numOf(snapshot, heaviest, OFF_MASS)) heaviest = i;
      }
      const centre: Vec3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
      let radius = 0;
      for (const i of found) radius = Math.max(radius, norm(sub(vecOf(snapshot, i, OFF_POS), centre)) + extentOf(snapshot, i));
      const now = rig.pose();
      // The view follows the heaviest of them, so a pair that drifts stays framed.
      void goTo({
        rig: now.rig, target: snapshot.meta[heaviest]!.id, offset: sub(centre, vecOf(snapshot, heaviest, OFF_POS)),
        distance: fitDistance(radius, now.fovY, width / height), orientation: now.orientation, fovY: now.fovY,
      }, FOCUS_SECONDS);
    },

    goTo,

    pose: () => rig.pose(),
    state: () => last,

    project(pos: Vec3): { readonly x: number; readonly y: number } | null {
      return projectPoint(pinhole(), pos);
    },

    rayThrough(x: number, y: number): { readonly origin: Vec3; readonly dir: Vec3 } {
      return rayThroughPoint(pinhole(), x, y);
    },

    applyPose(pose: CameraPose): void {
      endMove();
      cut(pose);
    },

    placeFor(scene: Scene): void {
      endMove();
      inside.value = false;
      notice.value = null;
      wanted = null;
      wantedFor = 0;
      if (scene.camera) {
        cut(scene.camera);
        // The scene itself says where its holes are; the next snapshot may still be the old scene's.
        const origin = scene.camera.target === null ? ZERO3 : scene.bodies.find((b) => b.id === scene.camera?.target)?.pos;
        if (origin) {
          const pos = placementOf(cleanPose(scene.camera), origin).pos;
          fresh = false;
          for (const b of scene.bodies) {
            if (b.kind !== 'blackhole') continue;
            const s = holeSolid(b.id, { mass: b.mass, chi: b.chi, pos: b.pos, vel: b.vel }, false);
            if (s && radiusAt(s, pos) < s.size) inside.value = true;
          }
        }
        return;
      }
      const heaviest = (kind: string | null): Scene['bodies'][number] | undefined =>
        scene.bodies.filter((b) => kind === null || b.kind === kind).reduce<Scene['bodies'][number] | undefined>((best, b) => (!best || b.mass > best.mass ? b : best), undefined);
      const body = scene.bodies.find((b) => b.id === scene.focus) ?? heaviest('blackhole') ?? heaviest(null);
      let extent = 20;
      if (body?.kind === 'blackhole') extent = (body.disk ? Math.min(60, Math.max(12, 0.8 * body.disk.outer)) : 8) * body.mass;
      else if (body && 'radius' in body) extent = 1.6 * body.radius;
      const home = defs.some((d) => d.id === 'orbit') ? 'orbit' : rigId.peek();
      cut(poseLookingAt({ rig: home, target: body?.id ?? null, distance: fitDistance(extent, FOV_DEFAULT, width / height), azimuth: HOME_AZIMUTH, elevation: HOME_ELEVATION }));
      fresh = false;
    },

    isMoving: () => move !== null || (last?.moving ?? false),

    setGoInside(on: boolean): void {
      inside.value = on;
    },

    setFov(fovY: number): void {
      if (!Number.isFinite(fovY)) return;
      endMove();
      rig.applyPose({ ...rig.pose(), fovY: clamp(fovY, FOV_MIN, FOV_MAX) });
    },
  };
}
