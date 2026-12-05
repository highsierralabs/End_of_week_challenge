// The shell's three dialogs (plan T14): settings, the help sheet with every shortcut, and the
// share link shown for copying by hand when the clipboard refuses.
//
// The one thing to know before changing anything: settings live in three places, and each
// control here writes to the one that owns its value. The quality tier and the units are the
// store's (they are remembered and travel with nothing). Bloom, true colour, the disk's
// pattern and the exposure trim are view settings of the SCENE: they are saved in its file and
// its link, so a shared scene looks as its maker left it. Reduced motion and the debug display
// are the shell's own.
import { type QualityTier } from '../../contracts/render';
import { UNITS, type Dimension } from '../../contracts/units';
import { type ShellContext } from '../../app/context';
import { APP_KEYS } from '../../app/keys';
import { CAMERA_KEYS } from '../../camera/index';
import { AUTO_UNIT, RG_UNIT, type TierChoice } from '../../state/index';
import { Button, Toggle } from '../kit/Button';
import { Select, type ChoiceOption } from '../kit/Choice';
import { Dialog } from '../kit/Dialog';
import { PanelSection } from '../kit/Panel';
import { Slider } from '../kit/Slider';
import { toast } from '../kit/Toast';
import { useReadable } from '../kit/util';

const TIER_NAMES: Readonly<Record<QualityTier, string>> = { phone: 'Phone', laptop: 'Laptop', desktop: 'Desktop', ultra: 'Ultra' };

const DIMENSIONS: readonly { readonly id: Dimension; readonly label: string }[] = [
  { id: 'length', label: 'Lengths' },
  { id: 'time', label: 'Times' },
  { id: 'mass', label: 'Masses' },
  { id: 'speed', label: 'Speeds' },
];

function unitOptions(dimension: Dimension): ChoiceOption<string>[] {
  const out: ChoiceOption<string>[] = [{ value: AUTO_UNIT, label: 'Automatic' }];
  if (dimension === 'length') out.push({ value: RG_UNIT, label: 'Gravitational radii' });
  for (const u of UNITS) if (u.dimension === dimension) out.push({ value: u.id, label: u.label });
  return out;
}

const stopsText = (stops: number): string => (Math.abs(stops) < 0.005 ? 'No change' : `${stops > 0 ? '+' : '-'}${Math.abs(stops).toFixed(1)} stops`);

