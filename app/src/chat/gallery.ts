type Album = FileSystemDirectoryHandle & {
  values(): AsyncIterable<FileSystemHandle>
  queryPermission(): Promise<PermissionState>
}
export const pickAlbum = (window as Window & { showDirectoryPicker?: () => Promise<Album> }).showDirectoryPicker?.bind(window)

export async function albumHandle(handle?: Album): Promise<Album | undefined> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('forever-album', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('folders')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const store = db.transaction('folders', handle ? 'readwrite' : 'readonly').objectStore('folders')
      const operation = handle ? store.put(handle, 'media') : store.get('media')
      operation.onsuccess = () => resolve(handle ?? operation.result)
      operation.onerror = () => reject(operation.error)
      db.close()
    }
  })
}

export async function albumFiles(album: Album) {
  const files: File[] = []
  for await (const entry of album.values()) {
    if (entry.kind !== 'file') continue
    const file = await (entry as FileSystemFileHandle).getFile()
    if (/^(image|video)\//.test(file.type)) files.push(file)
  }
  return files.sort((a, b) => b.lastModified - a.lastModified)
}
