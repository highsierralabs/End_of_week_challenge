// MixerPanel: the console (architecture section 7, plan T16). One strip per track in its role
// colour (sends, low cut, pan, level fader with its meter, mute and solo) and a master strip
// (stereo meter, gain reduction, pump, master gain). Wide, the strips stand side by side as one
// console; on a phone each track is a row with a horizontal fader under the thumb, mute and solo
// beside its name, and its knobs behind a "more" button.
//
// Before changing it: meters are Signals written from host.onFrame and applied by the kit's
// Meter (or the bars here) straight to transforms, so 47 frames a second never re-render a
// strip. Strip values use the "mix.*" fast path while moving and one setMix edit on release.
// Wide, only the track strips scroll sideways; the master strip stays outside that scroller so it
// is never cut off at the panel's right edge.

import { type Signal, batch, signal } from '@preact/signals';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { MAX_TRACKS, MIX_PARAMS, type ParamSpec, type Song, type Track, paramValue } from '../../contracts';
import { REGISTRY } from '../../dsp/registry';
import { setFx, setMix } from '../../state';
import { Fader, IconButton, Knob, Meter, Toggle } from '../kit';
import { mixPatch, mixValue, reductionNorm } from './helpers';
import { useLiveValues, useWidth, windowWidth } from './hooks';
import { type AppLike, type PanelProps } from './types';
import './panels.css';

/** Below this width the mixer is a list of rows. */
export const MIXER_NARROW = 640;

const spec = (id: string): ParamSpec => MIX_PARAMS.find((p) => p.id === id)!;
const GAIN = spec('mix.gain');
const KNOBS = ['mix.chorus', 'mix.delay', 'mix.reverb', 'mix.duck', 'mix.lowCut', 'mix.pan'].map(spec);
const MASTER_GAIN = REGISTRY.fx.params.find((p) => p.id === 'master.gain');

interface Meters {
  peaks: Signal<number>[];
  left: Signal<number>;
  right: Signal<number>;
  reduction: Signal<number>;
  pump: Signal<number>;
}

export function MixerPanel({ app }: PanelProps) {
  const { store, host } = app;
  const song = store.song.value;
  const root = useRef<HTMLElement>(null);
  const width = useWidth(root, windowWidth());
  const narrow = width < MIXER_NARROW;
  const meters = useMemo<Meters>(() => ({
    peaks: Array.from({ length: MAX_TRACKS }, () => signal(0)),
    left: signal(0),
    right: signal(0),
    reduction: signal(0),
    pump: signal(0),
  }), []);
  useEffect(() => host.onFrame((f) => {
    batch(() => {
      meters.peaks.forEach((s, i) => (s.value = f.peaks[i] ?? 0));
      meters.left.value = f.master[0];
      meters.right.value = f.master[1];
      meters.reduction.value = reductionNorm(f.reduction);
      meters.pump.value = Math.max(0, Math.min(1, 1 - f.duck));
    });
  }), [host, meters]);
  const [expanded, setExpanded] = useState<string | null>(null);

  return (
    <section ref={root} class={`agp-mixer ${narrow ? 'agp-mixer--list' : ''}`} aria-label="Mixer">
      {/* The master strip sits outside the scrolling track strips, so it is always whole at the
          right edge however many tracks there are (QA, 1440x900: it was cut off past the scroll). */}
      <div class="agp-mixer__desk">
        <div class="agp-mixer__scroll">
          <div class="agp-mixer__tracks">
            {song.tracks.map((t, i) => (
              <Strip
                key={t.id}
                app={app}
                track={t}
                meter={meters.peaks[i]!}
                narrow={narrow}
                width={width}
                expanded={expanded === t.id}
                onExpand={() => setExpanded((e) => (e === t.id ? null : t.id))}
              />
            ))}
          </div>
        </div>
        <Master app={app} song={song} meters={meters} narrow={narrow} width={width} />
      </div>
    </section>
  );
}

