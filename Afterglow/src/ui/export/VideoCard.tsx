// The video card: record the scene and the music together while the song plays once, at a chosen
// size, with a title card in the first seconds. Recording happens in real time, so the card says
// how long it will take before it starts, shows the time recorded against the whole while it
// runs, and offers both "stop and save" and "cancel".
//
// Before changing: the recording job lives in jobs.ts and outlives this card's render; the card
// mounts the job's preview canvas (the very canvas being recorded) into its frame and must hand
// it back untouched, since the recorder is reading it.

import { useEffect, useRef, useState } from 'preact/hooks';
import { canRecordVideo } from '../../audio';
import { SCENES } from '../../viz';
import { Button, Progress, Segmented } from '../kit';
import { type AppLike } from '../scene/app';
import { resolveScene } from '../scene/sceneMath';
import { Card, RangePicker, useKeepFocus } from './Card';
import { type ExportRange, aboutTime, formatBytes, formatTime, rangeSeconds } from './format';
import { type VideoJob, videoFormatName } from './jobs';
import { isBusy, recordFraction } from './recording';
import { VIDEO_FPS, VIDEO_SIZES, VIDEO_TAIL_SECONDS, videoBytes, videoSize } from './video';

const SCENE_IDS = SCENES.map((s) => s.id);

/** The preview frame's size in CSS px: the video's shape, fitted into a 240 by 180 box. */
function previewBox(width: number, height: number): { width: string; height: string } {
  const k = Math.min(240 / width, 180 / height);
  return { width: `${Math.round(width * k)}px`, height: `${Math.round(height * k)}px` };
}

export interface VideoCardProps {
  app: AppLike;
  job: VideoJob;
  autofocus?: boolean;
}

