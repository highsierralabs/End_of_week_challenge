// Whether the embedding diagram is on, and how much deeper than true it is drawn (plan T36).
// The layer reads it every frame; the panel in src/ui/embed changes it.
//
// The one thing to know before changing anything: this is not in the scene's ViewSettings
// because the contracts are frozen and have no generic layer switch. It is not saved either:
// the diagram is off at every load, as the brief asks.
import { signal } from '@preact/signals';

/** The depth scales offered: 1 is true depth. */
export const EMBED_EXAGGERATIONS = [1, 10, 100, 1000, 10000] as const;

export interface EmbedSettings {
  readonly on: boolean;
  /** One of EMBED_EXAGGERATIONS. */
  readonly exaggeration: number;
}

export const embedSettings = signal<EmbedSettings>({ on: false, exaggeration: 1 });

/** Change the settings; an exaggeration outside the offered set is ignored. */
export function setEmbed(patch: Partial<EmbedSettings>): void {
  const now = embedSettings.peek();
  const ex = patch.exaggeration !== undefined && (EMBED_EXAGGERATIONS as readonly number[]).includes(patch.exaggeration) ? patch.exaggeration : now.exaggeration;
  embedSettings.value = { on: patch.on ?? now.on, exaggeration: ex };
}
