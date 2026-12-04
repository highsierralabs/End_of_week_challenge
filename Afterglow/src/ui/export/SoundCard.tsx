// The sound card: download the song, or one section looped, as a WAV rendered by the engine in a
// worker (the same samples the visitor hears). Shows the format and length before, honest
// progress and the time taken during, and the file's name and size after.
//
// Before changing: the render keeps going when the dialog closes (the job lives in jobs.ts) and
// saves the file when done, with a toast; so this card must draw whatever state it finds.

import { useState } from 'preact/hooks';
import { Button, Progress } from '../kit';
import { type AppLike } from '../scene/app';
import { Card, RangePicker, useKeepFocus } from './Card';
import { type ExportRange, WAV_TAIL_SECONDS, formatBytes, formatTime, wavBytes, wavSeconds } from './format';
import { type WavJob } from './jobs';

export interface SoundCardProps {
  app: AppLike;
  job: WavJob;
  autofocus?: boolean;
}

export function SoundCard({ app, job, autofocus }: SoundCardProps) {
  const song = app.store.song.value;
  const selected = Math.max(0, song.sections.findIndex((s) => s.id === app.store.selection.value.sectionId));
  const [range, setRange] = useState<ExportRange>({ kind: 'song' });
  const effective: ExportRange = range.kind === 'section' ? { ...range, section: selected } : range;
  const seconds = wavSeconds(song, effective);
  const s = job.state.value;
  const busy = s.phase === 'rendering';
  const root = useKeepFocus(s.phase);

  let status = '';
  let tone: 'ok' | 'danger' | undefined;
  if (s.phase === 'done') {
    status = `Saved ${s.fileName} (${formatBytes(s.bytes)}) in ${formatTime(s.elapsed)}.`;
    tone = 'ok';
  } else if (s.phase === 'failed') {
    status = `The WAV could not be made: ${s.message}`;
    tone = 'danger';
  } else if (s.phase === 'cancelled') {
    status = 'Cancelled. Nothing was saved.';
  }

  return (
    <Card
      id="ag-export-sound"
      rootRef={root}
      icon="wave"
      title="Sound"
      spec="WAV, 48 kHz, 16-bit stereo"
      lead={
        <>
          <span class="ag-num">{formatTime(seconds)}</span> long, with {WAV_TAIL_SECONDS} s at the end for echoes to fade. About{' '}
          <span class="ag-num">{formatBytes(wavBytes(seconds))}</span>.
        </>
      }
      status={status}
      statusTone={tone}
    >
      <RangePicker name="Sound" song={song} section={selected} value={effective} onChange={setRange} disabled={busy} />
      {busy ? (
        <div class="ag-xwork">
          <Progress value={s.fraction} label="Making the WAV" tone="accent" />
          <div class="ag-xwork__row">
            <span class="ag-xwork__text">
              Making the WAV: <span class="ag-num">{s.fraction === null ? 'starting' : `${Math.round(s.fraction * 100)}%`}</span>,{' '}
              <span class="ag-num">{formatTime(s.elapsed)}</span> so far
            </span>
            <Button variant="ghost" icon="close" onClick={() => job.cancel()}>Cancel</Button>
          </div>
        </div>
      ) : (
        <div class="ag-xcard__actions">
          <Button variant="lit" tone="accent" size="lg" icon="download" data-autofocus={autofocus ? '' : undefined} onClick={() => void job.start(effective)}>
            Download WAV
          </Button>
          {s.phase === 'done' && (
            <Button variant="ghost" onClick={() => job.saveAgain()}>Save again</Button>
          )}
        </div>
      )}
    </Card>
  );
}
