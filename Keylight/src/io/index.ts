export { encode, decode } from './link.ts'
export { parse, serialize, save, restore } from './project.ts'
export { record, canRecord } from './record.ts'

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = name
    document.body.append(a)
    try { a.click() } finally { a.remove() }
  } finally {
    // A queued download can start after the click task, especially on mobile.
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }
}
