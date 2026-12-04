// The scene as a whole from the editor (plan T15): its name, saving it to a file, opening a
// file, and making a share link. No Preact here; the Scene section draws what these return.
//
// The one thing to know before changing anything: the frozen services contract
// (`AppServices`) has `exportScene` and `loadScene` but no scene name, no rename and no file or
// link functions; the store (plan T13) has them. So each function here uses the store's own
// method when the services object carries it, and otherwise does the same through the contract
// with the store's pure functions (files.ts, share.ts). The one thing that has no such second
// way is renaming: without the store's `renameScene` the name is shown but cannot be changed,
// because loading a renamed copy would throw the undo history away.
import { type Scene } from '../../contracts/scene';
import { type AppServices, type Readable } from '../../contracts/ui';
import { downloadText, readSceneFile, sceneFileName, sceneFileText } from '../../state/files';
import { type ShareLink, makeShareLink } from '../../state/share';
import { type SceneRead } from '../../state/types';

/** What the store adds to the contract that the Scene section can use. Every part is optional. */
export interface SceneExtras {
  /** The scene last loaded; its name is the scene's name. */
  readonly loaded?: Readable<Scene>;
  renameScene?(name: string): void;
  saveSceneFile?(): Promise<boolean>;
  openSceneFile?(file: Blob): Promise<SceneRead>;
  shareLink?(): Promise<ShareLink>;
}

/** The services as the editor takes them: the contract, plus whatever of the store's extras came with it. */
export type EditorApp = AppServices & SceneExtras;

type SceneServices = Pick<AppServices, 'exportScene' | 'loadScene'> & SceneExtras;

/** True when the scene can be renamed without losing undo. */
export function canRename(app: SceneExtras): boolean {
  return typeof app.renameScene === 'function' && app.loaded !== undefined;
}

/** A scene's name as typed, made fit: trimmed, at most the 80 characters a scene allows; null when nothing is left. */
export function cleanSceneName(text: string): string | null {
  const name = text.trim().slice(0, 80);
  return name ? name : null;
}

/** Offer the live scene as a file. False when it could not be done. Never rejects. */
export async function saveScene(app: SceneServices): Promise<boolean> {
  try {
    if (app.saveSceneFile) return await app.saveSceneFile();
    const scene = await app.exportScene();
    return downloadText(sceneFileName(scene), sceneFileText(scene));
  } catch {
    return false;
  }
}

/** Load a scene file the visitor picked. The answer says what was repaired, or why it was refused. Never rejects. */
export async function openScene(app: SceneServices, file: Blob): Promise<SceneRead> {
  try {
    if (app.openSceneFile) return await app.openSceneFile(file);
    const read = await readSceneFile(file);
    if (read.ok) app.loadScene(read.scene);
    return read;
  } catch {
    return { ok: false, reason: 'The file could not be read.' };
  }
}

/** A link that opens the live scene, built on the page's address `href`. Null where the browser cannot make one. */
export async function shareScene(app: SceneServices, href: string): Promise<ShareLink | null> {
  try {
    if (app.shareLink) return await app.shareLink();
    return await makeShareLink(await app.exportScene(), href);
  } catch {
    return null;
  }
}

/** What to tell the visitor after a file was opened. */
export function openedMessage(read: SceneRead): { readonly text: string; readonly tone: 'ok' | 'info' | 'danger' } {
  if (!read.ok) return { text: read.reason, tone: 'danger' };
  if (read.repairs.length === 0) return { text: `Opened ${read.scene.name}.`, tone: 'ok' };
  const first = read.repairs[0] ?? '';
  const more = read.repairs.length > 1 ? ` And ${read.repairs.length - 1} more.` : '';
  return { text: `Opened ${read.scene.name}, with repairs. ${first}${more}`, tone: 'info' };
}