export function VideoCard({ app, job, autofocus }: VideoCardProps) {
  const song = app.store.song.value;
  const selected = Math.max(0, song.sections.findIndex((s) => s.id === app.store.selection.value.sectionId));
  const [scene, setScene] = useState(() => resolveScene(song.viz.scene, SCENE_IDS));
  const [sizeId, setSizeId] = useState('720p');
  const [range, setRange] = useState<ExportRange>({ kind: 'song' });
  const effective: ExportRange = range.kind === 'section' ? { ...range, section: selected } : range;
  const size = videoSize(sizeId);
  const seconds = rangeSeconds(song, effective) + VIDEO_TAIL_SECONDS;
  const s = job.state.value;
  const busy = isBusy(s);
  const preview = job.preview.value;
  const frame = useRef<HTMLDivElement>(null);
  const root = useKeepFocus(s.phase);
  const supported = canRecordVideo();
  const format = videoFormatName();

  // Mount the recorder's canvas into the preview frame while there is one.
  useEffect(() => {
    const host = frame.current;
    if (!host || !preview) return undefined;
    host.appendChild(preview);
    return () => {
      if (preview.parentNode === host) host.removeChild(preview);
    };
  }, [preview]);

  if (!supported) {
    return (
      <Card id="ag-export-video" icon="video" title="Video" lead="This browser cannot record video of the scene. You can still download the sound as a WAV above.">
        <div class="ag-xcard__actions">
          <Button
            variant="solid"
            size="lg"
            icon="wave"
            onClick={() => document.querySelector<HTMLButtonElement>('#ag-export-sound .ag-btn--lit')?.focus()}
          >
            Go to the WAV download
          </Button>
        </div>
      </Card>
    );
  }

  let status = '';
  let tone: 'ok' | 'danger' | 'warn' | undefined;
  if (s.phase === 'done') {
    status = `Saved ${s.fileName} (${formatBytes(s.bytes)}, ${formatTime(s.seconds)}).`;
    tone = 'ok';
  } else if (s.phase === 'failed') {
    status = `The recording stopped: ${s.message}`;
    tone = 'danger';
  } else if (s.phase === 'cancelled') {
    status = 'Recording cancelled. Nothing was saved.';
  }
  if (job.hiddenWarning.value && (busy || s.phase === 'done')) {
    status = `${status} The tab was hidden for a while, so the picture held still then. Record again with the tab in front for a smooth video.`.trim();
    tone = 'warn';
  }

  let work = '';
  if (s.phase === 'preparing') work = 'Getting ready to record';
  else if (s.phase === 'recording') work = `Recording ${formatTime(s.elapsed)} of ${formatTime(s.expected)}`;
  else if (s.phase === 'tail') work = `The song has ended. Recording ${VIDEO_TAIL_SECONDS} s more while the echoes fade`;
  else if (s.phase === 'saving') work = 'Finishing the file';

  const showPreview = preview !== null && (busy || s.phase === 'done');

  return (
    <Card
      id="ag-export-video"
      rootRef={root}
      icon="video"
      title="Video"
      spec={`${format || 'Video'}, ${VIDEO_FPS} fps, with sound`}
      lead={
        <>
          Records the scene and the music together while the song plays, in real time: this one takes{' '}
          <strong class="ag-xcard__em">{aboutTime(seconds)}</strong>, and you will hear it. Keep this tab in front while it records.
        </>
      }
      status={status}
      statusTone={tone}
      class="ag-xcard--video"
    >
      <div class="ag-xvideo">
        <div class="ag-xvideo__options">
          <Segmented
            label="Scene"
            caption
            ariaLabel="Video scene"
            options={SCENES.map((sc) => ({ value: sc.id, label: sc.label }))}
            value={scene}
            onChange={setScene}
            disabled={busy}
          />
          <Segmented
            label="Size"
            caption
            ariaLabel="Video size"
            options={VIDEO_SIZES.map((v) => ({ value: v.id, label: v.label }))}
            value={sizeId}
            onChange={setSizeId}
            disabled={busy}
          />
          <RangePicker name="Video" song={song} section={selected} value={effective} onChange={setRange} disabled={busy} />
        </div>
        <div class="ag-xvideo__frame-wrap">
          <div
            class={`ag-xvideo__frame${showPreview ? ' ag-xvideo__frame--live' : ''}`}
            style={previewBox(size.width, size.height)}
          >
            <div ref={frame} class="ag-xvideo__mount" />
            {!showPreview && (
              <span class="ag-xvideo__dims ag-num">
                {size.width} x {size.height}
              </span>
            )}
          </div>
          <span class="ag-xvideo__caption">
            {size.detail}, <span class="ag-num">{formatTime(seconds)}</span>, about <span class="ag-num">{formatBytes(videoBytes(size, seconds))}</span>
          </span>
        </div>
      </div>
      {effective.kind === 'section' && (
        // Review finding B7, deferred: the engine cannot yet play a section a set number of times
        // and end, so a looped video is cut by the clock and can catch the next pass's first beat.
        <p class="ag-xcard__note">
          A looped section is cut by the clock, so the end of the video may catch the first beat of the next time through.
        </p>
      )}
      {busy ? (
        <div class="ag-xwork">
          <Progress value={recordFraction(s)} label="Recording the video" tone="danger" />
          <div class="ag-xwork__row">
            <span class="ag-xwork__text">
              {(s.phase === 'recording' || s.phase === 'tail') && <span class="ag-xrec-dot" aria-hidden="true" />}
              {work}
            </span>
            {(s.phase === 'recording' || s.phase === 'tail') && (
              <span class="ag-xwork__buttons">
                <Button variant="solid" icon="stop" onClick={() => job.stop()}>Stop and save</Button>
                <Button variant="ghost" icon="close" onClick={() => job.cancel()}>Cancel</Button>
              </span>
            )}
            {s.phase === 'preparing' && <Button variant="ghost" icon="close" onClick={() => job.cancel()}>Cancel</Button>}
          </div>
        </div>
      ) : (
        <div class="ag-xcard__actions">
          <Button
            variant="lit"
            tone="danger"
            size="lg"
            icon="record"
            data-autofocus={autofocus ? '' : undefined}
            onClick={() => void job.start({ scene, size, range: effective })}
          >
            Record video
          </Button>
          {s.phase === 'done' && <Button variant="ghost" onClick={() => job.saveAgain()}>Save again</Button>}
        </div>
      )}
    </Card>
  );
}
