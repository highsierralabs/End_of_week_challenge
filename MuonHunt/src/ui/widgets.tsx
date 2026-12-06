// Small building blocks: icons, buttons, segmented controls, sliders, switches, stars.
import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useId, useState } from 'preact/hooks';

const PATHS: Record<string, string> = {
  back: 'M15 5l-7 7 7 7',
  next: 'M5 12h14M13 6l6 6-6 6',
  close: 'M6 6l12 12M18 6L6 18',
  help: 'M9.2 9a2.9 2.9 0 115 2c-.9.9-2.2 1.4-2.2 3M12 17.6v.1M12 2.5a9.5 9.5 0 100 19 9.5 9.5 0 000-19z',
  sound: 'M4 9.5h3.5L12 5.5v13l-4.5-4H4zM16 9a4.2 4.2 0 010 6M18.600 6.500a8 8 0 010 11',
  muted: 'M4 9.5h3.5L12 5.5v13l-4.500-4H4zM16 9.500l5 5M21 9.500l-5 5',
  expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  target: 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 9.500a2.500 2.500 0 100 5 2.500 2.500 0 000-5zM12 1.500v4M12 18.500v4M1.500 12h4M18.500 12h4',
  nothing: 'M12 3.500a8.500 8.500 0 100 17 8.500 8.500 0 000-17zM6 18L18 6',
  pick: 'M5 4.5c7 .2 14.3 7.5 14.5 14.5M15.4 8.6L4 20M13.6 6.8l3.6 3.6',
  plus: 'M12 5v14M5 12h14',
  trash: 'M5 7h14M10 7V4.500h4V7M7 7l1 13h8l1-13M10.500 10.500v6M13.500 10.500v6',
  play: 'M8 5.500v13l10.500-6.500z',
  stop: 'M7 7h10v10H7z',
  reset: 'M5 12a7 7 0 107-7 7.600 7.600 0 00-5.200 2.200L5 9M5 4.500V9h4.500',
  link: 'M10 14a4 4 0 005.700 0l3-3a4 4 0 00-5.700-5.700l-1 1M14 10a4 4 0 00-5.700 0l-3 3a4 4 0 005.700 5.700l1-1',
  dice: 'M5 4h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V5a1 1 0 011-1zM8.500 8.500v.1M15.500 8.500v.1M12 12v.1M8.500 15.500v.1M15.500 15.500v.1',
  eye: 'M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 9a3 3 0 100 6 3 3 0 000-6z',
  lamp: 'M9 18h6M10 21h4M12 3a6 6 0 00-3.500 10.900c.6.5 1 1.200 1 2.100h5c0-.9.4-1.600 1-2.100A6 6 0 0012 3z',
  scope: 'M4 8h16M4 16h16M7 8l2 8M17 8l-2 8M12 3v3M12 18v3',
  book: 'M12 6c-2-1.500-5-1.800-8-1v13c3-.8 6-.5 8 1 2-1.500 5-1.800 8-1V5c-3-.8-6-.5-8 1zM12 6v13',
  image: 'M4 5h16v14H4zM4 15l4.500-4.500 4 4 3-3L20 16',
  download: 'M12 4v11M7.500 10.500L12 15l4.500-4.500M5 20h14',
};

