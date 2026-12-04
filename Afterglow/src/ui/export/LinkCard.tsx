// The link card: the whole song packed into the address (src/state's share link), to copy, to
// share through the device's share sheet where there is one, or to select and copy by hand.
// Says plainly that nothing is uploaded: the song travels inside the link itself.
//
// Before changing: the link is made again whenever the song changes, and encoding is
// asynchronous, so an older result that arrives late must not replace a newer one (the `seq`
// check); copying is attempted with the Clipboard API, and when the browser refuses, the field is
// selected so the visitor can copy it themselves.

import { useEffect, useRef, useState } from 'preact/hooks';
import { shareUrl } from '../../state';
import { Button } from '../kit';
import { type AppLike } from '../scene/app';
import { Card } from './Card';
import { formatCount } from './format';

/** Links longer than this may be cut by some chat and mail apps. */
const LONG_LINK = 2000;

export interface LinkCardProps {
  app: AppLike;
  /** Where the link points; the current page by default. */
  base?: string;
  autofocus?: boolean;
}

type LinkState = { kind: 'making' } | { kind: 'ready'; url: string } | { kind: 'failed'; message: string };

export function LinkCard({ app, base, autofocus }: LinkCardProps) {
  const song = app.store.song.value;
  const [link, setLink] = useState<LinkState>({ kind: 'making' });
  const [status, setStatus] = useState<{ text: string; tone?: 'ok' | 'warn' }>({ text: '' });
  const seq = useRef(0);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const n = ++seq.current;
    const where = base ?? location.origin + location.pathname;
    shareUrl(song, where).then(
      (url) => {
        if (n === seq.current) setLink({ kind: 'ready', url });
      },
      (e: unknown) => {
        if (n !== seq.current) return;
        const tooBig = e instanceof Error && /too large/i.test(e.message);
        setLink({
          kind: 'failed',
          message: tooBig
            ? 'This song is too large to fit in a link. Save a song file and send that instead.'
            : 'This browser cannot make share links (it lacks compression support). Save a song file instead.',
        });
      },
    );
  }, [song, base]);

  const url = link.kind === 'ready' ? link.url : '';

  const selectField = (): void => {
    const f = field.current;
    if (!f) return;
    f.focus();
    f.select();
  };

  const copy = async (): Promise<void> => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setStatus({ text: 'Link copied. Paste it anywhere to share the song.', tone: 'ok' });
    } catch {
      selectField();
      setStatus({ text: 'This browser would not copy for us. The link is selected: copy it with Ctrl+C, or press and hold it on a phone.', tone: 'warn' });
    }
  };

  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const share = async (): Promise<void> => {
    if (!url) return;
    try {
      await navigator.share({ title: song.title, text: `${song.title}, made with Afterglow`, url });
      setStatus({ text: 'Shared.', tone: 'ok' });
    } catch (e) {
      if ((e as { name?: string }).name !== 'AbortError') setStatus({ text: 'Sharing did not work here. Copy the link instead.', tone: 'warn' });
    }
  };

  return (
    <Card
      id="ag-export-link"
      icon="link"
      title="Link"
      spec={link.kind === 'ready' ? `${formatCount(url.length)} characters` : undefined}
      lead="The whole song is inside the link. Nothing is uploaded: whoever opens it hears this exact song, played in their own browser."
      status={link.kind === 'failed' ? link.message : status.text}
      statusTone={link.kind === 'failed' ? 'danger' : status.tone}
    >
      <label class="ag-xlink">
        <span class="ag-visually-hidden">Share link</span>
        <input
          ref={field}
          class="ag-input ag-xlink__field ag-num"
          type="text"
          readOnly
          value={link.kind === 'making' ? 'Making the link...' : url}
          onFocus={(e) => (e.currentTarget as HTMLInputElement).select()}
          spellcheck={false}
        />
      </label>
      {url.length > LONG_LINK && (
        <p class="ag-xcard__note">A long link: a few chat and mail apps cut links this long. If it does not open, send the song file instead.</p>
      )}
      <div class="ag-xcard__actions">
        <Button variant="lit" tone="accent" size="lg" icon="copy" disabled={!url} data-autofocus={autofocus ? '' : undefined} onClick={() => void copy()}>
          Copy link
        </Button>
        {canShare && (
          <Button variant="solid" size="lg" icon="share" disabled={!url} onClick={() => void share()}>
            Share
          </Button>
        )}
      </div>
    </Card>
  );
}
