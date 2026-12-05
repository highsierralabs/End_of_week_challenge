// When the shell shows the swarm's "preparing" caption (plan T14 Rev 10, with T33 Rev 4). The
// swarm links and warms its shared programs while a scene with a belt or a torn planet loads, and
// the warm-up stalls the page for about 0.4 s on Direct3D 11; `swarmPreparing(gfx)` is a flag the
// shell polls once a frame, since the swarm has no listener to call. No page here: the boot owns
// the caption and the clock.
//
// The one thing to know before changing anything: the caption is cleared when the flag falls, but
// never before it has been up for SWARM_CAPTION_MIN_MS. The wait is shorter than a second, and a
// caption that blinks away as soon as the picture moves again could not be read.

/** The words shown while the swarm prepares. */
export const SWARM_PREPARING_TEXT = 'Preparing the particles...';
/** The least time the caption stays up, milliseconds. */
export const SWARM_CAPTION_MIN_MS = 1500;

/** What the shell should do with the caption this frame. */
export type CaptionStep = 'show' | 'clear' | null;

export interface PreparingCaption {
  /** Feed the flag and the time (milliseconds) once a frame; says when to show and when to clear. */
  update(preparing: boolean, now: number): CaptionStep;
}

/** A caption tracker: 'show' when the flag rises, 'clear' once it has fallen and `minMs` have passed since 'show'. */
export function preparingCaption(minMs = SWARM_CAPTION_MIN_MS): PreparingCaption {
  let shownAt: number | null = null;
  return {
    update(preparing, now) {
      if (shownAt === null) {
        if (!preparing) return null;
        shownAt = now;
        return 'show';
      }
      if (preparing || now - shownAt < minMs) return null;
      shownAt = null;
      return 'clear';
    },
  };
}
