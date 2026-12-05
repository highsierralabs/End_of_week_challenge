// The sound's controls (plan T28): the switch, the volume, the two layers, and what is being
// heard, with the pitch shift in words. `SoundControls` is the sound panel's content and is meant
// to sit in the wave panel too (plan T27 asked for the switch and the shift's read-out);
// `SoundButton` is the one-press switch for the shell's top bar (plan T14 left its place empty).
//
// The one thing to know before changing anything: pressing a switch on is the gesture that may
// start the AudioContext, so `setOn(true)` is called directly in the handler, never after an
// await. Every number shown here is also captioned when it changes (captions.ts).
import { type AppServices } from '../contracts/ui';
import { Button, DataList, DataRow, IconButton, PanelSection, Slider, Toggle, useReadable } from '../ui/kit/index';
import { gainWords, shiftPhrase } from './captions';
import { soundFor, type SoundView } from './controller';
import './sound.css';

/** The note the panel's link opens. */
export const SOUND_NOTE_ID = 'sound-what-you-hear';

function statusLine(v: SoundView): string {
  switch (v.state) {
    case 'off':
      return 'Off';
    case 'ready':
      return 'On: starts with your next click or key';
    case 'starting':
      return 'Starting';
    case 'unavailable':
      return 'Not available in this browser';
    case 'on':
      break;
  }
  const s = v.status;
  if (!s || s.state === 'idle') return 'On: no wave in this scene yet';
  if (s.state === 'paused') return 'On: silent while the simulation is paused';
  if (s.state === 'waiting') return 'On: waiting for the wave to catch up';
  return 'On';
}

function hz(f: number): string {
  if (!(f > 0)) return '';
  if (f >= 0.1) return `about ${f < 10 ? f.toFixed(1) : Math.round(f).toLocaleString('en-US')} Hz`;
  return `about ${f.toExponential(1)} Hz`;
}

export function SoundControls({ app }: { readonly app: AppServices }) {
  const sound = soundFor(app);
  const v = useReadable(sound.view);
  const playing = v.state === 'on' && v.status?.state === 'playing';
  const on = v.state === 'on' || v.state === 'starting' || v.state === 'ready';
  const s = v.status;
  return (
    <div class="au-panel">
      <Toggle checked={on} disabled={v.state === 'unavailable'} label="Sound" hint={statusLine(v)} onChange={(on) => sound.setOn(on)} />
      {v.reason && <p class="au-reason">{v.reason}</p>}
      <Slider label="Volume" min={0} max={1} value={v.volume} digits={2} valueText={(x) => `${Math.round(x * 100)} percent`} disabled={v.muted} onChange={(x) => sound.setVolume(x)} />
      <Toggle checked={v.chirp} label="Chirp" hint="The gravitational-wave signal of this scene, made audible" onChange={(on) => sound.setLayers({ chirp: on })} />
      <Toggle checked={v.ambient} label="Ambient bed" hint="Illustration: a quiet texture that follows the scene" onChange={(on) => sound.setLayers({ ambient: on })} />
      <PanelSection title="Heard now">
        <DataList label="What the chirp plays">
          <DataRow label="Pitch" value={playing && s && s.heardHz > 0 ? shiftPhrase(s.shift, v.warp) : 'none'} />
          <DataRow label="Frequency heard" value={playing && s ? hz(s.outHz) : 'none'} />
          <DataRow label="The wave's own" value={playing && s && v.warp > 0 ? hz(s.heardHz / v.warp) : 'none'} note="true frequency" />
          <DataRow label="Made louder" value={playing && s && s.gain > 0 ? gainWords(s.gain) : 'none'} note="the strain, before your volume" />
        </DataList>
      </PanelSection>
      <p class="au-note">
        Space is silent. What you hear is the wave a detector far away would record, turned into air pressure, as the published recordings of real mergers are. When it is too low or too high to hear, it is moved by whole octaves, and the number above says by how many.
      </p>
      <div>
        <Button variant="quiet" icon="notes" onClick={() => app.openNote(SOUND_NOTE_ID)}>About the sound</Button>
      </div>
    </div>
  );
}

/** One press: sound on or off. For the shell's top bar. */
export function SoundButton({ app }: { readonly app: AppServices }) {
  const sound = soundFor(app);
  const v = useReadable(sound.view);
  const on = v.state === 'on' || v.state === 'starting' || v.state === 'ready';
  return <IconButton icon={on ? 'sound' : 'mute'} label={on ? 'Sound is on: turn it off' : 'Sound is off: turn it on'} pressed={on} disabled={v.state === 'unavailable'} onClick={() => sound.setOn(!on)} />;
}
