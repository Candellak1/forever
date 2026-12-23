import { createContext } from 'react'

// One instance per open chat. Hold compressed previews only, never URL handles,
// decoded bitmaps, or the source of a video. Dropping the chat drops the cache.
const maxBytes = 4 * 1024 * 1024
const maxEntries = 64

export class PreviewCache {
  private entries = new Map<string, Blob>()
  private bytes = 0

  get(key: string) {
    return this.entries.get(key)
  }

  put(key: string, value: Blob) {
    if (!value.size || value.size > maxBytes) return
    this.remove(key)
    while (this.entries.size >= maxEntries || this.bytes + value.size > maxBytes) {
      this.remove(this.entries.keys().next().value!)
    }
    this.entries.set(key, value)
    this.bytes += value.size
  }

  remove(key: string) {
    this.bytes -= this.entries.get(key)?.size ?? 0
    this.entries.delete(key)
  }
}

export const ChatPreviews = createContext<PreviewCache | null>(null)
