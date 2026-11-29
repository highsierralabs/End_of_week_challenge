// What calls the engine's tick. A live context is driven by an interval timer. An offline
// context renders far faster than any timer, so there the clock is the render itself: it
// suspends the context every few render quanta, ticks, and resumes, which keeps an offline
// render exact and repeatable.

export interface Clock {
  start(): void;
  stop(): void;
  /** Stop for good. */
  dispose(): void;
  /** JavaScript timers this clock holds right now. */
  readonly timers: number;
}

/** True for an OfflineAudioContext: the one kind of context whose time only the render moves. */
export function isOffline(ctx: BaseAudioContext): ctx is OfflineAudioContext {
  return typeof (ctx as Partial<OfflineAudioContext>).startRendering === 'function';
}

/** Milliseconds between ticks of a live context. */
const INTERVAL_MS = 50;
const QUANTUM = 128;
/** Render quanta between ticks of an offline context: 4096 frames, about 90 ms. */
const PERIOD = 32;

class IntervalClock implements Clock {
  private id: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly tick: () => void) {}

  start(): void {
    if (this.id === null) this.id = setInterval(this.tick, INTERVAL_MS);
  }

  stop(): void {
    if (this.id !== null) clearInterval(this.id);
    this.id = null;
  }

  dispose(): void {
    this.stop();
  }

  get timers(): number {
    return this.id === null ? 0 : 1;
  }
}

class OfflineClock implements Clock {
  private chained = false;
  private on = false;
  private dead = false;
  readonly timers = 0;

  constructor(
    private readonly ctx: OfflineAudioContext,
    private readonly tick: () => void,
  ) {}

  start(): void {
    this.on = true;
    if (this.chained || this.dead) return;
    this.chained = true;
    void this.arm(this.frame() + QUANTUM);
  }

  stop(): void {
    this.on = false;
  }

  dispose(): void {
    this.dead = true;
    this.on = false;
  }

  private frame(): number {
    return Math.round(this.ctx.currentTime * this.ctx.sampleRate);
  }

  /**
   * Book the next suspension at or after `frame`. A frame someone else has already booked (a
   * test driving the same context) is refused at once, so step on a quantum and try again
   * before letting the render continue.
   */
  private async arm(frame: number): Promise<void> {
    for (let attempt = 0; attempt < 16; attempt++, frame += QUANTUM) {
      if (frame + 2 * QUANTUM >= this.ctx.length) return;
      let refused = false;
      try {
        // Aim at the middle of a quantum: it lands on one boundary however the time is rounded.
        this.ctx.suspend((frame + QUANTUM / 2) / this.ctx.sampleRate).then(
          () => void this.fire(),
          () => {
            refused = true;
          },
        );
      } catch {
        refused = true;
      }
      await Promise.resolve();
      await Promise.resolve();
      if (!refused) return;
    }
  }

  private async fire(): Promise<void> {
    try {
      try {
        if (this.on && !this.dead) this.tick();
      } catch {
        // A failed tick must not end the chain of ticks.
      }
      if (!this.dead) await this.arm(this.frame() + PERIOD * QUANTUM);
    } finally {
      // Whatever happened, the render must go on.
      this.ctx.resume().catch(() => undefined);
    }
  }
}

export function createClock(ctx: BaseAudioContext, tick: () => void): Clock {
  return isOffline(ctx) ? new OfflineClock(ctx, tick) : new IntervalClock(tick);
}
