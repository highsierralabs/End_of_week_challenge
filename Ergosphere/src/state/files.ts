// Scene files: a scene saved as a JSON download and read back from a file the visitor picks.
//
// The one thing to know before changing anything: a file is hostile input exactly as a share
// link is. It is size-capped before it is read and goes through `validateScene`; nothing here
// throws or rejects on a bad file. The file holds the contract's `Scene` as it is, long keys and
// all, so a person can read and edit it; the short keys are for links only.
import { validateScene, type Scene } from '../contracts/scene';
import { type SceneRead } from './types';

/** A scene file larger than this is not read. A full scene is a few tens of kilobytes. */
export const FILE_MAX_BYTES = 2_000_000;

export const FILE_SUFFIX = '.ergosphere.json';

/** A file name for this scene: its name in lower case with anything but letters and digits made a hyphen. */
export function sceneFileName(scene: Scene): string {
  const slug = scene.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return `${slug || 'scene'}${FILE_SUFFIX}`;
}

/** The text of a scene file. */
export function sceneFileText(scene: Scene): string {
  return `${JSON.stringify(scene, null, 1)}\n`;
}

/** The scene in a file's text, repaired where it can be. Never throws. */
export function readSceneText(text: string): SceneRead {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'The file is not a scene file: it could not be read as JSON.' };
  }
  const checked = validateScene(raw);
  if (!checked.usable) return { ok: false, reason: 'The file does not hold a scene.' };
  return { ok: true, scene: checked.scene, repairs: checked.repairs };
}

/** The scene in a file the visitor picked. Never rejects. */
export async function readSceneFile(file: Blob): Promise<SceneRead> {
  try {
    if (file.size > FILE_MAX_BYTES) return { ok: false, reason: 'The file is too large to be a scene file.' };
    return readSceneText(await file.text());
  } catch {
    return { ok: false, reason: 'The file could not be read.' };
  }
}

/** Hand the visitor a text file to save. False where there is no page to do it from. */
export function downloadText(name: string, text: string): boolean {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') return false;
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  // The download starts from the click; the address is released once the browser has had time to take it.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}