function Strip({ app, track, meter, narrow, width, expanded, onExpand }: { app: AppLike; track: Track; meter: Signal<number>; narrow: boolean; width: number; expanded: boolean; onExpand: () => void }) {
  const { store } = app;
  const live = useLiveValues();
  const name = track.name;
  const stored = (id: string) => mixValue(track.mix, id);
  const value = (id: string) => live.value(id, stored(id));
  const input = (id: string) => (v: number) => {
    live.input(id, v, stored(id));
    store.nudgeParam(track.id, id, v);
  };
  const commit = (id: string, label: string) => (v: number) => {
    store.edit(`${name} ${label.toLowerCase()}`, (s) => setMix(s, track.id, mixPatch(id, v)));
    live.clear(id);
  };
  const flip = (id: 'mix.mute' | 'mix.solo', on: boolean) => {
    store.nudgeParam(track.id, id, on ? 1 : 0);
    store.edit(`${on ? '' : 'Un'}${id === 'mix.mute' ? 'mute' : 'solo'} ${name}`.replace(/^./, (c) => c.toUpperCase()), (s) => setMix(s, track.id, mixPatch(id, on ? 1 : 0)));
  };
  const knob = (s: ParamSpec) => (
    <Knob
      key={s.id}
      spec={s}
      size="sm"
      value={value(s.id)}
      label={s.id === 'mix.lowCut' ? 'Low cut' : s.label}
      ariaLabel={`${name} ${s.group === 'Sends' && s.id !== 'mix.duck' ? `${s.label.toLowerCase()} send` : s.label.toLowerCase()}`}
      onInput={input(s.id)}
      onCommit={commit(s.id, s.label)}
    />
  );
  const muteSolo = (
    <div class="agp-strip__ms">
      <Toggle size="sm" led={false} label="M" ariaLabel={`Mute ${name}`} tone="warn" checked={track.mix.mute} onChange={(on) => flip('mix.mute', on)} />
      <Toggle size="sm" led={false} label="S" ariaLabel={`Solo ${name}`} tone="ok" checked={track.mix.solo} onChange={(on) => flip('mix.solo', on)} />
    </div>
  );
  const fader = (
    <Fader
      spec={GAIN}
      value={value('mix.gain')}
      orientation={narrow ? 'horizontal' : 'vertical'}
      length={narrow ? Math.max(120, width - 128) : 150}
      meter={meter}
      label=""
      ariaLabel={`${name} level`}
      onInput={input('mix.gain')}
      onCommit={commit('mix.gain', 'level')}
    />
  );

  if (narrow) {
    return (
      <div class="agp-row" data-role={track.role} role="group" aria-label={`${name} strip`}>
        <div class="agp-row__top">
          <span class="agp-strip__name">{name}</span>
          {muteSolo}
          <IconButton icon="sliders" size="sm" variant={expanded ? 'lit' : 'ghost'} label={`${name} sends and pan`} aria-expanded={expanded} onClick={onExpand} />
        </div>
        {fader}
        {expanded && <div class="agp-row__knobs">{KNOBS.map(knob)}</div>}
      </div>
    );
  }
  return (
    <div class="agp-strip" data-role={track.role} role="group" aria-label={`${name} strip`}>
      <span class="agp-strip__name" title={name}>{name}</span>
      <div class="agp-strip__sends">{KNOBS.slice(0, 4).map(knob)}</div>
      <div class="agp-strip__sends">{KNOBS.slice(4).map(knob)}</div>
      {fader}
      {muteSolo}
    </div>
  );
}

/** A bar that grows with a 0..1 signal, written as a transform. */
function Bar({ level, label, class: cls }: { level: Signal<number>; label: string; class?: string }) {
  const fill = useRef<HTMLSpanElement>(null);
  useEffect(() => level.subscribe((v) => {
    if (fill.current) fill.current.style.transform = `scaleY(${Math.max(0, Math.min(1, v))})`;
  }), [level]);
  return (
    <span class={`agp-bar ${cls ?? ''}`} role="img" aria-label={label}>
      <span class="agp-bar__fill" ref={fill} />
    </span>
  );
}

function Master({ app, song, meters, narrow, width }: { app: AppLike; song: Song; meters: Meters; narrow: boolean; width: number }) {
  const { store } = app;
  const live = useLiveValues();
  if (!MASTER_GAIN) return null;
  const stored = paramValue(MASTER_GAIN, song.fx);
  const fader = (
    <Fader
      spec={MASTER_GAIN}
      value={live.value('g', stored)}
      orientation={narrow ? 'horizontal' : 'vertical'}
      length={narrow ? Math.max(120, width - 128) : 150}
      label=""
      ariaLabel="Master gain"
      onInput={(v) => {
        live.input('g', v, stored);
        store.nudgeParam('fx', MASTER_GAIN.id, v);
      }}
      onCommit={(v) => {
        store.edit('Master gain', (s) => setFx(s, MASTER_GAIN.id, v));
        live.clear('g');
      }}
    />
  );
  const meterSet = (
    <div class="agp-master__meters">
      <Meter level={meters.left} peakHold orientation={narrow ? 'horizontal' : 'vertical'} label="Master left level" />
      <Meter level={meters.right} peakHold orientation={narrow ? 'horizontal' : 'vertical'} label="Master right level" />
    </div>
  );
  const bars = (
    <div class="agp-master__bars">
      <span class="agp-master__cap" aria-hidden="true">GR</span>
      <Bar level={meters.reduction} label="Master gain reduction" class="agp-bar--gr" />
      <span class="agp-master__cap" aria-hidden="true">Pump</span>
      <Bar level={meters.pump} label="Pump" class="agp-bar--pump" />
    </div>
  );
  if (narrow) {
    return (
      <div class="agp-row agp-row--master" role="group" aria-label="Master strip">
        <div class="agp-row__top">
          <span class="agp-strip__name">Master</span>
          {bars}
        </div>
        {meterSet}
        {fader}
      </div>
    );
  }
  return (
    <div class="agp-strip agp-strip--master" role="group" aria-label="Master strip">
      <span class="agp-strip__name">Master</span>
      {bars}
      <div class="agp-master__main">
        {meterSet}
        {fader}
      </div>
      <div class="agp-strip__ms agp-strip__ms--spacer" aria-hidden="true" />
    </div>
  );
}
