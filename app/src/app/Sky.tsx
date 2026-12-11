import { Ambient } from './flow/Ambient'
import { useTheme } from './prefs'
import { dayTime } from './season'

// Живое небо: цвет по времени суток, медленно плывущие пятна света (их размывает стекло)
// и сезонные частицы. Без «Живого фона» остаётся спокойный статичный градиент.
// Общее для дома и чата.
export function Sky({ live, density = 0.5, className = '' }: { live: boolean; density?: number; className?: string }) {
  const theme = useTheme()
  return (
    <div className={`home-sky ${className}`} data-time={dayTime()} aria-hidden>
      <span className="sky-blob b1" />
      <span className="sky-blob b2" />
      <span className="sky-blob b3" />
      {live && <Ambient key={theme} density={density} />}
    </div>
  )
}
