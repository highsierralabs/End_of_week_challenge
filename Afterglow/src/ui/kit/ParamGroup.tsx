// ParamGroup: one panel of controls drawn from a ParamSpec table: switches (bool toggles,
// segmented or select for enums) in a row on top, then knobs on an even grid. Instrument and
// effect panels (T16) are a ParamGroup per group of groupParams(table).
//
// Before changing it: values missing from `values` show the spec's default (paramValue), and the
// knob grid uses fixed-width cells so the knobs of neighbouring panels line up in columns.

import { type ParamSpec, paramValue } from '../../contracts';
import { Knob, type KnobSize } from './Knob';
import { Panel } from './Panel';
import { controlFor, controlName } from './paramLayout';
import { type Tone } from './roles';
import { Segmented } from './Segmented';
import { Select } from './Select';
import { Toggle } from './Toggle';
import { Tooltip } from './Tooltip';
import './ParamGroup.css';

export interface ParamGroupProps {
  title: string;
  specs: readonly ParamSpec[];
  values: Readonly<Record<string, number>>;
  onInput: (id: string, value: number) => void;
  onCommit: (id: string, value: number) => void;
  tone?: Tone;
  size?: KnobSize;
  /** Prefix for accessible names when several panels share labels ("Osc 1"). Default: the title. */
  namePrefix?: string;
  class?: string;
}

export function ParamGroup({ title, specs, values, onInput, onCommit, tone, size = 'md', namePrefix, class: cls }: ParamGroupProps) {
  const prefix = namePrefix ?? title;
  const switches = specs.filter((s) => controlFor(s) !== 'knob');
  const knobs = specs.filter((s) => controlFor(s) === 'knob');
  const commit = (id: string) => (v: number) => {
    onInput(id, v);
    onCommit(id, v);
  };
  return (
    <Panel title={title} tone={tone} dense class={`ag-pg ag-pg--${size} ${cls ?? ''}`}>
      {switches.length > 0 && (
        <div class="ag-pg__switches">
          {switches.map((s) => {
            const v = paramValue(s, values);
            const kind = controlFor(s);
            const name = controlName(prefix, s.label);
            if (kind === 'toggle') {
              return <Toggle key={s.id} size="sm" label={s.label} ariaLabel={name} title={s.hint} checked={v >= 0.5} onChange={(on) => commit(s.id)(on ? 1 : 0)} />;
            }
            const options = (s.options ?? []).map((label, i) => ({ value: i, label }));
            if (kind === 'segmented') {
              return <Segmented key={s.id} size="sm" caption label={s.label} ariaLabel={name} options={options} value={Math.round(v)} onChange={commit(s.id)} />;
            }
            return <Select key={s.id} size="sm" label={s.label} ariaLabel={name} options={options} value={Math.round(v)} onChange={commit(s.id)} />;
          })}
        </div>
      )}
      {knobs.length > 0 && (
        <div class="ag-pg__knobs">
          {knobs.map((s) => {
            const knob = (describedBy?: string) => (
              <Knob
                spec={s}
                value={paramValue(s, values)}
                size={size}
                ariaLabel={controlName(prefix, s.label)}
                describedBy={describedBy}
                onInput={(v) => onInput(s.id, v)}
                onCommit={(v) => onCommit(s.id, v)}
              />
            );
            return (
              <div class="ag-pg__cell" key={s.id}>
                {s.hint ? <Tooltip text={s.hint}>{(id) => knob(id)}</Tooltip> : knob()}
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}
