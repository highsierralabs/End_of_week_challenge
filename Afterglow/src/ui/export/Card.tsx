// The frame every part of the export dialog sits in (a titled card with an icon, a format line
// and a polite status line), and the range picker the sound and video cards share.
//
// Before changing: the status line is a live region; put only short sentences in it, and only
// when something changed, or screen readers repeat themselves.

import { type ComponentChildren, type RefObject } from 'preact';
import { useEffect, useId, useRef } from 'preact/hooks';
import { type Song } from '../../contracts';
import { Icon, type IconName, Segmented, Stepper, type Tone, toneStyle } from '../kit';
import { type ExportRange, clampLoops } from './format';

export interface CardProps {
  id: string;
  icon: IconName;
  title: string;
  /** The format, short: "WAV, 48 kHz, 16-bit stereo". */
  spec?: string;
  tone?: Tone;
  /** One short sentence or two under the title. */
  lead?: ComponentChildren;
  children?: ComponentChildren;
  /** The live status line at the bottom. */
  status?: ComponentChildren;
  statusTone?: Tone;
  class?: string;
  /** The card's root element, for useKeepFocus. */
  rootRef?: RefObject<HTMLElement | null>;
}

export function Card({ id, icon, title, spec, tone, lead, children, status, statusTone, class: cls, rootRef }: CardProps) {
  const headId = useId();
  return (
    <section ref={rootRef} id={id} class={`ag-xcard ${cls ?? ''}`} style={toneStyle(tone)} aria-labelledby={headId}>
      <header class="ag-xcard__head">
        <span class="ag-xcard__icon" aria-hidden="true"><Icon name={icon} size={18} /></span>
        <h3 class="ag-xcard__title" id={headId}>{title}</h3>
        {spec && <span class="ag-xcard__spec">{spec}</span>}
      </header>
      {lead !== undefined && <p class="ag-xcard__lead">{lead}</p>}
      <div class="ag-xcard__body">{children}</div>
      <p class={`ag-xcard__status${statusTone ? ' ag-xcard__status--tone' : ''}`} role="status" aria-live="polite" style={toneStyle(statusTone)}>
        {status}
      </p>
    </section>
  );
}

export interface RangePickerProps {
  song: Song;
  /** Index of the section the studio has selected. */
  section: number;
  value: ExportRange;
  onChange: (range: ExportRange) => void;
  disabled?: boolean;
  /** Prefix for the accessible names: "Sound" or "Video". */
  name: string;
}

export function RangePicker({ song, section, value, onChange, disabled, name }: RangePickerProps) {
  const sectionName = song.sections[section]?.name ?? 'Section';
  const loops = value.kind === 'section' ? value.loops : 2;
  return (
    <div class="ag-xrange">
      <Segmented
        label="Length"
        caption
        ariaLabel={`${name} length`}
        options={[
          { value: 'song', label: 'Whole song' },
          { value: 'section', label: `${sectionName}, looped` },
        ]}
        value={value.kind}
        disabled={disabled}
        onChange={(v) => onChange(v === 'song' ? { kind: 'song' } : { kind: 'section', section, loops })}
      />
      {value.kind === 'section' && (
        <Stepper
          label={`Times through ${sectionName}`}
          value={loops}
          min={1}
          max={16}
          step={1}
          unit="x"
          disabled={disabled}
          onChange={(v) => onChange({ kind: 'section', section, loops: clampLoops(v) })}
        />
      )}
    </div>
  );
}

/**
 * Keep the keyboard inside a card while its work changes what is shown: when the button that was
 * pressed is replaced (Download becomes Cancel, Record becomes Stop and save), focus would fall to
 * the page and Escape would no longer reach the dialog. `key` changes with each such swap.
 */
export function useKeepFocus(key: string) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const root = ref.current;
    const active = document.activeElement;
    if (!root || (active && active !== document.body && active.isConnected)) return;
    const target = root.querySelector<HTMLElement>('.ag-xwork button, .ag-xcard__actions button');
    target?.focus();
  }, [key]);
  return ref;
}