function Settings({ shell }: { readonly shell: ShellContext }) {
  const { store } = shell;
  const choice = useReadable(store.tier);
  const units = useReadable(store.units);
  const view = useReadable(store.view);
  const mode = useReadable(shell.simMode);
  const tier = shell.tier.value;
  const prefs = shell.prefs.value;
  const tierOptions: ChoiceOption<TierChoice>[] = [
    { value: 'auto', label: `Automatic (${TIER_NAMES[tier.auto].toLowerCase()})` },
    ...(['phone', 'laptop', 'desktop', 'ultra'] as const).map((t) => ({ value: t, label: TIER_NAMES[t] })),
  ];
  return (
    <div class="eg-form">
      <PanelSection title="Picture quality">
        <Select label="Quality" value={choice} options={tierOptions} disabled={shell.tierForced} onChange={(t) => store.setTier(t)} />
        <p class="eg-form__note">
          {shell.tierForced
            ? `The page address asks for the ${TIER_NAMES[tier.tier].toLowerCase()} quality.`
            : choice === 'auto' ? tier.reason : 'Quality changes sharpness and speed, never the physics.'}
          {shell.gpu.renderer ? ` Graphics: ${shell.gpu.renderer}.` : ''}
        </p>
        {shell.gpu.notes.map((note) => <p key={note} class="eg-form__note">{note}</p>)}
        {mode === 'main-thread' && <p class="eg-form__note">The simulation is running on the page's own thread here, which is slower than usual.</p>}
      </PanelSection>
      <PanelSection title="Picture">
        <Toggle label="Bloom" hint="The glow a camera lens puts round bright things." checked={view.bloom} onChange={(bloom) => store.setView({ bloom })} />
        <Toggle label="True colour" hint="Show disk temperatures as they are: almost every disk is then blue-white." checked={view.trueColour} onChange={(trueColour) => store.setView({ trueColour })} />
        <Toggle label="Disk pattern" hint="Streaks sheared by the disk's turning, carried round at the orbital rate. An illustration: each ring's average brightness is unchanged." checked={view.diskTexture} onChange={(diskTexture) => store.setView({ diskTexture })} />
        <Slider label="Exposure" min={-4} max={4} digits={2} value={view.exposureTrim} valueText={stopsText} onChange={(exposureTrim) => store.setView({ exposureTrim })} />
      </PanelSection>
      <PanelSection title="Units">
        <div class="eg-form__grid">
          {DIMENSIONS.map((d) => (
            <Select key={d.id} label={d.label} value={units[d.id]} options={unitOptions(d.id)} onChange={(id) => store.setUnits({ [d.id]: id })} />
          ))}
        </div>
      </PanelSection>
      <PanelSection title="Comfort and diagnostics">
        <Toggle label="Reduce motion" hint="The camera cuts instead of gliding, and panels do not slide." checked={prefs.reducedMotion} onChange={(reducedMotion) => shell.setPrefs({ reducedMotion })} />
        <Toggle label="Show frame statistics" hint="Frame rate, resolution and what the simulation is doing." checked={prefs.hud} onChange={(hud) => shell.setPrefs({ hud })} />
      </PanelSection>
    </div>
  );
}

function Help({ shell }: { readonly shell: ShellContext }) {
  const rig = useReadable(shell.camera.rig);
  const flying = rig === 'fly';
  return (
    <div class="eg-form">
      <PanelSection title="Looking around">
        <table class="eg-keys">
          <tbody>
            <tr><td>Drag, or one finger</td><td>{flying ? 'Look around' : 'Orbit the body in view'}</td></tr>
            <tr><td>Right drag, Shift and drag, or two fingers</td><td>Slide the view</td></tr>
            <tr><td>Wheel, or pinch</td><td>Move in and out</td></tr>
            <tr><td>Click a body</td><td>Select it</td></tr>
            <tr><td>Double click a body</td><td>Centre the view on it</td></tr>
          </tbody>
        </table>
      </PanelSection>
      <PanelSection title="Camera keys">
        <table class="eg-keys">
          <thead><tr><th scope="col">Key</th><th scope="col">Orbiting</th><th scope="col">Flying</th></tr></thead>
          <tbody>
            {/* V is the shell's since Rev 2 and is listed with the app's keys: it also reaches the ship. */}
            {CAMERA_KEYS.filter((k) => k.keys !== 'V').map((k) => <tr key={k.keys}><td><span class="eg-key">{k.keys}</span></td><td>{k.orbit}</td><td>{k.fly}</td></tr>)}
          </tbody>
        </table>
      </PanelSection>
      <PanelSection title="Time and the app">
        <table class="eg-keys">
          <tbody>
            {APP_KEYS.map((k) => <tr key={k.keys}><td><span class="eg-key">{k.keys}</span></td><td>{k.does}</td></tr>)}
          </tbody>
        </table>
        <p class="eg-form__note">Keys go to the picture when it has the focus: click it once after using a panel.</p>
      </PanelSection>
    </div>
  );
}

function Share({ shell }: { readonly shell: ShellContext }) {
  const link = shell.shareLink.value;
  if (!link) return null;
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(link.url);
      toast('Link copied.', { tone: 'ok' });
      shell.dialog.value = null;
    } catch {
      toast('This browser will not let the page copy. Select the link and copy it by hand.', { tone: 'danger' });
    }
  };
  return (
    <div class="eg-form">
      <p class="eg-form__note">Whoever opens this link gets the scene as it is now. The scene is inside the link itself; nothing is sent anywhere.</p>
      <textarea class="eg-link" readOnly rows={5} aria-label="Link to this scene" value={link.url} onFocus={(e) => (e.currentTarget as HTMLTextAreaElement).select()} />
      {link.tooLong && <p class="eg-form__note">This link is long ({link.length} characters) and some apps cut long links. Saving the scene as a file from the editor is safer.</p>}
      <div><Button variant="primary" icon="copy" onClick={() => { void copy(); }}>Copy the link</Button></div>
    </div>
  );
}

/** Whichever dialog the shell has open. */
export function ShellDialogs({ shell }: { readonly shell: ShellContext }) {
  const open = shell.dialog.value;
  const close = (): void => { shell.dialog.value = null; };
  return (
    <>
      <Dialog open={open === 'settings'} onClose={close} title="Settings">{open === 'settings' && <Settings shell={shell} />}</Dialog>
      <Dialog open={open === 'help'} onClose={close} title="Help and keyboard shortcuts">{open === 'help' && <Help shell={shell} />}</Dialog>
      <Dialog open={open === 'share'} onClose={close} title="Link to this scene">{open === 'share' && <Share shell={shell} />}</Dialog>
    </>
  );
}
