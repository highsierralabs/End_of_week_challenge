// The song file card: save the song as a small JSON file (`.afterglow.json`), or open one. Opening
// replaces the song in the studio as one undoable step, and a file that is not a song is refused
// with a message that says so.
//
// Before changing: the file is untrusted input. It goes through `songFromFile`, which validates
// and repairs, and anything over MAX_FILE is refused before it is read.

import { useRef, useState } from 'preact/hooks';
import { fileNameFor, saveBlob } from '../../audio';
import { songFromFile, songToFile } from '../../state';
import { Button } from '../kit';
import { type AppLike } from '../scene/app';
import { Card } from './Card';
import { formatBytes } from './format';

/** Far above any real song (a full eight-track song is under 300 KB). */
const MAX_FILE = 4_000_000;

export interface FileCardProps {
  app: AppLike;
  autofocus?: boolean;
}

export function FileCard({ app, autofocus }: FileCardProps) {
  const [status, setStatus] = useState<{ text: string; tone?: 'ok' | 'danger' }>({ text: '' });
  const input = useRef<HTMLInputElement>(null);

  const save = (): void => {
    const song = app.store.song.peek();
    const text = songToFile(song);
    const name = fileNameFor(song.title, 'afterglow.json');
    saveBlob(new Blob([text], { type: 'application/json' }), name);
    setStatus({ text: `Saved ${name} (${formatBytes(text.length)}).`, tone: 'ok' });
  };

  const open = async (file: File): Promise<void> => {
    if (file.size > MAX_FILE) {
      setStatus({ text: `${file.name} is too large to be a song file.`, tone: 'danger' });
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      setStatus({ text: `${file.name} could not be read.`, tone: 'danger' });
      return;
    }
    const song = songFromFile(text);
    if (!song) {
      setStatus({ text: `${file.name} is not an Afterglow song file. Nothing was changed.`, tone: 'danger' });
      return;
    }
    app.store.load(song, { keepHistory: true });
    setStatus({ text: `Opened "${song.title}". Undo brings back the song you had.`, tone: 'ok' });
  };

  return (
    <Card
      id="ag-export-file"
      icon="song"
      title="Song file"
      spec=".afterglow.json"
      lead="Keep a copy of the song on your device to open here later, or open one you saved."
      status={status.text}
      statusTone={status.tone}
      class="ag-xcard--file"
    >
      <div class="ag-xcard__actions">
        <Button variant="lit" tone="accent" size="lg" icon="download" data-autofocus={autofocus ? '' : undefined} onClick={save}>
          Save song file
        </Button>
        <Button variant="solid" size="lg" onClick={() => input.current?.click()}>
          Open song file
        </Button>
        <input
          ref={input}
          class="ag-visually-hidden"
          type="file"
          accept=".json,application/json"
          tabIndex={-1}
          aria-label="Choose a song file to open"
          onChange={(e) => {
            const el = e.currentTarget as HTMLInputElement;
            const file = el.files?.[0];
            el.value = '';
            if (file) void open(file);
          }}
        />
      </div>
    </Card>
  );
}
