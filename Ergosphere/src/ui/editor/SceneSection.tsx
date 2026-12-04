// The scene as a whole (plan T15): its name, saving it to a file, opening a file, a share link,
// going back to the scene as loaded, and starting a blank one.
//
// The one thing to know before changing anything: resetting and starting a blank scene load a
// scene, and a load clears the undo history, so both ask first; everything else here can be
// undone or loses nothing. A share link holds the whole scene in the page address after the #
// sign and nothing is sent anywhere, which the visitor is told. If the link cannot be put on
// the clipboard it is shown in a box to copy by hand, never dropped.
import { useEffect, useRef, useState } from 'preact/hooks';
import { type Scene } from '../../contracts/scene';
import { type Readable } from '../../contracts/ui';
import { openOwn } from '../catalog/open';
import { Button, Dialog, toast, useReadable } from '../kit';
import { type EditorContext } from './context';
import { Fine, TextField } from './fields';
import { KIND_LABEL } from './Inspector';
import { constant } from './live';
import { canRename, cleanSceneName, openScene, openedMessage, saveScene, shareScene } from './scene-io';

const NO_SCENE: Readable<Scene | null> = constant(null);

/** "3 bodies: 1 black hole, 2 stars", for the line under the name. */
function summaryOf(kinds: readonly string[]): string {
  if (kinds.length === 0) return 'No bodies yet.';
  const counts = new Map<string, number>();
  for (const k of kinds) counts.set(k, (counts.get(k) ?? 0) + 1);
  const parts = [...counts].map(([label, n]) => `${n} ${label.toLowerCase()}${n === 1 ? '' : 's'}`);
  return `${kinds.length} ${kinds.length === 1 ? 'body' : 'bodies'}: ${parts.join(', ')}.`;
}

export function SceneSection({ ctx }: { readonly ctx: EditorContext }) {
  const { app } = ctx;
  const items = useReadable(ctx.items);
  const loaded = useReadable<Scene | null>(app.loaded ?? NO_SCENE);
  // Without the store's `loaded`, the name is read from an export when the section is shown.
  const [exported, setExported] = useState<string | null>(null);
  useEffect(() => {
    if (app.loaded) return undefined;
    let live = true;
    app.exportScene().then((scene) => { if (live) setExported(scene.name); }, () => undefined);
    return () => { live = false; };
  }, [app]);
  const name = loaded?.name ?? exported ?? '';

  const [confirm, setConfirm] = useState<'reset' | 'blank' | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const save = async (): Promise<void> => {
    setBusy(true);
    const ok = await saveScene(app);
    setBusy(false);
    if (ok) toast('The scene was saved as a file.', { tone: 'ok' });
    else toast('The scene could not be saved as a file here.', { tone: 'danger' });
  };
  const open = async (picked: File | undefined): Promise<void> => {
    if (!picked) return;
    setBusy(true);
    const message = openedMessage(await openScene(app, picked));
    setBusy(false);
    toast(message.text, { tone: message.tone });
    // The same file can be picked again later: clear what the input remembers.
    if (file.current) file.current.value = '';
  };
  const share = async (): Promise<void> => {
    setBusy(true);
    const made = await shareScene(app, window.location.href);
    setBusy(false);
    if (!made) {
      toast('This browser cannot make a share link. Save the scene as a file instead.', { tone: 'danger' });
      return;
    }
    let copied = false;
    try {
      await navigator.clipboard.writeText(made.url);
      copied = true;
    } catch {
      copied = false;
    }
    if (!copied) setLink(made.url);
    else if (made.tooLong) toast(`Link copied, but it is long (${made.length} characters) and some apps cut long links. A scene file is safer.`);
    else toast('Link copied. It holds the whole scene; nothing was sent anywhere.', { tone: 'ok' });
  };
  const go = (): void => {
    if (confirm === 'reset') app.reset();
    else if (confirm === 'blank') openOwn(app, ctx.scenarios);
    setConfirm(null);
  };

  return (
    <div class="ed-scene">
      {canRename(app)
        ? <TextField label="Scene name" value={name} onCommit={(text) => { const next = cleanSceneName(text); if (next) app.renameScene?.(next); }} />
        : <p class="ed-scene__name"><span class="ed-text__label">Scene name</span><span>{name || 'Untitled'}</span></p>}
      <Fine>{summaryOf(items.map((i) => KIND_LABEL[i.kind]))}</Fine>

      <div class="ed-actions ed-actions--stack">
        <Button onClick={() => { void save(); }} disabled={busy}>Save to a file</Button>
        <Button onClick={() => file.current?.click()} disabled={busy}>Open a file</Button>
        <Button icon="link" onClick={() => { void share(); }} disabled={busy}>Copy a share link</Button>
      </div>
      <input
        ref={file}
        type="file"
        accept=".json,application/json"
        hidden
        aria-label="Scene file to open"
        tabIndex={-1}
        onChange={(e) => { void open(e.currentTarget.files?.[0]); }}
      />
      <Fine>A share link holds the whole scene in the address itself. Nothing is sent anywhere.</Fine>

      <div class="ed-actions ed-actions--stack ed-scene__danger">
        <Button icon="reset" onClick={() => setConfirm('reset')}>Reset the scene</Button>
        <Button icon="plus" onClick={() => setConfirm('blank')}>New blank scene</Button>
      </div>

      <Dialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm === 'blank' ? 'Start a blank scene?' : 'Reset the scene?'}
        actions={(
          <>
            <Button onClick={() => setConfirm(null)} autofocus>Cancel</Button>
            <Button variant="danger" onClick={go}>{confirm === 'blank' ? 'Start blank' : 'Reset'}</Button>
          </>
        )}
      >
        <p class="ed-dialog__text">
          {confirm === 'blank'
            ? 'This replaces everything in the scene with one black hole for you to change.'
            : 'This puts the scene back as it was when it was opened.'}
          {' '}Undo cannot bring the present scene back. Save it to a file first if you want to keep it.
        </p>
      </Dialog>

      <Dialog
        open={link !== null}
        onClose={() => setLink(null)}
        title="Share link"
        actions={<Button onClick={() => setLink(null)}>Done</Button>}
      >
        <p class="ed-dialog__text">The link could not be put on the clipboard. Copy it from here:</p>
        <input
          class="ed-text__input ed-scene__link"
          type="text"
          readOnly
          aria-label="Share link"
          value={link ?? ''}
          data-autofocus=""
          onFocus={(e) => e.currentTarget.select()}
        />
      </Dialog>
    </div>
  );
}