export function Icon({ name, size = 18 }: { name: string; size?: number }): JSX.Element {
  const solid = name === 'play' || name === 'stop';
  return (
    <svg class="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false"
      fill={solid ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="1.7"
      stroke-linecap="round" stroke-linejoin="round">
      <path d={PATHS[name] ?? ''} />
    </svg>
  );
}

export function IconButton(props: {
  icon: string; label: string; onClick: () => void; pressed?: boolean; class?: string; title?: string; disabled?: boolean;
}): JSX.Element {
  return (
    <button type="button" class={`icon-btn ${props.class ?? ''}`} aria-label={props.label} title={props.title ?? props.label}
      aria-pressed={props.pressed} disabled={props.disabled} onClick={props.onClick}>
      <Icon name={props.icon} />
    </button>
  );
}

export interface Option<T> { value: T; label: ComponentChildren; title?: string; disabled?: boolean }

export function Segmented<T extends string>(props: {
  label: string;
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
  class?: string;
}): JSX.Element {
  return (
    <div class={`segmented ${props.class ?? ''}`} role="group" aria-label={props.label}>
      {props.options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === props.value} title={o.title}
          disabled={o.disabled} onClick={() => props.onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

const decimalsOf = (step: number): number => (String(step).split('.')[1] ?? '').length;

/** A labelled range input. `live` reports every movement; otherwise only the released value, for
 *  changes that throw counts away. The label names the input (not the number beside it), and the
 *  value is spoken in words ("2.6 m east"). Arrow keys take `keyStep`, Shift takes the fine `step`,
 *  so a keyboard visitor is not made to press a key a hundred times. */
export function Slider(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
  onValue: (value: number) => void;
  live?: boolean;
  disabled?: boolean;
  /** what a plain arrow key moves it by (default: `step`) */
  keyStep?: number;
}): JSX.Element {
  const id = useId();
  const [shown, setShown] = useState(props.value);
  useEffect(() => setShown(props.value), [props.value]);
  const text = props.format(shown);
  const coarse = props.keyStep ?? props.step;

  const onKeyDown = (e: KeyboardEvent): void => {
    if (coarse === props.step || e.ctrlKey || e.metaKey || e.altKey) return;
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const moved = shown + dir * (e.shiftKey ? props.step : coarse);
    const next = Number(Math.min(props.max, Math.max(props.min, moved)).toFixed(decimalsOf(props.step)));
    setShown(next);
    props.onValue(next);
  };

  return (
    <div class="slider">
      <div class="slider-top">
        <label class="slider-name" id={`${id}-name`} for={id}>{props.label}</label>
        <output class="slider-value" for={id} aria-hidden="true">{text}</output>
      </div>
      <input id={id} type="range" min={props.min} max={props.max} step={props.step} value={shown} disabled={props.disabled}
        aria-labelledby={`${id}-name`} aria-valuetext={text}
        onKeyDown={onKeyDown}
        onInput={(e) => {
          const v = Number(e.currentTarget.value);
          setShown(v);
          if (props.live) props.onValue(v);
        }}
        onChange={(e) => props.onValue(Number(e.currentTarget.value))} />
    </div>
  );
}

export function Switch(props: { label: string; checked: boolean; onChange: (on: boolean) => void; hint?: string; disabled?: boolean }): JSX.Element {
  return (
    <label class="switch">
      <input type="checkbox" role="switch" checked={props.checked} disabled={props.disabled}
        onChange={(e) => props.onChange(e.currentTarget.checked)} />
      <span class="switch-track" aria-hidden="true" />
      <span class="switch-text">
        <span>{props.label}</span>
        {props.hint ? <small>{props.hint}</small> : null}
      </span>
    </label>
  );
}

const STAR = 'M12 2.600l2.700 5.900 6.400.7-4.800 4.300 1.300 6.300L12 16.600l-5.600 3.200 1.300-6.300L2.900 9.200l6.400-.7z';

export function Stars({ count, size = 16, label }: { count: number; size?: number; label?: string }): JSX.Element {
  return (
    <span class="stars" role="img" aria-label={label ?? `${count} of 3 stars`}>
      {[0, 1, 2].map((i) => (
        <svg key={i} width={size} height={size} viewBox="0 0 24 24" class={i < count ? 'star on' : 'star'} aria-hidden="true">
          <path d={STAR} />
        </svg>
      ))}
    </span>
  );
}

/** A heading with a brass rule. */
export function Section(props: { title: string; aside?: ComponentChildren; children: ComponentChildren; class?: string }): JSX.Element {
  return (
    <section class={`section ${props.class ?? ''}`}>
      <header class="section-head">
        <h2>{props.title}</h2>
        {props.aside ? <div class="section-aside">{props.aside}</div> : null}
      </header>
      {props.children}
    </section>
  );
}
