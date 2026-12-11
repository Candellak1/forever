import { Sky } from './Sky'
import { usePrefs, useWallPhoto, type Wallpaper } from './prefs'

// Обои чата. «Небо» — живой фон из дома, остальные статичные.
export const wallpapers: { id: Wallpaper; title: string }[] = [
  { id: 'sky', title: 'Небо' },
  { id: 'silk', title: 'Шёлк' },
  { id: 'night', title: 'Ночь' },
  { id: 'hearts', title: 'Сердечки' },
  { id: 'photo', title: 'Своё фото' },
]

export function ChatWallpaper({ kind, preview = false }: { kind?: Wallpaper; preview?: boolean }) {
  const prefs = usePrefs()
  const photo = useWallPhoto()
  const id = kind ?? prefs.wallpaper
  if (id === 'sky') return <Sky live={prefs.live && !preview} density={0.35} className={preview ? 'in-preview' : 'in-chat'} />
  if (id === 'photo' && photo)
    return (
      <div className={`wallpaper wallpaper-photo ${preview ? 'in-preview' : ''}`} aria-hidden>
        <img src={photo} alt="" />
      </div>
    )
  return <div className={`wallpaper wallpaper-${id === 'photo' ? 'silk' : id} ${preview ? 'in-preview' : ''}`} aria-hidden />
}
