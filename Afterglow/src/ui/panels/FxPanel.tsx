// FxPanel: the effects rack (plan T16). A group per part of the rack in its table order (chorus,
// delay, reverb, compressor, tape, master) and the engine's pump, drawn from REGISTRY.fx.params
// and ENGINE_FX_PARAMS, with a preset menu of rack settings. Groups fold on a phone.
//
// Before changing it: every id here is set with target "fx" (nudgeParam while moving, setFx on
// release). A rack preset lists only what differs from the defaults, so choosing one sets every
// rack id (its value or the default) in one edit; the pump is set only when the preset names it,
// since it belongs to the song's groove more than to its sound.

import { useRef, useState } from 'preact/hooks';
import { ENGINE_FX_PARAMS, type Song } from '../../contracts';
import { REGISTRY } from '../../dsp/registry';
import { setFx } from '../../state';
import { Select, groupParams } from '../kit';
import { Group } from './Group';
import { differsFromPreset, fullValues } from './helpers';
import { useWidth, windowWidth } from './hooks';
import { type FxPreset, FX_PRESETS } from './presetSource';
import { type PanelProps } from './types';
import './panels.css';

const RACK = REGISTRY.fx.params;
const ALL = [...RACK, ...ENGINE_FX_PARAMS];
const NARROW = 640;

/** The preset the rack matches now, if any. */
function matching(fx: Song['fx']): FxPreset | undefined {
  return FX_PRESETS.find((p) => {
    const specs = [...RACK, ...ENGINE_FX_PARAMS.filter((s) => s.id in p.fx)];
    return !differsFromPreset(specs, fx, p.fx);
  });
}

export function FxPanel({ app }: PanelProps) {
  const { store } = app;
  const song = store.song.value;
  const root = useRef<HTMLElement>(null);
  const width = useWidth(root, windowWidth());
  const narrow = width < NARROW;
  const fit = Math.max(2, Math.floor((width - 44) / 68));
  const [open, setOpen] = useState<string | null>(null);
  const groups = groupParams(ALL);
  const current = matching(song.fx);

  const apply = (p: FxPreset) => {
    store.edit(`Effects ${p.name}`, (s) => {
      let next = s;
      for (const [id, v] of Object.entries(fullValues(RACK, p.fx))) next = setFx(next, id, v);
      for (const spec of ENGINE_FX_PARAMS) {
        const v = p.fx[spec.id];
        if (v !== undefined) next = setFx(next, spec.id, v);
      }
      return next;
    });
  };
  const options = [
    ...(current ? [] : [{ value: '', label: 'Own settings', disabled: true }]),
    ...FX_PRESETS.map((p) => ({ value: p.id, label: p.name })),
  ];

  return (
    <section ref={root} class={`agp-fx ${narrow ? 'agp-narrow' : ''}`} data-role="fx" aria-label="Effects">
      <header class="agp-head agp-head--fx">
        <span class="agp-head__title">Effects</span>
        <Select
          label="Rack setting"
          size="sm"
          options={options}
          value={current?.id ?? ''}
          onChange={(id) => {
            const p = FX_PRESETS.find((x) => x.id === id);
            if (p) apply(p);
          }}
          class="agp-head__fxpick"
        />
        {current && <span class="agp-head__blurb">{current.blurb}</span>}
      </header>
      <div class="agp-flow">
        {groups.map((g, i) => (
          <Group
            key={g.group}
            title={g.group}
            specs={g.specs}
            values={song.fx}
            maxCols={narrow ? fit : 6}
            onInput={(id, v) => store.nudgeParam('fx', id, v)}
            onCommit={(id, v) => {
              const s = ALL.find((x) => x.id === id);
              store.edit(`Set ${s ? `${s.group} ${s.label.toLowerCase()}` : id}`, (song2) => setFx(song2, id, v), { coalesce: `fx:${id}` });
            }}
            collapsible={narrow}
            open={open === null ? i === 0 : open === g.group}
            onToggle={() => setOpen((o) => ((o === null ? i === 0 : o === g.group) ? '' : g.group))}
          />
        ))}
      </div>
    </section>
  );
}
