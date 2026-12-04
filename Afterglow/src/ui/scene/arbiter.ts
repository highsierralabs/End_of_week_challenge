// Decides which visualizer stage may animate. Every view that owns a stage (the dock, the scene
// view, play mode, a video recording) holds a claim with a rank; only the highest-ranked claim
// that is currently visible animates, the newest winning a tie, and every other stage holds its
// last frame. So opening play mode pauses the scene view and the dock, and closing it hands the
// animation back without either of them knowing about the other.
//
// Before changing: this module is pure (no DOM), so its rules are tested in Node. The ranks are
// the order of the RANK table; a new kind of stage goes in at the rank that should win.

export const RANK = { dock: 0, view: 1, play: 2, record: 3 } as const;
export type StageKind = keyof typeof RANK;

export interface Claim {
  readonly kind: StageKind;
  /** Whether this claim may animate now. */
  readonly active: boolean;
  /** Report whether the view's canvas can be seen (on screen, its tab shown). */
  setVisible(visible: boolean): void;
  /** Give up the claim: the view is closing. */
  release(): void;
}

export interface ClaimInfo {
  kind: StageKind;
  visible: boolean;
  active: boolean;
}

export interface Arbiter {
  /** Take a claim; `onChange` is called with the new `active` value whenever it changes. */
  claim(kind: StageKind, onChange: (active: boolean) => void, visible?: boolean): Claim;
  /** Every claim, oldest first, for checks and the dev page. */
  list(): ClaimInfo[];
}

interface Entry {
  kind: StageKind;
  seq: number;
  visible: boolean;
  active: boolean;
  onChange: (active: boolean) => void;
}

export function createArbiter(): Arbiter {
  const entries: Entry[] = [];
  let seq = 0;

  function settle(): void {
    let winner: Entry | null = null;
    for (const e of entries) {
      if (!e.visible) continue;
      if (!winner || RANK[e.kind] > RANK[winner.kind] || (RANK[e.kind] === RANK[winner.kind] && e.seq > winner.seq)) winner = e;
    }
    // Deactivate first, so two stages never run at once even for the length of a callback.
    const changed: Entry[] = [];
    for (const e of entries) {
      const next = e === winner;
      if (e.active !== next) {
        e.active = next;
        changed.push(e);
      }
    }
    changed.sort((a, b) => Number(a.active) - Number(b.active));
    for (const e of changed) e.onChange(e.active);
  }

  return {
    claim(kind, onChange, visible = true) {
      const entry: Entry = { kind, seq: ++seq, visible, active: false, onChange };
      entries.push(entry);
      settle();
      let released = false;
      return {
        kind,
        get active() {
          return entry.active;
        },
        setVisible(v: boolean) {
          if (released || entry.visible === v) return;
          entry.visible = v;
          settle();
        },
        release() {
          if (released) return;
          released = true;
          const i = entries.indexOf(entry);
          if (i >= 0) entries.splice(i, 1);
          if (entry.active) {
            entry.active = false;
            entry.onChange(false);
          }
          settle();
        },
      };
    },
    list() {
      return entries.map((e) => ({ kind: e.kind, visible: e.visible, active: e.active }));
    },
  };
}

/** The one arbiter the studio's stages share. */
export const stageArbiter: Arbiter = createArbiter();
