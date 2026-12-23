import { useCallback } from 'react'

// The editor owns the bytes. Only a mounted preview needs a browser URL.
export function DraftPhoto({ blob, alt }: { blob: Blob; alt: string }) {
  const preview = useCallback((image: HTMLImageElement | null) => {
    if (!image) return
    const url = URL.createObjectURL(blob)
    image.src = url
    return () => URL.revokeObjectURL(url)
  }, [blob])
  return <img ref={preview} alt={alt} />
}
