import type { Recording } from '../contracts.ts'

function formats() {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function' ||
      typeof MediaStream === 'undefined') return []
  const formats = [
    'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm',
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4',
  ]
  return formats.filter(type => MediaRecorder.isTypeSupported(type))
}

export function canRecord(canvas: HTMLCanvasElement) {
  return typeof canvas.captureStream === 'function' && formats().length > 0
}

function startRecorder(stream: MediaStream) {
  // isTypeSupported reports general capability. Encoders can still refuse
  // an individual resolution or be busy, so try the remaining formats.
  for (const mimeType of formats()) {
    try {
      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000, audioBitsPerSecond: 160_000 })
      recorder.start(1000)
      return recorder
    } catch { /* Try the next supported encoder. */ }
  }
  throw new Error('No video encoder could start. Try a smaller window or another browser.')
}

export function record(canvas: HTMLCanvasElement, audio: MediaStream, muted = false): Recording {
  if (!canRecord(canvas)) throw new Error('This browser cannot record the stage.')
  const master = audio.getAudioTracks().find(t => t.readyState === 'live')
  if (!master) throw new Error('Start the soundtrack before recording.')
  const stream = canvas.captureStream(30)
  const release = () => stream.getTracks().forEach(t => t.stop())
  let recorder: MediaRecorder
  try {
    if (!stream.getVideoTracks().some(t => t.readyState === 'live')) throw new Error('No picture from the stage.')
    // Ending this clone must never disconnect the music engine.
    const copy = master.clone()
    if (muted) copy.enabled = false
    try { stream.addTrack(copy) } catch (error) { copy.stop(); throw error }
    recorder = startRecorder(stream)
  } catch (error) {
    release()
    throw error
  }

  let finished = false, stopping = false
  let timeout: ReturnType<typeof setTimeout> | undefined
  let bytes = 0
  const chunks: Blob[] = []
  let resolve!: (blob: Blob) => void, reject!: (error: Error) => void
  const result = new Promise<Blob>((ok, fail) => { resolve = ok; reject = fail })
  // MediaRecorder may fail before the caller reaches the end of the loop.
  // Keep its error for stop() without leaking an unhandled rejection.
  void result.catch(() => {})
  function finish(error?: Error) {
    if (finished) return
    finished = true
    clearTimeout(timeout)
    recorder.ondataavailable = recorder.onerror = recorder.onstop = null
    if (recorder.state !== 'inactive') {
      try { recorder.stop() } catch { /* Release the tracks even if stop failed. */ }
    }
    release()
    if (error) reject(error)
    else if (!bytes) reject(new Error('No movie was captured. Try a different browser.'))
    else resolve(new Blob(chunks, { type: chunks[0].type || recorder.mimeType }))
    chunks.length = 0
  }
  recorder.ondataavailable = event => {
    if (!event.data.size) return
    bytes += event.data.size
    if (bytes > 128 * 1024 * 1024) finish(new Error('Recording exceeded the size limit. Try fewer bars.'))
    else chunks.push(event.data)
  }
  recorder.onerror = () => finish(new Error('Video encoding failed. Try another browser.'))
  recorder.onstop = () => finish(stopping ? undefined : new Error('Capture ended before the show finished.'))
  return {
    stop() {
      if (!finished && !stopping) {
        stopping = true
        try {
          recorder.stop()
          timeout = setTimeout(() => finish(new Error('The video encoder did not finish.')), 15_000)
        } catch {
          finish(new Error('Recording stopped unexpectedly. Try again.'))
        }
      }
      return result
    },
    cancel() {
      finish(new Error('Recording cancelled.'))
    },
  }
}
