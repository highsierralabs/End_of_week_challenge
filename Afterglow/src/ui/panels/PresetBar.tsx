// PresetBar: the instrument header's preset browser. The current preset's name between previous
// and next buttons, a "changed" mark once a parameter differs from it, and a list of the presets
// for the track's instrument (grouped by role tag, the track's role first, each with its blurb).
//
// Before changing it: a track stores only the preset's name (display only), so the current
// preset is found by name among presetsFor(kind, role); picking is the panel's business (one
// edit plus an audition), this component only says which preset was chosen.

import { useState } from 'preact/hooks';
import { TRACK_ROLES, type TrackRole } from '../../contracts';
import { Button, Icon, IconButton, ROLE_LABELS, Sheet } from '../kit';
import { type Preset } from './presetSource';

export interface PresetBarProps {
  presets: readonly Preset[];
  current: Preset | undefined;
  /** The name the track shows when it matches no preset (or ''). */
  name: string;
  changed: boolean;
  role: TrackRole;
  kindName: string;
  onPick: (preset: Preset) => void;
  onRevert: () => void;
}

/** Presets by their first role tag, with the track's role first and a preset listed once. */
function byRole(presets: readonly Preset[], role: TrackRole): { role: TrackRole; items: Preset[] }[] {
  const order = [role, ...TRACK_ROLES.filter((r) => r !== role)];
  const out = new Map<TrackRole, Preset[]>();
  for (const p of presets) {
    const tag = p.roles.includes(role) ? role : (p.roles[0] ?? role);
    const list = out.get(tag) ?? [];
    list.push(p);
    out.set(tag, list);
  }
  return order.filter((r) => out.has(r)).map((r) => ({ role: r, items: out.get(r)! }));
}

export function PresetBar({ presets, current, name, changed, role, kindName, onPick, onRevert }: PresetBarProps) {
  const [open, setOpen] = useState(false);
  const index = current ? presets.indexOf(current) : -1;
  const step = (d: number) => {
    if (presets.length === 0) return;
    const next = index < 0 ? (d > 0 ? 0 : presets.length - 1) : (index + d + presets.length) % presets.length;
    onPick(presets[next]!);
  };
  const shown = current?.name ?? (name || 'No preset');
  return (
    <div class="agp-preset" role="group" aria-label="Preset">
      <IconButton icon="chevronLeft" size="sm" variant="ghost" label="Previous preset" disabled={presets.length === 0} onClick={() => step(-1)} />
      <button
        type="button"
        class="agp-preset__name"
        aria-haspopup="dialog"
        aria-label={`Preset: ${shown}${changed ? ', changed' : ''}. Choose a preset`}
        onClick={() => setOpen(true)}
      >
        <span class="agp-preset__text">{shown}</span>
        {changed && <span class="agp-preset__changed">changed</span>}
        <Icon name="chevronDown" size={14} />
      </button>
      <IconButton icon="chevronRight" size="sm" variant="ghost" label="Next preset" disabled={presets.length === 0} onClick={() => step(1)} />
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={`Sounds for the ${kindName}`}
        size="md"
        actions={
          <>
            {changed && current && <Button variant="ghost" onClick={() => { onRevert(); setOpen(false); }}>Undo my changes</Button>}
            <Button onClick={() => setOpen(false)}>Done</Button>
          </>
        }
      >
        <div class="agp-plist">
          {byRole(presets, role).map((g) => (
            <section class="agp-plist__group" key={g.role} data-role={g.role} aria-label={ROLE_LABELS[g.role]}>
              <h4 class="agp-plist__head">{ROLE_LABELS[g.role]}</h4>
              <ul class="agp-plist__items">
                {g.items.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      class="agp-plist__item"
                      aria-current={p === current ? 'true' : undefined}
                      data-autofocus={p === current || undefined}
                      onClick={() => onPick(p)}
                    >
                      <span class="agp-plist__name">{p.name}</span>
                      <span class="agp-plist__blurb">{p.blurb}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </Sheet>
    </div>
  );
}
