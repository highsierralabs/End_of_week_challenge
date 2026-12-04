// The song file card: save the song as a small JSON file (`.afterglow.json`), or open one. Opening
// replaces the song in the studio as one undoable step, and a file that is not a song is refused
// with a message that says so.
//
// Before changing: the file is untrusted input. It goes through `songFromFile`, which validates
// and repairs, and anything over SONG_FILE_MAX_BYTES is refused before it is read; saving keeps
// to the same limit, so whatever the studio saves it can open again. Reading is asynchronous:
// only the latest choice of file may load or speak (the `choice` count), and while a video is
// recording no file may replace the song under it, checked again once the file has been read.

import { type ReadonlySignal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { fileNameFor, saveBlob } from '../../audio';
import { songFromFile, songToFile } from '../../state';
import { Button } from '../kit';
import { type AppLike } from '../scene/app';
import { Card } from './Card';
import { SONG_FILE_MAX_BYTES, formatBytes, songFileTooLarge } from './format';
import { type RecordState, isBusy } from './recording';

export interface FileCardProps {
  app: AppLike;
  autofocus?: boolean;
  /** The dialog's video job: while it records, the song is not to be replaced. */
  video?: { state: ReadonlySignal<RecordState> };
}

export function FileCard({ app, autofocus, video }: FileCardProps) {
  const [status, setStatus] = useState<{ text: string; tone?: 'ok' | 'danger' }>({ text: '' });
  const input = useRef<HTMLInputElement>(null);
  // Counts file choices; a read applies only if no newer choice was made and the card is mounted.
  const choice = useRef(0);
  useEffect(() => () => {
    choice.current++;
  }, []);
  const recording = video ? isBusy(video.state.value) : false;
  const recordingNow = (): boolean => (video ? isBusy(video.state.peek()) : false);

  const save = (): void => {
    const song = app.store.song.peek();
    const blob = new Blob([songToFile(song)], { type: 'application/json' });
    if (songFileTooLarge(blob.size)) {
      setStatus({
        text: `This song is too large to save as a file (${formatBytes(blob.size)}; the most is ${formatBytes(SONG_FILE_MAX_BYTES)}). Remove clips you do not use and try again.`,
        tone: 'danger',
      });
      return;
    }
    const name = fileNameFor(song.title, 'afterglow.json');
    saveBlob(blob, name);
    setStatus({ text: `Saved ${name} (${formatBytes(blob.size)}).`, tone: 'ok' });
  };

  const open = async (file: File): Promise<void> => {
    const n = ++choice.current;
    if (recordingNow()) {
      setStatus({ text: `A video is recording, so ${file.name} was not opened. Nothing was changed.`, tone: 'danger' });
      return;
    }
    if (songFileTooLarge(file.size)) {
      setStatus({ text: `${file.name} is too large to be a song file.`, tone: 'danger' });
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      if (n === choice.current) setStatus({ text: `${file.name} could not be read.`, tone: 'danger' });
      return;
    }
    // A newer choice, or a closed card, wins: this read is dropped without a word.
    if (n !== choice.current) return;
    if (recordingNow()) {
      setStatus({ text: `A video started recording, so ${file.name} was not opened. Nothing was changed.`, tone: 'danger' });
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
      {recording && <p class="ag-xcard__note">Opening a song file waits until the video is saved or cancelled, since it would change the music being recorded.</p>}
      <div class="ag-xcard__actions">
        <Button variant="lit" tone="accent" size="lg" icon="download" data-autofocus={autofocus ? '' : undefined} onClick={save}>
          Save song file
        </Button>
        <Button variant="solid" size="lg" disabled={recording} onClick={() => input.current?.click()}>
          Open song file
        </Button>
        <input
          ref={input}
          class="ag-visually-hidden"
          type="file"
          accept=".json,application/json"
          tabIndex={-1}
          disabled={recording}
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
