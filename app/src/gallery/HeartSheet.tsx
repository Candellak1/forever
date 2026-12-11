import { useEffect, useState, type ReactNode } from 'react'
import { SOLID_HEART_PATH, SolidHeart } from '../brand/Brand'
import './heart-sheet.css'

// Сравнительный лист для сердца на главном (/?sheet=heart, можно &theme=dark).
// Все варианты сами «зажимаются» по кругу: полупрозрачный кружок — это палец.

function Face({ side, name, flash }: { side: 'a' | 'b'; name: string; flash?: boolean }) {
  return (
    <figure className={`hs-avatar ${side} ${flash ? 'flash' : ''}`}>
      <span className="avatar-orbit spin">
        <span className={`avatar-face ${side}`}><span className="avatar-initial">{name[0]}</span></span>
      </span>
      <figcaption>{name}</figcaption>
    </figure>
  )
}

/** Объёмное сердце: градиент, блик и мягкое свечение изнутри. */
export function GlossyHeart({ size = 60 }: { size?: number }) {
  return (
    <svg viewBox="0 0 60 60" width={size} height={size} aria-hidden className="glossy-heart">
      <defs>
        <radialGradient id="gh-fill" cx="38%" cy="30%" r="75%">
          <stop offset="0" stopColor="#ffd3e6" />
          <stop offset=".45" stopColor="#ec7fae" />
          <stop offset="1" stopColor="#b84a80" />
        </radialGradient>
        <radialGradient id="gh-glow" cx="50%" cy="62%" r="45%">
          <stop offset="0" stopColor="#fff2f8" stopOpacity=".75" />
          <stop offset="1" stopColor="#fff2f8" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="gh-shine" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".9" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={SOLID_HEART_PATH} fill="url(#gh-fill)" />
      <path d={SOLID_HEART_PATH} fill="url(#gh-glow)" />
      <ellipse cx="18" cy="15" rx="8" ry="5" fill="url(#gh-shine)" transform="rotate(-28 18 15)" />
      <circle cx="44" cy="14" r="2" fill="#fff" opacity=".7" />
    </svg>
  )
}

function Wave({ delay }: { delay: number }) {
  return (
    <svg className="hs-wave" viewBox="0 0 60 60" style={{ animationDelay: `${delay}s` }} aria-hidden>
      <path d={SOLID_HEART_PATH} />
    </svg>
  )
}

function Card({ letter, title, note, best, children, hold }: { letter: string; title: string; note: string; best?: boolean; children: ReactNode; hold: boolean }) {
  return (
    <section className={`hs-card ${best ? 'best' : ''}`}>
      <header>
        <b>{letter}</b>
        <span>
          <strong>{title}{best && <em> · советую</em>}</strong>
          <small>{note}</small>
        </span>
      </header>
      <div className={`hs-tile pane ${hold ? 'holding' : ''}`}>{children}</div>
      <p className="hs-state">{hold ? 'Палец держит сердце' : 'В покое'}</p>
    </section>
  )
}

const Finger = ({ hold }: { hold: boolean }) => <span className={`hs-finger ${hold ? 'on' : ''}`} aria-hidden />

export function HeartSheet() {
  const [hold, setHold] = useState(false)
  useEffect(() => {
    let timer = 0
    const loop = (next: boolean) => {
      setHold(next)
      timer = window.setTimeout(() => loop(!next), next ? 5200 : 2600)
    }
    timer = window.setTimeout(() => loop(true), 1400)
    return () => window.clearTimeout(timer)
  }, [])

  return (
    <div className="hs-page">
      <header className="hs-head">
        <h1>Сердце на главном</h1>
        <p>Каждый вариант сам «зажимается» по кругу. Бежевый овал поверх — это палец: видно, что остаётся заметным, пока держишь.</p>
      </header>
      <div className="hs-grid">
        <Card letter="0" title="Сейчас" note="Сердце бьётся под пальцем — почти ничего не видно" hold={hold}>
          <div className="pair">
            <Face side="a" name="Сережа" />
            <span className="hs-heart beat"><SolidHeart size={46} /></span>
            <Face side="b" name="Алёнушка" />
          </div>
          <Finger hold={hold} />
        </Card>

        <Card letter="A" title="Волны" note="От сердца расходятся волны-сердечки на всю плитку, плитка светится" hold={hold}>
          <div className="pair">
            <Face side="a" name="Сережа" />
            <span className="hs-heart beat">
              {hold && [0, 0.55, 1.1].map((d) => <Wave key={d} delay={d} />)}
              <SolidHeart size={46} />
            </span>
            <Face side="b" name="Алёнушка" />
          </div>
          <Finger hold={hold} />
        </Card>

        <Card letter="B" title="Ниточка" note="Тук-тук по светящейся ниточке к ней, её аватарка вспыхивает" hold={hold}>
          <div className="pair">
            <Face side="a" name="Сережа" />
            <span className="hs-heart beat"><SolidHeart size={46} /></span>
            <Face side="b" name="Алёнушка" flash={hold} />
          </div>
          <svg className="hs-thread" viewBox="0 0 300 60" preserveAspectRatio="none" aria-hidden>
            <path className="hs-thread-line" d="M60 30 C 110 0, 190 60, 240 30" />
            {hold && <circle className="hs-spark" r="5"><animateMotion dur="1.1s" repeatCount="indefinite" path="M60 30 C 110 0, 190 60, 240 30" /></circle>}
          </svg>
          <Finger hold={hold} />
        </Card>

        <Card letter="C" title="Над пальцем" note="Сердце подпрыгивает над пальцем, растёт и бьётся там" hold={hold}>
          <div className="pair">
            <Face side="a" name="Сережа" />
            <span className="hs-heart lift"><span className="hs-lift-inner"><SolidHeart size={46} /></span></span>
            <Face side="b" name="Алёнушка" />
          </div>
          <Finger hold={hold} />
        </Card>

        <Card letter="D" title="Новое сердце" note="Объёмное: градиент, блик, мягкое свечение. В покое редко «дышит»" hold={hold}>
          <div className="pair">
            <Face side="a" name="Сережа" />
            <span className="hs-heart beat glossy"><GlossyHeart size={58} /></span>
            <Face side="b" name="Алёнушка" />
          </div>
          <Finger hold={hold} />
        </Card>

        <Card letter="E" title="Всё вместе" note="Новое сердце D + волны A + вспышка её аватарки из B" best hold={hold}>
          <div className="pair">
            <Face side="a" name="Сережа" />
            <span className="hs-heart beat glossy">
              {hold && [0, 0.55, 1.1].map((d) => <Wave key={d} delay={d} />)}
              <GlossyHeart size={58} />
            </span>
            <Face side="b" name="Алёнушка" flash={hold} />
          </div>
          <Finger hold={hold} />
        </Card>
      </div>
    </div>
  )
}
