// Turns the modules an `import.meta.glob` found into one sorted list of definitions.
//
// The one thing to know before changing anything: a file that matches a plug-in pattern but
// does not export the expected list is an error that names the file, never a silent skip. A
// feature that quietly failed to register would look like a feature nobody built.

export interface Registered {
  readonly id: string;
  readonly order?: number;
}

/**
 * Every definition exported as the list `exportName` by the given modules (file path to module),
 * sorted by `order` and then `id`. Throws when a module lacks the list, when an entry has no id,
 * or when two entries share an id, naming the files.
 */
export function collect<T extends Registered>(modules: Record<string, unknown>, exportName: string): T[] {
  const out: T[] = [];
  const from = new Map<string, string>();
  for (const file of Object.keys(modules).sort()) {
    const list = (modules[file] as Record<string, unknown> | null | undefined)?.[exportName];
    if (!Array.isArray(list)) throw new Error(`${file}: must export a list named "${exportName}"`);
    for (const def of list as T[]) {
      if (typeof def !== 'object' || def === null || typeof def.id !== 'string' || def.id === '') {
        throw new Error(`${file}: an entry of "${exportName}" has no id`);
      }
      const other = from.get(def.id);
      if (other !== undefined) throw new Error(`${file}: id "${def.id}" is already registered by ${other}`);
      from.set(def.id, file);
      out.push(def);
    }
  }
  return out.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
