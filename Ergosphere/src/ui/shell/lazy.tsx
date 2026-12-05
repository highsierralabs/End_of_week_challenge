// Panels and tool palettes whose code loads on first use (plan T14 Rev 5, backlog D6). The shell
// draws every tab and tool button from the registry's manifest (src/registry/lazy.ts); a panel's
// component, and a tool's code, arrive when the visitor first opens them.
//
// The one thing to know before changing anything: nothing loads before the first picture is on
// screen (`firstPictureShown`), so the bytes and the main thread go to the picture first. A panel
// open at boot (the catalog on a first visit) shows "Loading" until then. The definitions made
// here are the shell's `PanelDef` and `ToolDef`, so Shell.tsx hosts them as it hosts any other.
import { type FunctionComponent, h } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { type AppServices, type PanelDef, type Tool, type ToolDef } from '../../contracts/ui';
import type { LazyRegistry } from '../../registry/lazy-core';
import type { PanelEntry, ToolEntry } from '../../registry/manifest';
import { Button } from '../kit/Button';

/** If the first picture never comes (a fault), the panels load after this long anyway, milliseconds. */
const GATE_MAX_MS = 20_000;

let open: () => void = () => {};
let gateOpen = false;
let armed = false;
const gate = new Promise<void>((resolve) => {
  open = () => {
    gateOpen = true;
    resolve();
  };
});

/** Called once the first picture is drawn: from now on panels and tools load when asked for. */
export function firstPictureShown(): void {
  open();
}

/** Resolves once loading is allowed (immediately after the first picture). */
export function afterFirstPicture(): Promise<void> {
  if (gateOpen) return Promise.resolve();
  if (!armed) {
    armed = true;
    setTimeout(open, GATE_MAX_MS);
  }
  return gate;
}

/**
 * A view whose module loads after the first picture (the touch controls, the sound button): it
 * draws nothing until then. `load` is called once, however many times the view is mounted.
 */
export function lazyView<P extends object>(load: () => Promise<FunctionComponent<P>>): FunctionComponent<P> {
  let got: FunctionComponent<P> | null = null;
  let pending: Promise<FunctionComponent<P>> | null = null;
  return function LazyView(props: P) {
    const [view, setView] = useState<FunctionComponent<P> | null>(() => got);
    useEffect(() => {
      if (view) return undefined;
      let live = true;
      pending ??= afterFirstPicture().then(load).then((c) => (got = c));
      pending.then((c) => { if (live) setView(() => c); }, (e: unknown) => {
        pending = null;
        console.error(e);
      });
      return () => { live = false; };
    }, []);
    return view ? h(view, props) : null;
  };
}

const describe = (e: unknown): string => (e instanceof Error ? e.message : String(e));

type AppProps = { readonly app: AppServices };

/**
 * Rev 9 (visitor QA): icons the shell draws for panels whose own definition names an icon another
 * panel or tool already uses. Missions and Photo and clip both named `target`, as does the Select
 * tool, so three different things looked alike in the tab bar. The owners (plans T30 and T32) may
 * name these icons themselves; until then the shell does it.
 */
export const PANEL_ICONS: Readonly<Record<string, string>> = { missions: 'flag', capture: 'camera' };

/** A panel of the manifest whose component loads the first time it is shown. */
export function lazyPanelDef(source: PanelEntry, registry: LazyRegistry): PanelDef {
  const icon = PANEL_ICONS[source.id];
  const entry: PanelEntry = icon !== undefined ? { ...source, icon } : source;
  function LazyPanel({ app }: AppProps) {
    const [def, setDef] = useState<PanelDef | null>(() => registry.loadedPanel(entry.id));
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
      if (def) return undefined;
      let live = true;
      afterFirstPicture()
        .then(() => registry.loadPanel(entry.id))
        .then((loaded) => { if (live) setDef(loaded); }, (e: unknown) => { if (live) setError(describe(e)); });
      return () => { live = false; };
    }, [attempt]);
    if (def) return h(def.component as FunctionComponent<AppProps>, { app });
    if (error !== null) {
      return (
        <div class="eg-panel-error" role="alert">
          <span>This panel could not be loaded: {error}</span>
          <div><Button onClick={() => { setError(null); setAttempt((n) => n + 1); }}>Try again</Button></div>
        </div>
      );
    }
    return <p class="eg-lazy" role="status">Loading</p>;
  }
  return { ...entry, component: LazyPanel };
}

/**
 * A tool of the manifest. `create` works once the tool's code is in (`registry.loadTool`); the
 * shell loads it first when the visitor takes the tool up (src/app/boot.ts). The palette, if the
 * tool has one, is the loaded tool's own.
 */
export function lazyToolDef(entry: ToolEntry, registry: LazyRegistry): ToolDef {
  const loaded = (): ToolDef => {
    const def = registry.loadedTool(entry.id);
    if (!def) throw new Error(`The ${entry.title} tool has not loaded yet.`);
    return def;
  };
  function LazyPalette({ app }: AppProps) {
    const def = registry.loadedTool(entry.id);
    return def?.palette ? h(def.palette as FunctionComponent<AppProps>, { app }) : null;
  }
  return {
    id: entry.id,
    title: entry.title,
    order: entry.order,
    ...(entry.icon !== undefined ? { icon: entry.icon } : {}),
    create: (app: AppServices): Tool => loaded().create(app),
    ...(entry.palette ? { palette: LazyPalette } : {}),
  };
}
