export type FontCredit = 'cinzel' | 'eb-garamond' | 'im-fell-english';
export async function typeLicences(names: readonly FontCredit[]): Promise<Record<string, string>> {
  const pairs = await Promise.all(
    names.map(async (name) => {
      const r = await fetch('./credits/' + name + '.txt');
      if (!r.ok) throw Error('The font licence could not be included in this print.');
      const text = await r.text();
      if (!text.includes('SIL OPEN FONT LICENSE')) throw Error('The font licence is incomplete.');
      return ['license-' + name, text] as const;
    }),
  );
  return Object.fromEntries(pairs);
}
// XML 1.0 character production. A Unicode-mode expression keeps valid surrogate pairs.
export function xmlText(s: string) {
  return s
    .replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(
      /[<>&"']/g,
      (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!,
    );
}
