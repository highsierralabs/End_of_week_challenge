// The app shell's view (plan T14, architecture.md section 8): the boot screen, and once the
// app is up the top bar, the rails with their panels, the time bar, the names over the picture
// and the keyboard shortcuts. The picture itself is a canvas outside this tree, made by the
// entry point before anything here exists.
//
// The one thing to know before changing anything: a panel's component is content only, and it
// is somebody else's code. The shell wraps each in the kit's `Panel` and in an error boundary,
// so a panel that throws shows a message in its own frame and takes nothing else down. There is
// exactly one `ToastHost` on the page, here, because every plan's notices go through it.
import { type ComponentChildren, type FunctionComponent, h } from 'preact';
import { type Signal } from '@preact/signals';
import { useCallback, useEffect, useErrorBoundary, useRef, useState } from 'preact/hooks';
import { type AppServices, type PanelDef } from '../../contracts/ui';
import { type BootState, type ShellContext } from '../../app/context';
import { TOUR_PANEL_ID, offerTour } from '../../app/guides';
import { focusKindOf, shortcutFor } from '../../app/keys';
import { Button, IconButton } from '../kit/Button';
import { Dialog } from '../kit/Dialog';
import { Icon } from '../kit/icons';
import { Panel } from '../kit/Panel';
import { Progress } from '../kit/Readouts';
import { ToastHost } from '../kit/Toast';
import { cx, useReadable } from '../kit/util';
import '../kit/theme.css';
import { ShellDialogs } from './Dialogs';
import { SHEET_REGION, focusRegion, installFocusGuard } from './focus';
import { isOpen } from './layout';
import { lazyView } from './lazy';
import { TimeBar } from './TimeBar';
import { readEmbed } from '../../capture/embed';
import { RigSwitch, ToolButtons, TopBar } from './TopBar';
import './shell.css';

// Rev 5 (backlog D6): the touch controls (plan T31) load after the first picture; they draw
// nothing on a fine pointer anyway.
const TouchControls = lazyView(() => import('../touch/index').then((m) => m.TouchControls));

// Embed mode (plan T32, backlog E8): `?embed=1` shows the picture with only the scene's name and a
// link back; its small view loads after the first picture.
const EMBED = typeof location === 'undefined' ? null : readEmbed(location.search);
const EmbedChrome = lazyView(() => import('../../capture/EmbedChrome').then((m) => m.EmbedChrome));

// ---------------------------------------------------------------------------------------------
// The boot screen.

