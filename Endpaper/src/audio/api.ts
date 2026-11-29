// The contract between the bench (src/app) and the sound (src/audio). The bench reports what
// happens on the bath; the audio engine turns it into foley and feeds the generative score.
// Positions are in tray units: x runs 0..1 left to right, y runs 0..1 top to bottom.

/** How an ink sounds: derived from its colour by the bench. All 0..1. */
export interface InkTone {
  /** Slot of the ink on the bench, 0..15. */
  readonly index: number;
  /** Hue as a fraction of the OKLCH hue circle (red about 0.08, yellow 0.3, green 0.4, blue 0.73). */
  readonly hue: number;
  /** Lightness: 0 black, 1 white. */
  readonly light: number;
  /** Colourfulness: 0 grey, 1 vivid. */
  readonly chroma: number;
}

export interface AudioOptions {
  /** Render into this context instead of creating one (an OfflineAudioContext in tests). */
  readonly context?: BaseAudioContext;
  /** Seed for every random choice the engine makes. */
  readonly seed?: number;
}

export interface AudioEngine {
  /** Create or resume the AudioContext. Call from a user gesture. Resolves once audio can play. */
  resume(): Promise<void>;
  /** Stop making sound (tab hidden, or the visitor muted everything). */
  suspend(): void;
  /** True once resume() has succeeded and the context is running. */
  readonly running: boolean;

  setFoley(on: boolean): void;
  setScore(on: boolean): void;
  /** Master level, 0..1. */
  setVolume(v: number): void;
  /** The inks on the bench changed; the score may choose its mode and register from them. */
  setPalette(inks: readonly InkTone[]): void;

  /** One drop of ink lands and spreads to radius r (tray units, typically 0.005 to 0.2). */
  drop(e: { x: number; y: number; r: number; ink: InkTone }): void;
  /**
   * A flick of the brush: `count` droplets land around (x, y) over about `spread` seconds.
   * The bench does not also call drop() for these.
   */
  sprinkle(e: { x: number; y: number; count: number; spread: number; ink: InkTone }): void;

  /**
   * A tool is drawn through the bath: a stylus (tines = 1), a rake (a few tines) or a comb
   * (dozens of tines). Start, then a move for every sample of the path, then end. `id` tells
   * simultaneous strokes apart. `speed` is in tray units per second.
   */
  strokeStart(e: { id: number; x: number; y: number; tines: number }): void;
  strokeMove(e: { id: number; x: number; y: number; speed: number }): void;
  strokeEnd(e: { id: number }): void;
  /** A stylus is twirled on the spot: `turns` turns over `duration` seconds. */
  swirl(e: { x: number; y: number; turns: number; duration: number }): void;

  /** The sheet is being laid on the bath; progress runs 0..1 as the contact line advances. */
  paperLay(progress: number): void;
  /** The sheet is being lifted off; progress runs 0..1. */
  paperLift(progress: number): void;
  /** The print is shown to the visitor: the score may resolve. */
  reveal(): void;
  /** The bath is skimmed clean for a new piece. */
  clear(): void;
  /** Small interface sounds. */
  ui(kind: 'pick' | 'tap' | 'save'): void;

  dispose(): void;
}
