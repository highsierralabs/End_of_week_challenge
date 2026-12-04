/** Makes short, URL-safe identifiers. Callers importing existing IDs must still check for collisions. */
export function newId(): string {
  const words = new Uint32Array(2);
  try {
    globalThis.crypto.getRandomValues(words);
  } catch {
    for (let i = 0; i < words.length; i++) words[i] = Math.floor(Math.random() * 0x100000000);
  }
  return Array.from(words, word => (word % (36 ** 4)).toString(36).padStart(4, '0')).join('');
}

/** Keep the first occurrence. A collision must terminate even when the randomness source repeats. */
export function claimId(candidate: string, used: Set<string>): string {
  let id = candidate;
  if (!id || used.has(id)) {
    id = newId();
    let sequence = parseInt(id, 36);
    while (used.has(id)) {
      sequence = (sequence + 1) % (36 ** 8);
      id = sequence.toString(36).padStart(8, '0');
    }
  }
  used.add(id);
  return id;
}
