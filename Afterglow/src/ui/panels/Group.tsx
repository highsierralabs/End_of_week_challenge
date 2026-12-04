// Group: one titled panel of controls drawn from a slice of a ParamSpec table, the building block
// of every panel here. Switches (toggles, segmented, selects) sit in a row on top, knobs below on
// a grid whose column count keeps rows balanced, and a small drawing (envelope, filter curve,
// waveform) sits above them when the group has one. On a phone a group can fold to its title.
//
// Before changing it: the kit's ParamGroup does the same job but has no slot for a drawing and
// wraps knobs by flex, which leaves one knob alone on a phone; this component reuses the kit's
// controls and naming rules and only differs in layout. Values shown while a control moves come
// from useLiveValues, so the drawing follows the knob before the song does.

import { type ComponentChildren } from 'preact';
import { useId } from 'preact/hooks';
import { type ParamSpec, paramValue } from '../../contracts';
import { Icon, Knob, type KnobSize, Segmented, Select, Toggle, Tooltip, controlFor, controlName } from '../kit';
import { Display } from './Displays';
import { balancedColumns, displayFor } from './helpers';
import { useLiveValues } from './hooks';

export interface GroupProps {
  title: string;
  specs: readonly ParamSpec[];
  /** Stored values by id; a missing id is the default. */
  values: Readonly<Record<string, number>>;
  /** Every move of a control: the sound-only fast path. */
  onInput: (id: string, value: number) => void;
  /** Once per gesture: one undo step. */
  onCommit: (id: string, value: number) => void;
  /** At most this many knobs in a row; rows are balanced below it. */
  maxCols: number;
  /** Prefix of accessible names (default: the title). */
  namePrefix?: string;
  size?: KnobSize;
  /** Draw the group's live display when it has one (default true). */
  display?: boolean;
  /** Fold to the title on a phone. */
  collapsible?: boolean;
  open?: boolean;
  onToggle?: () => void;
  /** Ids drawn dimmed: they do nothing in the current setting (an FM operator's fixed pitch). */
  inactive?: readonly string[];
  /** Extra content between the switches and the knobs (the FM routing diagram). */
  children?: ComponentChildren;
  class?: string;
}

/** Enums of up to four short options read best side by side; the oscillator waves fit. */
function controlOf(spec: ParamSpec) {
  if (spec.curve === 'enum') {
    const o = spec.options ?? [];
    if (o.length > 0 && o.length <= 4 && o.reduce((n, s) => n + s.length, 0) <= 24) return 'segmented';
  }
  return controlFor(spec);
}

/** "Pump" + "Pump time" is "Pump time", not "Pump pump time". */
export function nameFor(prefix: string, label: string): string {
  return label.toLowerCase().startsWith(prefix.toLowerCase()) ? label : controlName(prefix, label);
}

export function Group(props: GroupProps) {
  const { title, specs, values, onInput, onCommit, maxCols, size = 'md', collapsible = false, open = true } = props;
  const id = useId();
  const live = useLiveValues();
  const prefix = props.namePrefix ?? title;
  const shown: Record<string, number> = { ...values };
  for (const s of specs) shown[s.id] = live.value(s.id, paramValue(s, values));

  const switches = specs.filter((s) => controlOf(s) !== 'knob');
  const knobs = specs.filter((s) => controlOf(s) === 'knob');
  const display = props.display === false ? null : displayFor(specs);
  const cols = balancedColumns(knobs.length, maxCols);
  const inactive = new Set(props.inactive ?? []);
  const commitNow = (sid: string) => (v: number) => {
    onInput(sid, v);
    onCommit(sid, v);
  };
  const isOpen = !collapsible || open;

  const head = collapsible ? (
    <button type="button" class="agp-group__fold" aria-expanded={isOpen} aria-controls={`${id}-body`} onClick={props.onToggle}>
      <span class="agp-group__title">{title}</span>
      <Icon name={isOpen ? 'chevronUp' : 'chevronDown'} size={16} />
    </button>
  ) : (
    <span class="agp-group__title">{title}</span>
  );

  return (
    <section class={`agp-group ${size === 'lg' ? 'agp-group--lg' : ''} ${isOpen ? '' : 'agp-group--closed'} ${props.class ?? ''}`} aria-labelledby={`${id}-title`}>
      <h3 class={`agp-group__head ${collapsible ? 'agp-group__head--fold' : ''}`} id={`${id}-title`}>{head}</h3>
      {isOpen && (
        <div class="agp-group__body" id={`${id}-body`}>
          {display && <Display display={display} specs={specs} values={shown} title={title} class="agp-group__scope" />}
          {switches.length > 0 && (
            <div class="agp-group__switches">
              {switches.map((s) => {
                const v = shown[s.id] ?? s.def;
                const kind = controlOf(s);
                const name = nameFor(prefix, s.label);
                if (kind === 'toggle') {
                  return <Toggle key={s.id} size="sm" label={s.label} ariaLabel={name} title={s.hint} checked={v >= 0.5} onChange={(on) => commitNow(s.id)(on ? 1 : 0)} />;
                }
                const options = (s.options ?? []).map((label, i) => ({ value: i, label }));
                if (kind === 'segmented') {
                  return <Segmented key={s.id} size="sm" caption label={s.label} ariaLabel={name} options={options} value={Math.round(v)} onChange={commitNow(s.id)} />;
                }
                return <Select key={s.id} size="sm" label={s.label} ariaLabel={name} options={options} value={Math.round(v)} onChange={commitNow(s.id)} />;
              })}
            </div>
          )}
          {props.children}
          {knobs.length > 0 && (
            <div class="agp-group__knobs" style={{ '--cols': cols }}>
              {knobs.map((s) => {
                const stored = paramValue(s, values);
                const knob = (describedBy?: string) => (
                  <Knob
                    spec={s}
                    value={live.value(s.id, stored)}
                    size={size}
                    ariaLabel={nameFor(prefix, s.label)}
                    describedBy={describedBy}
                    onInput={(v) => {
                      live.input(s.id, v, stored);
                      onInput(s.id, v);
                    }}
                    onCommit={(v) => {
                      onCommit(s.id, v);
                      live.clear(s.id);
                    }}
                  />
                );
                return (
                  <div class={`agp-group__cell ${inactive.has(s.id) ? 'agp-group__cell--idle' : ''}`} key={s.id}>
                    {s.hint ? <Tooltip text={s.hint}>{(tid) => knob(tid)}</Tooltip> : knob()}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
