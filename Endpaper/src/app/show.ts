// The show: an automatic marbler that works through the pattern book by itself. It drives the
// bench through the same calls the visitor's hands do, so the visitor can stop it at any moment
// and carry on with the bath as it stands.

import { type Sheet } from '../core/gestures';
import { paletteById } from '../core/inks';
import { RECIPES, type Recipe, type Step } from '../core/recipes';
import { type Bench } from './bench';

type Phase = 'off' | 'opening' | 'steps' | 'pause' | 'printing' | 'admire';

export class Show {
  private phase: Phase = 'off';
  private recipe: Recipe | null = null;
  private steps: Step[] = [];
  private at = 0;
  private until = 0;
  private order: Recipe[] = [];
  /** Play one recipe and stop, leaving the bath to the visitor (the pattern book's "Watch it made"). */
  private once = false;
  /** Stop before the paper goes down, so the visitor can add to the pattern. */
  private keepBath = false;
  tempo = 1;
  onCaption: ((title: string, note: string) => void) | null = null;
  /** A new paper is beginning: the bench has its colours and its way of laying. */
  onBegin: (() => void) | null = null;
  /** The show has stopped. `handed` is the paper it made for the visitor to carry on with, if it did. */
  onEnd: ((handed: Recipe | null) => void) | null = null;

  constructor(private readonly bench: Bench, private readonly sheet: () => Sheet, private readonly random: () => number) {}

  get running(): boolean {
    return this.phase !== 'off';
  }

  get current(): Recipe | null {
    return this.recipe;
  }

  /** Run through the pattern book for as long as nobody touches the bath. */
  start(first?: Recipe): void {
    this.once = false;
    this.keepBath = false;
    this.order = [];
    this.begin(first ?? this.nextRecipe());
  }

  /** Make one pattern while the visitor watches, then hand the bath over. */
  demonstrate(recipe: Recipe): void {
    this.once = true;
    this.keepBath = true;
    this.begin(recipe);
  }

  stop(): void {
    if (this.phase === 'off') return;
    this.phase = 'off';
    this.onCaption?.('', '');
    this.onEnd?.(null);
  }

  private nextRecipe(): Recipe {
    if (!this.order.length) {
      // A shuffled pass through the book, never opening on the pattern just shown.
      this.order = [...RECIPES];
      for (let i = this.order.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        const t = this.order[i]!; this.order[i] = this.order[j]!; this.order[j] = t;
      }
      if (this.order[this.order.length - 1] === this.recipe && this.order.length > 1) this.order.reverse();
    }
    return this.order.pop()!;
  }

  private begin(recipe: Recipe): void {
    this.recipe = recipe;
    const sheet = this.sheet();
    // The bench puts the old bath by only if it was the visitor's own; this one is the show's.
    this.bench.reset(sheet, paletteById(recipe.palette), true, false);
    // The paper's way of laying goes with it from the start, so a visitor who takes over has it.
    this.bench.setLay(recipe.lay ?? null);
    this.bench.audio.clear();
    this.onBegin?.();
    this.steps = recipe.steps(sheet, Math.floor(this.random() * 0x7fffffff));
    this.at = 0;
    this.phase = 'opening';
    this.until = this.bench.clock + 1.1;
    this.onCaption?.(recipe.title, recipe.blurb);
  }

  /** Call once a frame, before the bench draws. */
  update(): void {
    if (this.phase === 'off') return;
    const b = this.bench;
    const now = b.clock;
    switch (this.phase) {
      case 'opening':
        if (now >= this.until) this.phase = 'steps';
        break;
      case 'steps': {
        if (now < this.until) break;
        const step = this.steps[this.at];
        if (!step) {
          this.phase = 'pause';
          this.until = now + 1.4;
          break;
        }
        // Runs of the same small gesture (the rings of a suminagashi, a row of curls) share a
        // caption, so the line under the tray is not rewritten twenty times a second.
        this.onCaption?.(this.recipe!.title, step.note);
        const d = b.play(step.gesture, step.tool, this.tempo);
        this.until = now + d + (step.rest ?? 0.3) / this.tempo;
        this.at++;
        break;
      }
      case 'pause':
        if (now < this.until || b.busy) break;
        if (this.keepBath) {
          this.phase = 'off';
          this.onCaption?.('', '');
          this.onEnd?.(this.recipe);
          break;
        }
        this.onCaption?.(this.recipe!.title, this.recipe!.lay ? 'The sheet is laid corner first, rocked to and fro' : 'The sheet is laid on the bath');
        b.layPaper();
        this.phase = 'printing';
        break;
      case 'printing':
        if (b.mode === 'lifting') this.onCaption?.(this.recipe!.title, 'and lifted off, with the colour on it');
        if (b.mode === 'print') {
          this.phase = 'admire';
          this.until = now + 5.5;
          // Most papers have other names; two have a note in that place instead.
          const aka = this.recipe!.aka ?? '';
          const line = /^(after|this) /.test(aka) ? `${aka[0]!.toUpperCase()}${aka.slice(1)}.` : aka ? `Also called ${aka.replace(/; /g, ', ')}.` : '';
          this.onCaption?.(this.recipe!.title, line);
        }
        break;
      case 'admire':
        if (now < this.until) break;
        if (this.once) { this.stop(); break; }
        this.begin(this.nextRecipe());
        break;
    }
  }
}
