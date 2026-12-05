// Embed mode (plan T32, backlog E8): a page address with `embed=1` shows one scene with almost no
// interface, for an iframe on another site. This file reads the flag and makes the embed code;
// the app shell decides what to leave out (EmbedChrome.tsx is what it shows instead). Pure.
//
// The one thing to know before changing anything: the flag rides along with whatever else the
// address carries (the shared scene, `tier`), so it is read and written with `URLSearchParams`,
// never by cutting strings, and the link back to the full sandbox is the same address without it.

/** The query parameter. */
export const EMBED_PARAM = 'embed';

export interface EmbedOptions {
  /** Keep the time bar's play button (`embed=play`); the plain flag shows the picture alone. */
  readonly controls: boolean;
}

/** The embed options of a page address's query (`location.search`), or null when it is not an embed. */
export function readEmbed(search: string): EmbedOptions | null {
  let value: string | null;
  try {
    value = new URLSearchParams(search).get(EMBED_PARAM);
  } catch {
    return null;
  }
  if (value === null) return null;
  const v = value.trim().toLowerCase();
  if (v === '1' || v === 'true' || v === 'yes' || v === '') return { controls: false };
  if (v === 'play' || v === 'controls') return { controls: true };
  return null;
}

/** The same address with the embed flag set, or taken off with `on` false. */
export function withEmbed(href: string, on: boolean, controls = false): string {
  try {
    const url = new URL(href);
    if (on) url.searchParams.set(EMBED_PARAM, controls ? 'play' : '1');
    else url.searchParams.delete(EMBED_PARAM);
    return url.toString();
  } catch {
    return href;
  }
}

/** Escape text for an HTML attribute in double quotes. */
function attr(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** An iframe that embeds `href` (a link to a scene), sized 16:9 and as wide as its column. */
export function embedCode(href: string, title: string): string {
  const src = withEmbed(href, true);
  return `<iframe src="${attr(src)}" title="${attr(title)}" style="width:100%;aspect-ratio:16/9;border:0" allow="fullscreen; autoplay" loading="lazy"></iframe>`;
}
