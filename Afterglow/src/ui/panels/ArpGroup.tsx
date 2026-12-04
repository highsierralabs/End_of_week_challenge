// ArpGroup: the arpeggiator of a synth track (Track.arp): on or off, mode, rate, octaves, gate.
// It edits through setArp, as one undo step per gesture; the arpeggiator is part of the song,
// not an instrument parameter, so there is no sound-only fast path while the gate knob turns.
//
// Before changing it: rates are the ticks of ARP_RATES, shown by their note names; the gate is
// stored 0..1 and shown as a percent of a step.

import { type ArpSettings, type ArpMode } from '../../contracts';
import { Icon, Knob, Segmented, Select, Toggle } from '../kit';
import { ARP_GATE_SPEC, ARP_MODE_OPTIONS, ARP_RATE_OPTIONS } from './helpers';
import { useLiveValues } from './hooks';

export interface ArpGroupProps {
  arp: ArpSettings;
  onChange: (fields: Partial<ArpSettings>, label: string) => void;
  collapsible?: boolean;
  open?: boolean;
  onToggle?: () => void;
}

const OCTAVES = [1, 2, 3, 4].map((n) => ({ value: n, label: String(n) }));

export function ArpGroup({ arp, onChange, collapsible = false, open = true, onToggle }: ArpGroupProps) {
  const live = useLiveValues();
  const gate = arp.gate * 100;
  const isOpen = !collapsible || open;
  const title = 'Arpeggiator';
  return (
    <section class={`agp-group agp-arp ${isOpen ? '' : 'agp-group--closed'}`} aria-label={title}>
      <h3 class={`agp-group__head ${collapsible ? 'agp-group__head--fold' : ''}`}>
        {collapsible ? (
          <button type="button" class="agp-group__fold" aria-expanded={isOpen} onClick={onToggle}>
            <span class="agp-group__title">{title}</span>
            {arp.on && <span class="agp-group__badge">On</span>}
            <Icon name={isOpen ? 'chevronUp' : 'chevronDown'} size={16} />
          </button>
        ) : (
          <span class="agp-group__title">{title}</span>
        )}
      </h3>
      {isOpen && (
        <div class="agp-group__body">
          <div class="agp-group__switches">
            <Toggle size="sm" label="On" ariaLabel="Arpeggiator on" title="Turn held notes into a run." checked={arp.on} onChange={(on) => onChange({ on }, on ? 'Arpeggiator on' : 'Arpeggiator off')} />
            <Select<ArpMode> size="sm" label="Mode" ariaLabel="Arpeggiator mode" options={ARP_MODE_OPTIONS} value={arp.mode} onChange={(mode) => onChange({ mode }, 'Arpeggiator mode')} />
            <Segmented size="sm" caption label="Octaves" ariaLabel="Arpeggiator octaves" options={OCTAVES} value={arp.octaves} onChange={(octaves) => onChange({ octaves }, 'Arpeggiator octaves')} />
          </div>
          <div class="agp-arp__row">
            <Segmented size="sm" caption label="Rate" ariaLabel="Arpeggiator rate" options={ARP_RATE_OPTIONS} value={arp.rate} onChange={(rate) => onChange({ rate }, 'Arpeggiator rate')} />
            <div class="agp-group__cell">
              <Knob
                spec={ARP_GATE_SPEC}
                value={live.value('gate', gate)}
                ariaLabel="Arpeggiator gate"
                onInput={(v) => live.input('gate', v, gate)}
                onCommit={(v) => {
                  onChange({ gate: v / 100 }, 'Arpeggiator gate');
                  live.clear('gate');
                }}
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
