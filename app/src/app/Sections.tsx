import { AnimatePresence } from 'motion/react'
import { useState } from 'react'
import { FlameCard, GestureGrid, LoveSheet, OpenWhenCard, OpenWhenSheet } from '../love/Love'
import type { Gesture } from '../love/gestures'
import { Wordmark } from '../brand/Brand'
import { PhrasesSection } from './Boxes'

// Разделы пока заполнены основной частью: состав уточним после просмотра.

export function PageHead({ title, sub }: { title: string; sub?: string }) {
  return (
    <header className="page-head">
      <Wordmark size={26} />
      <h1 className="brand-italic page-title">{title}</h1>
      {sub && <p className="page-sub">{sub}</p>}
    </header>
  )
}

export function LoveSection({ onSent }: { onSent?: () => void }) {
  const [picked, setPicked] = useState<Gesture | null>(null)
  const [letters, setLetters] = useState(false)
  return (
    <div className="page">
      <PageHead title="Любовь" sub="Выбери знак внимания. Сначала увидишь, как он выглядит." />
      <GestureGrid onPick={setPicked} />
      <h2 className="section-h">Особенное</h2>
      <FlameCard />
      <OpenWhenCard onOpen={() => setLetters(true)} />
      <PhrasesSection />
      <AnimatePresence>{picked && <LoveSheet key="love" start={picked} onClose={() => setPicked(null)} onSent={onSent} />}</AnimatePresence>
      <AnimatePresence>{letters && <OpenWhenSheet key="letters" onClose={() => setLetters(false)} />}</AnimatePresence>
    </div>
  )
}