function BootScreen({ boot }: { readonly boot: Signal<BootState> }) {
  const state = boot.value;
  const failed = state.stage === 'failed';
  return (
    <div class={cx('eg-boot', state.stage === 'running' && 'eg-boot--done', failed && 'eg-boot--failed')} aria-hidden={state.stage === 'running'}>
      <div class="eg-boot__box" role={failed ? 'alert' : 'status'}>
        <div class="eg-boot__ring" aria-hidden="true" />
        <p class="eg-boot__name">Ergosphere</p>
        {failed
          ? <p class="eg-boot__line">{state.message}</p>
          : <Progress label={state.message} value={state.progress ?? undefined} showLabel />}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Panels.

function PanelContent({ def, app }: { readonly def: PanelDef; readonly app: AppServices }) {
  const [error, reset] = useErrorBoundary((e) => console.error(e));
  if (error) {
    return (
      <div class="eg-panel-error" role="alert">
        <span>This panel stopped after an error: {error instanceof Error ? error.message : String(error)}</span>
        <div><Button onClick={reset}>Try again</Button></div>
      </div>
    );
  }
  return h(def.component as FunctionComponent<{ readonly app: AppServices }>, { app });
}

/**
 * A registered panel in the kit's frame. Rev 3: a bottom panel is marked as docked at the bottom
 * at every width (the shell gives it back the pointer, and the kit's rule falls on its top edge),
 * and a sheet in the narrow layout, or a panel at the foot of a wide window, folds to its title
 * bar (`fold`), so a ship can be flown or the picture seen with the sheet out of the way. A
 * folded sheet leaves the fixed layer and sits in the foot's flow, so the camera switch and the
 * touch controls stay above it.
 */
function DockedPanel({ shell, def, fold }: { readonly shell: ShellContext; readonly def: PanelDef; readonly fold?: { readonly folded: boolean; readonly set: (folded: boolean) => void } }) {
  const narrow = shell.narrow.value;
  const folded = fold?.folded ?? false;
  return (
    <Panel
      title={def.title}
      icon={def.icon}
      dock={narrow || def.dock === 'bottom' ? 'bottom' : undefined}
      sheet={!(narrow && folded)}
      collapsed={folded}
      onCollapse={fold?.set}
      onClose={() => shell.panel({ type: 'close', id: def.id })}
      // Rev 7: the focus guard finds the frame, and the tab that opened it, by this id. Rev 8: an
      // open sheet is a region of its own for F6 (focus.ts SHEET_REGION); it is mounted beside
      // the shell, not in it, and a folded one sits in the foot's region instead.
      marks={narrow && !folded ? { 'panel-id': def.id, [SHEET_REGION.name]: SHEET_REGION.value } : { 'panel-id': def.id }}
    >
      <SkipPast title={def.title} />
      <PanelContent def={def} app={shell.app} />
    </Panel>
  );
}

/**
 * Rev 7 (accessibility audit, WCAG 2.4.1): a button at the head of every panel's content, shown
 * only while it has the focus, that jumps to the next part of the page as F6 does. The catalog
 * alone was about 220 presses of Tab before the panels on the right.
 */
function SkipPast({ title }: { readonly title: string }) {
  return (
    <button type="button" class="eg-skip" onClick={(e) => { focusRegion(false, e.currentTarget); }}>
      Skip past {title} (F6)
    </button>
  );
}

/** Which panels are folded to their title bars, by id, for the life of the page (Rev 3). */
function useFolds(): (id: string) => { readonly folded: boolean; readonly set: (folded: boolean) => void } {
  const [folds, setFolds] = useState<Readonly<Record<string, boolean>>>({});
  return (id) => ({ folded: folds[id] === true, set: (folded) => setFolds((now) => ({ ...now, [id]: folded })) });
}

function PanelTab({ shell, def }: { readonly shell: ShellContext; readonly def: PanelDef }) {
  const open = isOpen(shell.layout.value, def.id, shell.narrow.value);
  return (
    <button type="button" class="eg-tabbtn" data-panel-tab={def.id} aria-pressed={open} aria-label={open ? `Hide ${def.title}` : `Show ${def.title}`} onClick={() => shell.panel({ type: 'toggle', id: def.id })}>
      <Icon name={def.icon ?? 'layers'} />
      <span class="eg-tabbtn__text">{def.title}</span>
    </button>
  );
}

/** The tabs of one side and the panel open there. */
function Side({ shell, side }: { readonly shell: ShellContext; readonly side: 'left' | 'right' }) {
  const defs = shell.panels.filter((p) => p.dock === side);
  const openId = shell.layout.value[side];
  const open = defs.find((p) => p.id === openId);
  if (defs.length === 0) return <div class={`eg-side eg-side--${side}`} />;
  return (
    <div class={`eg-side eg-side--${side}`}>
      <nav class="eg-box eg-rail" aria-label={side === 'left' ? 'Panels on the left' : 'Panels on the right'}>
        {defs.map((def) => <PanelTab key={def.id} shell={shell} def={def} />)}
      </nav>
      {open && <DockedPanel key={open.id} shell={shell} def={open} />}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// The first-visit hint, the diagram tag, the fault banner and the debug read-outs.

function Hint({ shell }: { readonly shell: ShellContext }) {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  useEffect(() => {
    const dismiss = (): void => shell.setPrefs({ hintSeen: true });
    const stop = new AbortController();
    const opts = { signal: stop.signal, capture: true, passive: true } as const;
    // Any input is the visitor getting on with it. A moment's grace, so the hint is seen at all.
    const timer = setTimeout(() => {
      window.addEventListener('pointerdown', dismiss, opts);
      window.addEventListener('keydown', dismiss, opts);
      window.addEventListener('wheel', dismiss, opts);
    }, 1200);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [shell]);
  return (
    <aside class="eg-box eg-hint" aria-label="How to look around">
      <p class="eg-hint__title">This is what a camera would see</p>
      <ul class="eg-hint__list">
        {coarse
          ? <li>Drag with one finger to go round the black hole. Pinch to move in and out.</li>
          : <li>Drag to go round the black hole. Scroll to move in and out.</li>}
        {coarse
          ? <li>Choose Fly to leave orbit, and slide the view with two fingers.</li>
          : <li>Press <span class="eg-key">V</span> or choose Fly to leave orbit, then steer with <span class="eg-keyrun"><span class="eg-key">W</span> <span class="eg-key">A</span> <span class="eg-key">S</span> <span class="eg-key">D</span></span>.</li>}
        <li>Pick another black hole from the catalog, or change this one in the editor.</li>
      </ul>
      <IconButton class="eg-hint__close" icon="close" label="Close this hint" tooltip={false} onClick={() => shell.setPrefs({ hintSeen: true })} />
    </aside>
  );
}

/**
 * The offer of the tour (when: `offerTour` in src/app/guides.ts). Made once the hint is out of
 * the way. Rev 4: it is made once, ever. The moment it shows, the prefs record it as made, and
 * it stays up only until the visitor answers it or opens another scene (before, an unanswered
 * offer came back in every scene). The top bar's Tour button stays.
 */
function useTourOffer(shell: ShellContext, wanted: boolean): { readonly up: boolean; readonly done: () => void } {
  const [up, setUp] = useState(false);
  const scene = useReadable(shell.store.loaded);
  const shownIn = useRef<unknown>(null);
  useEffect(() => {
    if (!wanted || up) return;
    shownIn.current = scene;
    setUp(true);
    shell.setPrefs({ tourOffered: true });
  }, [wanted, up, scene, shell]);
  useEffect(() => {
    if (up && scene !== shownIn.current) setUp(false);
  }, [up, scene]);
  return { up, done: () => setUp(false) };
}

function TourOffer({ shell, done }: { readonly shell: ShellContext; readonly done: () => void }) {
  const take = (): void => {
    done();
    shell.panel({ type: 'open', id: TOUR_PANEL_ID });
  };
  return (
    <aside class="eg-box eg-hint eg-offer" aria-label="The tour">
      <p class="eg-hint__title">New here?</p>
      <p class="eg-offer__text">A short guided tour shows you around, a step at a time.</p>
      <div class="eg-offer__actions">
        <Button variant="primary" icon="play" onClick={take}>Take the tour</Button>
        <Button variant="quiet" onClick={done}>No thanks</Button>
      </div>
    </aside>
  );
}

function DiagramTag({ shell }: { readonly shell: ShellContext }) {
  const on = useReadable(shell.diagram);
  if (!on) return null;
  const note = shell.diagramNote;
  return (
    <div class="eg-box eg-tag">
      <span>Diagram lines are drawn straight: gravity does not bend them here.</span>
      {note !== null && <IconButton icon="info" label="Why the diagram lines are not bent" onClick={() => shell.app.openNote(note)} />}
    </div>
  );
}

function FaultBanner({ shell }: { readonly shell: ShellContext }) {
  const fault = shell.fault.value;
  if (!fault) return null;
  return (
    <div class="eg-box eg-fault" role="alert">
      <p class="eg-fault__text">{fault.text}</p>
      <Button onClick={() => { shell.fault.value = null; }}>Dismiss</Button>
      <Button onClick={() => { shell.store.reset(); shell.retry(); }}>Reset the scene</Button>
      {fault.stopped && <Button variant="primary" onClick={() => shell.retry()}>Try again</Button>}
    </div>
  );
}

/** How often the debug read-outs are refreshed, milliseconds. */
const HUD_EVERY_MS = 500;

function Hud({ shell }: { readonly shell: ShellContext }) {
  const box = useRef<HTMLDListElement>(null);
  useEffect(() => {
    const write = (): void => {
      const el = box.current;
      if (!el) return;
      const info = shell.hud();
      const rows: readonly (readonly [string, string])[] = [
        ['Frames per second', info.fps.toFixed(0)],
        ['Frame', `${info.frameMs.toFixed(1)} ms`],
        ['GPU', info.gpuMs === null ? 'not timed' : `${info.gpuMs.toFixed(1)} ms`],
        ['Quality', info.tier],
        ['Canvas', info.canvas],
        ['Lens pass', info.lens],
        ['Ray steps', String(info.steps)],
        ['Bodies', String(info.bodies)],
        ['Simulation', info.sim],
        ['Held back by', info.limiter],
        ['Steps per frame', String(info.integratorSteps)],
      ];
      // Written as text nodes, on a slow timer: this must not cost the frames it measures.
      el.replaceChildren(...rows.flatMap(([label, value]) => {
        const dt = document.createElement('dt');
        dt.textContent = label;
        const dd = document.createElement('dd');
        dd.textContent = value;
        return [dt, dd];
      }));
    };
    write();
    const timer = setInterval(write, HUD_EVERY_MS);
    return () => clearInterval(timer);
  }, [shell]);
  return <dl ref={box} class="eg-box eg-hud" aria-label="Frame statistics" />;
}

// ---------------------------------------------------------------------------------------------
// The shell.

function useShortcuts(shell: ShellContext): void {
  useEffect(() => {
    const onKey = (ev: KeyboardEvent): void => {
      if (ev.defaultPrevented) return;
      // An open dialog has the keyboard to itself (it closes on Escape by its own listener).
      if (document.querySelector('.ek-modal')) return;
      const a = document.activeElement;
      const focus = focusKindOf(a instanceof HTMLElement
        ? { tag: a.tagName, type: a.getAttribute('type'), role: a.getAttribute('role'), editable: a.isContentEditable, isCanvas: a.classList.contains('eg-view') }
        : null);
      const action = shortcutFor({ key: ev.key, code: ev.code, ctrl: ev.ctrlKey, meta: ev.metaKey, alt: ev.altKey, shift: ev.shiftKey, repeat: ev.repeat }, focus);
      if (action === null) return;
      const { store } = shell;
      switch (action) {
        case 'toggle-play':
          store.setPaused(!store.time.peek().paused);
          break;
        case 'step':
          store.stepOnce();
          break;
        case 'warp-down':
          store.nudgeWarp(-1);
          break;
        case 'warp-up':
          store.nudgeWarp(1);
          break;
        case 'focus-selection':
          shell.focusSelection();
          break;
        case 'next-rig':
          shell.nextRig();
          break;
        case 'toggle-inside':
          shell.toggleInside();
          break;
        case 'help':
          shell.dialog.value = 'help';
          break;
        case 'undo':
          store.undo();
          break;
        case 'redo':
          store.redo();
          break;
        case 'close-top':
          if (shell.activeTool.peek() !== null) shell.setTool(null);
          else shell.panel({ type: 'close-top' });
          break;
        case 'next-region':
        case 'prev-region':
          focusRegion(action === 'prev-region');
          break;
      }
      ev.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shell]);
}

/**
 * Rev 7 (accessibility audit, WCAG 2.4.3): when what had the focus goes (a closed panel, a
 * mission's card replaced by the next, a palette put down), the focus goes to the tab that opened
 * the panel, the new view's heading, or the tool's button, instead of falling to the page's body.
 */
function useFocusGuard(shell: ShellContext): void {
  useEffect(() => installFocusGuard((id) => {
    const tool = shell.tools.find((t) => t.id === id);
    if (!tool) return null;
    for (const b of Array.from(document.querySelectorAll<HTMLElement>('[role="group"][aria-label="Tools"] button'))) {
      const name = b.getAttribute('aria-label') ?? b.textContent?.trim();
      if (name === tool.title && b.getClientRects().length > 0) return b;
    }
    return null;
  }), [shell]);
}

/**
 * Tell the kit how much of the window's foot the bars take, so that a sheet rises from their
 * top edge and toasts sit above them. `el` is the box that holds the time bar and the tab bar.
 */
function useBarsHeight(shell: ShellContext): (el: HTMLElement | null) => void {
  const observer = useRef<ResizeObserver | null>(null);
  const bars = useRef<HTMLElement | null>(null);
  const write = useCallback((): void => {
    const el = bars.current;
    if (!el) return;
    const root = document.documentElement;
    // From the top of the bars to the foot of the window: their height and whatever is under them.
    const height = Math.max(0, Math.ceil(window.innerHeight - el.getBoundingClientRect().top));
    // On a wide window nothing is a sheet.
    const narrow = shell.narrow.peek();
    root.style.setProperty('--sheet-bottom', narrow ? `${height}px` : '0px');
    root.style.setProperty('--toast-bottom', `calc(${height}px + var(--sp-4))`);
    // Rev 4: a sheet never covers the top bar. Its tallest is the kit's (72 percent of the window)
    // or the room between the top bar's foot and the bars, whichever is less: a phone held
    // sideways, 412 px tall, has about 240 px for it, and the scene's name and the undo, share and
    // help buttons stay in reach.
    const top = document.querySelector('.eg-top');
    if (narrow && top) {
      const room = Math.max(0, Math.floor(window.innerHeight - height - top.getBoundingClientRect().bottom));
      root.style.setProperty('--sheet-max', `min(72dvh, ${room}px)`);
    } else {
      root.style.removeProperty('--sheet-max');
    }
  }, [shell]);
  useEffect(() => () => observer.current?.disconnect(), []);
  // The sheet's foot depends on the layout as well as on the bars' height.
  const narrow = shell.narrow.value;
  useEffect(write, [write, narrow]);
  // One function for the life of the shell: a new one each render would be called again each render.
  return useCallback((el: HTMLElement | null) => {
    observer.current?.disconnect();
    bars.current = el;
    if (!el) return;
    observer.current = new ResizeObserver(write);
    observer.current.observe(el);
    observer.current.observe(document.documentElement);
    const top = document.querySelector('.eg-top');
    if (top) observer.current.observe(top);
    write();
  }, [write]);
}

/**
 * The palette of the tool in hand, if it has one. On a wide window it is a box at the side of
 * the picture. On a phone it is a low sheet that folds down to its title, because the tool is
 * used by pressing on the picture and a full sheet would cover it.
 */
function ToolPalette({ shell, narrow }: { readonly shell: ShellContext; readonly narrow: boolean }) {
  const id = shell.activeTool.value;
  const [folded, setFolded] = useState(false);
  const def = shell.tools.find((t) => t.id === id);
  if (!def?.palette) return null;
  return (
    <Panel
      title={def.title}
      icon={def.icon}
      sheet={narrow}
      dock={narrow ? 'bottom' : undefined}
      class={narrow ? 'eg-toolsheet' : undefined}
      collapsed={narrow && folded}
      onCollapse={narrow ? setFolded : undefined}
      onClose={() => shell.setTool(null)}
      // Rev 7: when the palette goes, the focus guard gives the focus to this tool's button.
      marks={{ 'tool-id': def.id }}
    >
      {h(def.palette as FunctionComponent<{ readonly app: AppServices }>, { app: shell.app })}
    </Panel>
  );
}

function ShellView({ shell }: { readonly shell: ShellContext }) {
  const narrow = shell.narrow.value;
  const layout = shell.layout.value;
  const prefs = shell.prefs.value;
  const bars = useBarsHeight(shell);
  const labelHost = useCallback((el: HTMLElement | null) => shell.setLabelHost(el), [shell]);
  useShortcuts(shell);
  useFocusGuard(shell);

  const docked = shell.panels.filter((p) => p.dock !== 'modal');
  const sheet = narrow ? docked.find((p) => p.id === layout.sheet) : undefined;
  const bottom = narrow ? undefined : docked.find((p) => p.dock === 'bottom' && p.id === layout.bottom);
  const modal = shell.panels.find((p) => p.dock === 'modal' && p.id === layout.modal);
  const bottomTabs = narrow ? docked : docked.filter((p) => p.dock === 'bottom');
  const foldOf = useFolds();
  const sheetFolded = sheet !== undefined && foldOf(sheet.id).folded;
  const offer = useTourOffer(shell, offerTour(prefs, shell.panels, layout, narrow, sheet !== undefined));
  const offerShown = offer.up && !sheet && !isOpen(layout, TOUR_PANEL_ID, narrow);

  if (EMBED) {
    return (
      <>
        <div class="eg-labels" aria-hidden="true" ref={labelHost} />
        <EmbedChrome app={shell.app} options={EMBED} />
      </>
    );
  }

  return (
    <>
      <div class="eg-labels" aria-hidden="true" ref={labelHost} />
      <div class="eg-shell">
        <TopBar shell={shell} />
        {!narrow && <Side shell={shell} side="left" />}
        <div class="eg-mid">
          <FaultBanner shell={shell} />
          <DiagramTag shell={shell} />
          {prefs.hud && <Hud shell={shell} />}
          {!narrow && <ToolPalette shell={shell} narrow={false} />}
          <span class="eg-mid__fill" />
          {!prefs.hintSeen && !sheet && <Hint shell={shell} />}
          {offerShown && <TourOffer shell={shell} done={offer.done} />}
        </div>
        {!narrow && <Side shell={shell} side="right" />}
        <footer class="eg-bottom">
          <TouchControls app={shell.app} camera={shell.camera} toolActive={shell.activeTool.value !== null} />
          {narrow && (
            <div class="eg-float">
              <ToolButtons shell={shell} iconsOnly />
              <div class="eg-box"><RigSwitch shell={shell} iconsOnly /></div>
            </div>
          )}
          <div class="eg-caption" role="status" aria-live="polite">{shell.caption.value}</div>
          {bottom && <DockedPanel key={bottom.id} shell={shell} def={bottom} fold={foldOf(bottom.id)} />}
          {sheet && sheetFolded && <DockedPanel key={`folded-${sheet.id}`} shell={shell} def={sheet} fold={foldOf(sheet.id)} />}
          <div class="eg-bars" ref={bars} data-sheet={sheet && !sheetFolded ? 'true' : 'false'}>
            <TimeBar shell={shell} />
            {bottomTabs.length > 0 && (
              <nav class="eg-box eg-tabs" aria-label="Panels">
                {bottomTabs.map((def) => <PanelTab key={def.id} shell={shell} def={def} />)}
              </nav>
            )}
          </div>
        </footer>
      </div>
      {sheet && !sheetFolded && <DockedPanel key={sheet.id} shell={shell} def={sheet} fold={foldOf(sheet.id)} />}
      {narrow && !sheet && <ToolPalette shell={shell} narrow />}
      {modal && (
        <Dialog open title={modal.title} onClose={() => shell.panel({ type: 'close', id: modal.id })}>
          <PanelContent def={modal} app={shell.app} />
        </Dialog>
      )}
      <ShellDialogs shell={shell} />
    </>
  );
}

export interface RootProps {
  readonly boot: Signal<BootState>;
  /** Null until the app is up. */
  readonly shell: Signal<ShellContext | null>;
  readonly children?: ComponentChildren;
}

/** Everything the page shows besides the picture. */
export function Root({ boot, shell }: RootProps) {
  const live = shell.value;
  return (
    <>
      {live && <ShellView shell={live} />}
      <BootScreen boot={boot} />
      <ToastHost />
    </>
  );
}
