// The top bar (plan T14): the scene's name, the camera switch, the pointer tools, the tour and
// the missions when the build has them (Rev 2), undo and redo, share, settings and help. Also the camera switch and the tool buttons by themselves,
// which on a phone leave the bar and float above the time bar where a thumb reaches them.
//
// The one thing to know before changing anything: the camera switch lists whatever rigs the
// registry has (orbit and fly today, the ship's when plan T19 lands), and the tool buttons
// whatever tools it has (plan T20's). Nothing here names a rig or a tool, so a new one appears
// without this file changing.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { type ShellContext } from '../../app/context';
import { guidesIn } from '../../app/guides';
import { rigOffered } from '../../app/rigs';
import { Button, IconButton } from '../kit/Button';
import { Segmented, type ChoiceOption } from '../kit/Choice';
import { isIconName, type IconName } from '../kit/icons';
import { useReadable } from '../kit/util';
import { isOpen } from './layout';
import { lazyView } from './lazy';

// Rev 5 (backlog D6): the sound's code (plan T28) loads after the first picture, and its button with it.
const SoundButton = lazyView(() => import('../../audio/SoundView').then((m) => m.SoundButton));

/**
 * Rev 12 (release-candidate test): below this width the wide layout's top bar shows the camera
 * switch, the tools and the guides as icons, each keeping its name as its accessible name and
 * tooltip. With their words they need about 1,020 px, and at 900 to 1,100 px the camera switch
 * wrapped into a column over the title and the scene's name.
 */
export const COMPACT_TOP_QUERY = '(max-width: 1279px)';

/** Whether a media query matches now, re-rendering when that changes; false without `matchMedia`. */
function useMatches(query: string): boolean {
  const list = useMemo(() => (typeof matchMedia === 'function' ? matchMedia(query) : null), [query]);
  const [on, setOn] = useState(() => list?.matches ?? false);
  useEffect(() => {
    if (!list) return undefined;
    const update = (): void => setOn(list.matches);
    update();
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, [list]);
  return on;
}

const RIG_ICONS: Readonly<Record<string, IconName>> = { orbit: 'orbit', fly: 'fly', ship: 'ship' };

/** Orbit, fly, and any other rig: the obvious way to leave orbit and fly. */
export function RigSwitch({ shell, iconsOnly }: { readonly shell: ShellContext; readonly iconsOnly?: boolean }) {
  const { camera } = shell;
  const rig = useReadable(camera.rig);
  const shipAboard = useReadable(shell.shipAboard);
  // A rig that cannot draw anything now (the ship's, with no ship) is shown but cannot be chosen.
  const options: ChoiceOption<string>[] = camera.rigList().map((r) => ({ value: r.id, label: r.title, icon: RIG_ICONS[r.id], disabled: !rigOffered(r.id, shipAboard) && r.id !== rig }));
  if (options.length < 2) return null;
  return <Segmented label="Camera" value={rig} options={options} iconsOnly={iconsOnly} onChange={(id) => camera.setRig(id)} />;
}

/** One button per pointer tool of the registry; the tool in hand stays down. Nothing when the build has no tools. */
export function ToolButtons({ shell, iconsOnly }: { readonly shell: ShellContext; readonly iconsOnly?: boolean }) {
  const active = shell.activeTool.value;
  if (shell.tools.length === 0) return null;
  return (
    <div class="eg-box" role="group" aria-label="Tools">
      {shell.tools.map((tool) => {
        const toggle = (): void => shell.setTool(active === tool.id ? null : tool.id);
        const icon = isIconName(tool.icon) ? tool.icon : undefined;
        return iconsOnly
          ? <IconButton key={tool.id} icon={icon ?? 'target'} label={tool.title} pressed={active === tool.id} onClick={toggle} />
          : <Button key={tool.id} variant="quiet" icon={icon} pressed={active === tool.id} onClick={toggle}>{tool.title}</Button>;
      })}
    </div>
  );
}

/** A button per guided panel the build has (src/app/guides.ts): the tour, the missions. Each opens and closes its panel. */
export function GuideButtons({ shell, iconsOnly }: { readonly shell: ShellContext; readonly iconsOnly?: boolean }) {
  const layout = shell.layout.value;
  const narrow = shell.narrow.value;
  const present = guidesIn(shell.panels);
  if (present.length === 0) return null;
  return (
    <div class="eg-box" role="group" aria-label="Guides">
      {present.map(({ def, fallbackIcon }) => {
        const icon: IconName = isIconName(def.icon) ? def.icon : fallbackIcon;
        const open = isOpen(layout, def.id, narrow);
        const toggle = (): void => shell.panel({ type: 'toggle', id: def.id });
        return iconsOnly
          ? <IconButton key={def.id} icon={icon} label={def.title} pressed={open} onClick={toggle} />
          : <Button key={def.id} variant="quiet" icon={icon} pressed={open} onClick={toggle}>{def.title}</Button>;
      })}
    </div>
  );
}

export function TopBar({ shell }: { readonly shell: ShellContext }) {
  const { store } = shell;
  const narrow = shell.narrow.value;
  const compact = useMatches(COMPACT_TOP_QUERY);
  const scene = useReadable(store.loaded);
  const history = useReadable(store.history);
  return (
    <header class="eg-top">
      <div class="eg-title">
        <span class="eg-brand">Ergosphere</span>
        <h1 class="eg-scene" title={scene.name}>{scene.name}</h1>
      </div>
      <span class="eg-spacer" />
      {!narrow && (
        <div class="eg-box">
          <RigSwitch shell={shell} iconsOnly={compact} />
        </div>
      )}
      {!narrow && <ToolButtons shell={shell} iconsOnly={compact} />}
      <GuideButtons shell={shell} iconsOnly={narrow || compact} />
      <span class="eg-spacer" />
      <div class="eg-box eg-actions" role="group" aria-label="Scene and app">
        <IconButton icon="undo" label={history.undoLabel ? `Undo: ${history.undoLabel}` : 'Undo'} disabled={history.undoCount === 0} onClick={() => store.undo()} />
        <IconButton icon="redo" label={history.redoLabel ? `Redo: ${history.redoLabel}` : 'Redo'} disabled={history.redoCount === 0} onClick={() => store.redo()} />
        <IconButton icon="link" label="Copy a link to this scene" onClick={() => { void shell.share(); }} />
        <span class="eg-rule" aria-hidden="true" />
        {/* On a phone the bar has no room to spare, and the Sound panel's tab is in the tab bar. */}
        {!narrow && <SoundButton app={shell.app} />}
        <IconButton icon="more" label="Settings" onClick={() => { shell.dialog.value = 'settings'; }} />
        <IconButton icon="help" label="Help and keyboard shortcuts" onClick={() => { shell.dialog.value = 'help'; }} />
      </div>
    </header>
  );
}
