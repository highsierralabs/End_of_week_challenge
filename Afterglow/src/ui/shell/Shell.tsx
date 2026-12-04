// Shell: the page. The top bar over one of two layouts (architecture section 7). At 900 px and
// wider: the song grid on the left with the scene docked under it, the clip editor in the
// centre, and a drawer below it with Sound, Mixer and Effects. Narrower: one view at a time,
// chosen by a bottom tab bar bound to store.view. The start overlay covers it until the visitor
// starts the sound; the song menu's dialogs, export and play mode float above it.
//
// There is one export dialog and one play mode, both here, always mounted: the scene dock and the
// scene view open them through callbacks rather than mounting their own, so a WAV rendering in the
// background is not cancelled when the phone's Scene tab is left.
//
// Before changing it: the views other builders write arrive through `views` (src/app/wiring.ts)
// and must each fill the box they are given; the shell never reaches inside them. UI
// preferences (view, drawer tab and height, dock) are kept with storage.setPref.

import { useSignalEffect } from '@preact/signals';
import { type ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { type View } from '../../state';
import { Dialog, Icon, IconButton, TabPanel, Tabs, ToastHost, toast, type TabItem } from '../kit';
import { type App, libraryCopy } from '../../app/app';
import { type ShortcutAction, VIEW_ORDER, installShortcuts } from '../../app/shortcuts';
import { type ExportCard, type Views } from '../../app/views';
import { SongView } from '../song';
import { TOUR_OFFERED_PREF, Tour, TourOffer, shouldOffer } from '../tour';
import { DemosDialog, HelpDialog, LibraryDialog, NewSongDialog, SettingsDialog } from './dialogs';
import { wideScreen } from './media';
import { Start } from './Start';
import { type SongCommand, TopBar, ensureSound, togglePlay } from './TopBar';
import './Shell.css';

export interface ShellProps {
  app: App;
  views: Views;
  /** Called once the studio has rendered (the test hook's `ready`). */
  onReady?: () => void;
}

type DrawerTab = 'sound' | 'mixer' | 'effects';
type DialogId = 'new' | 'demos' | 'open' | 'settings' | 'help' | null;

const DRAWER_TABS: readonly TabItem<DrawerTab>[] = [
  { id: 'sound', label: 'Sound', icon: 'sliders' },
  { id: 'mixer', label: 'Mixer', icon: 'mixer' },
  { id: 'effects', label: 'Effects', icon: 'wave' },
];

const PHONE_TABS: readonly TabItem<View>[] = [
  { id: 'song', label: 'Song', icon: 'song' },
  { id: 'clip', label: 'Notes', icon: 'piano' },
  { id: 'sound', label: 'Sound', icon: 'sliders' },
  { id: 'mix', label: 'Mix', icon: 'mixer' },
  { id: 'scene', label: 'Scene', icon: 'sparkle' },
];

const isView = (v: unknown): v is View => typeof v === 'string' && (VIEW_ORDER as readonly string[]).includes(v);
const isDrawerTab = (v: unknown): v is DrawerTab => v === 'sound' || v === 'mixer' || v === 'effects';

export function Shell({ app, views, onReady }: ShellProps) {
  const { store, storage } = app;
  const wide = wideScreen().value;
  const [started, setStarted] = useState(app.host.state === 'running');
  const [dialog, setDialog] = useState<DialogId>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportFocus, setExportFocus] = useState<ExportCard>('sound');
  const [sceneOpen, setSceneOpen] = useState(false);
  const [playOpen, setPlayOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>(() => {
    const t = storage.getPref<string>('drawerTab', 'sound');
    return isDrawerTab(t) ? t : 'sound';
  });
  const [drawerTall, setDrawerTall] = useState(() => storage.getPref('drawerTall', false));
  const [dockOpen, setDockOpen] = useState(() => storage.getPref('dockOpen', true));
  const [tourOpen, setTourOpen] = useState(false);
  const [tourOffer, setTourOffer] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  // The remembered view, once; then remember every change.
  useLayoutEffect(() => {
    const v = storage.getPref<string>('view', 'song');
    if (isView(v)) store.view.value = v;
  }, []);
  useSignalEffect(() => {
    storage.setPref('view', store.view.value);
  });
  useEffect(() => storage.setPref('drawerTab', drawerTab), [drawerTab]);
  useEffect(() => storage.setPref('drawerTall', drawerTall), [drawerTall]);
  useEffect(() => storage.setPref('dockOpen', dockOpen), [dockOpen]);

  useEffect(() => {
    onReady?.();
    return app.onNotice((n) => toast(n.text, { tone: n.tone, ms: n.tone === 'ok' ? 3200 : 7000 }));
  }, []);

  /** Bring a view forward without moving focus: the phone's tab, or the wide drawer tab or dock. */
  const revealView = (v: View) => {
    store.view.value = v;
    if (!wideScreen().peek()) return;
    if (v === 'sound') setDrawerTab('sound');
    if (v === 'mix') setDrawerTab('mixer');
    if (v === 'scene') setDockOpen(true);
  };

  /** Show a view: on a phone switch tabs; on a wide screen bring its pane forward and focus it. */
  const showView = (v: View) => {
    revealView(v);
    if (!wideScreen().peek()) return;
    requestAnimationFrame(() => {
      const target =
        v === 'song'
          ? root.current?.querySelector<HTMLElement>('.sg-cell[tabindex="0"]')
          : root.current?.querySelector<HTMLElement>(`[data-pane="${v === 'mix' || v === 'sound' ? 'drawer' : v}"]`);
      target?.focus({ preventScroll: false });
    });
  };

  /**
   * A skip link: bring the view forward and put focus on its region (wide: the editor pane or the
   * drawer; phone: the view's tab panel), so the next Tab enters it. The region, not a control in
   * it, because the views are other builders' and the shell never reaches inside them.
   */
  const skipTo = (v: 'clip' | 'sound') => (e: Event) => {
    e.preventDefault();
    revealView(v);
    requestAnimationFrame(() => {
      const sel = wideScreen().peek() ? `[data-pane="${v === 'sound' ? 'drawer' : v}"]` : `.sh-view--${v}`;
      root.current?.querySelector<HTMLElement>(sel)?.focus({ preventScroll: true });
    });
  };

  const command = (cmd: SongCommand) => {
    switch (cmd) {
      case 'new':
      case 'demos':
      case 'open':
      case 'settings':
      case 'help':
        setDialog(cmd);
        break;
      case 'tour':
        setTourOffer(false);
        setTourOpen(true);
        break;
      case 'save':
        // A copy under a new id, so a second copy never overwrites the first.
        storage.save(libraryCopy(store.song.peek()));
        toast(storage.persistent ? `Saved a copy of "${store.song.peek().title}" to the library` : 'Saved for this visit only: this browser is not keeping data');
        break;
      case 'export':
        openExport('sound');
        break;
      case 'play':
        ensureSound(app);
        setPlayOpen(true);
        break;
      case 'undo':
        store.undo();
        break;
      case 'redo':
        store.redo();
        break;
      case 'loop':
        ensureSound(app);
        store.toggleLoop();
        break;
    }
  };

  // Shortcuts work once the studio is started (the overlay owns the keyboard before that).
  useEffect(() => {
    if (!started) return undefined;
    return installShortcuts((a: ShortcutAction) => {
      switch (a.type) {
        case 'play':
          togglePlay(app);
          break;
        case 'undo':
          store.undo();
          break;
        case 'redo':
          store.redo();
          break;
        case 'loop':
          command('loop');
          break;
        case 'help':
          setDialog('help');
          break;
        case 'view':
          showView(a.view);
          break;
      }
    });
  }, [started]);

  function openExport(card: ExportCard) {
    setExportFocus(card);
    setExportOpen(true);
  }
  /** The dock's and the scene view's way into the shell's own play mode and export dialog. */
  const sceneProps = {
    onPlayMode: () => {
      setSceneOpen(false);
      command('play');
    },
    onRecord: () => {
      setSceneOpen(false);
      openExport('video');
    },
  };

  const finishStart = (withSound: boolean) => {
    setStarted(true);
    if (!withSound) toast('Sound is off. Press play to try again.', { tone: 'warn', ms: 5000 });
    // The tour is offered once, never over a song a share link opened (T20's decision log).
    if (shouldOffer({ offered: storage.getPref(TOUR_OFFERED_PREF, false), shared: app.shared })) {
      storage.setPref(TOUR_OFFERED_PREF, true);
      setTourOffer(true);
    }
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>('.tb-play')?.focus({ preventScroll: true }));
  };

  const view = store.view.value;
  const V = views;

  return (
    <>
      <div ref={root} class={`sh ${wide ? 'sh--wide' : 'sh--narrow'}`} inert={!started} aria-hidden={!started || undefined}>
        <div class="sh-skips">
          <a class="sh-skip" href="#" onClick={skipTo('clip')}>
            Skip to the editor
          </a>
          <a class="sh-skip" href="#" onClick={skipTo('sound')}>
            Skip to the sound
          </a>
        </div>
        <TopBar app={app} narrow={!wide} started={started} onCommand={command} />
        {wide ? (
          <main class={`sh-main${drawerTall ? ' sh-main--tall' : ''}`} aria-label="Studio">
            <div class="sh-left">
              <Slot pane="song" label="Song" class="sh-song">
                <SongView app={app} onEditNotes={() => showView('clip')} />
              </Slot>
              <section class={`sh-dock${dockOpen ? ' sh-dock--open' : ''}`} aria-label="Scene">
                <button type="button" class="sh-dock__bar" aria-expanded={dockOpen} onClick={() => setDockOpen(!dockOpen)}>
                  <Icon name="sparkle" size={14} />
                  <span class="ag-caps">Scene</span>
                  <Icon name={dockOpen ? 'chevronDown' : 'chevronUp'} size={14} class="sh-dock__chev" />
                  <span class="ag-visually-hidden">{dockOpen ? 'Hide the scene' : 'Show the scene'}</span>
                </button>
                {dockOpen && (
                  <div class="sh-dock__body" data-pane="scene" tabIndex={-1}>
                    <V.SceneDock app={app} onOpen={() => setSceneOpen(true)} onPlayMode={sceneProps.onPlayMode} />
                  </div>
                )}
              </section>
            </div>
            <Slot pane="clip" label="Notes" class="sh-editor">
              <V.ClipEditor app={app} />
            </Slot>
            <section class="sh-drawer" aria-label="Sound, mixer and effects" data-pane="drawer" tabIndex={-1}>
              <div class="sh-drawer__bar">
                <Tabs id="drawer" label="Track panels" tabs={DRAWER_TABS} value={drawerTab} onChange={setDrawerTab} />
                <IconButton
                  icon={drawerTall ? 'chevronDown' : 'chevronUp'}
                  label={drawerTall ? 'Make the drawer shorter' : 'Make the drawer taller'}
                  variant="ghost"
                  size="sm"
                  onClick={() => setDrawerTall(!drawerTall)}
                />
              </div>
              {DRAWER_TABS.map((t) => (
                <TabPanel key={t.id} tabsId="drawer" tab={t.id} active={drawerTab === t.id} class="sh-drawer__panel">
                  {drawerTab === t.id && (t.id === 'sound' ? <V.InstrumentPanel app={app} /> : t.id === 'mixer' ? <V.MixerPanel app={app} /> : <V.FxPanel app={app} />)}
                </TabPanel>
              ))}
            </section>
          </main>
        ) : (
          <>
            <main class="sh-main" aria-label="Studio">
              {PHONE_TABS.map((t) => (
                <TabPanel key={t.id} tabsId="view" tab={t.id} active={view === t.id} class={`sh-view sh-view--${t.id}`} tabIndex={-1}>
                  {view === t.id && <PhoneView app={app} views={V} view={t.id} onEditNotes={() => showView('clip')} scene={sceneProps} />}
                </TabPanel>
              ))}
            </main>
            <nav class="sh-tabbar" aria-label="Views">
              <Tabs id="view" label="Views" variant="bar" tabs={PHONE_TABS} value={view} onChange={showView} />
            </nav>
          </>
        )}
      </div>

      {!started && <Start app={app} onDone={finishStart} />}

      {tourOffer && !tourOpen && (
        <TourOffer
          onTake={() => command('tour')}
          onDismiss={() => {
            setTourOffer(false);
            requestAnimationFrame(() => root.current?.querySelector<HTMLElement>('.tb-play')?.focus({ preventScroll: true }));
          }}
        />
      )}
      <Tour open={tourOpen} narrow={!wide} onClose={() => setTourOpen(false)} onView={revealView} />

      {dialog === 'new' && <NewSongDialog app={app} onClose={() => setDialog(null)} />}
      {dialog === 'demos' && <DemosDialog app={app} onClose={() => setDialog(null)} />}
      {dialog === 'open' && <LibraryDialog app={app} onClose={() => setDialog(null)} />}
      {dialog === 'settings' && <SettingsDialog app={app} onClose={() => setDialog(null)} />}
      {dialog === 'help' && <HelpDialog onClose={() => setDialog(null)} />}
      {wide && (
        <Dialog open={sceneOpen} onClose={() => setSceneOpen(false)} title="Scene" size="lg" closeLabel="Close the scene view">
          {sceneOpen && <V.SceneView app={app} {...sceneProps} />}
        </Dialog>
      )}
      <V.ExportDialog app={app} open={exportOpen} focus={exportFocus} onClose={() => setExportOpen(false)} />
      <V.PlayMode app={app} open={playOpen} onClose={() => setPlayOpen(false)} />
      <ToastHost />
    </>
  );
}

function Slot({ pane, label, class: cls, children }: { pane: string; label: string; class?: string; children: ComponentChildren }) {
  return (
    <section class={`sh-slot ${cls ?? ''}`} aria-label={label} data-pane={pane} tabIndex={-1}>
      {children}
    </section>
  );
}

interface PhoneViewProps {
  app: App;
  views: Views;
  view: View;
  onEditNotes: () => void;
  scene: { onPlayMode: () => void; onRecord: () => void };
}

function PhoneView({ app, views: V, view, onEditNotes, scene }: PhoneViewProps) {
  switch (view) {
    case 'song':
      return <SongView app={app} onEditNotes={onEditNotes} />;
    case 'clip':
      return <V.ClipEditor app={app} />;
    case 'sound':
      return <V.InstrumentPanel app={app} />;
    case 'mix':
      return (
        <div class="sh-stack">
          <V.MixerPanel app={app} />
          <V.FxPanel app={app} />
        </div>
      );
    case 'scene':
      return <V.SceneView app={app} onPlayMode={scene.onPlayMode} onRecord={scene.onRecord} />;
  }
}
