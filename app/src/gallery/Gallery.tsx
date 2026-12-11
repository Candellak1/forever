import { useEffect } from 'react'
import { InfinityMark, Wordmark } from '../brand/Brand'
import { ChatScreen, type BubbleVariant } from '../screens/Chat'
import { HomeScreen, type NavVariant } from '../screens/Home'
import { ReactionMenuScreen, ShapesScreen } from '../screens/Extras'
import { HeartSheet } from './HeartSheet'
import './gallery.css'

type Frame = { q: string; caption: string }
type Sheet = { title: string; note: string; rows: Frame[][] }

const both = (make: (theme: 'light' | 'dark') => Frame[]) => [make('light'), make('dark')]
const themeName = { light: 'Rose Milk', dark: 'Midnight Rose' }

export const sheets: Record<string, Sheet> = {
  nav: {
    title: 'Нижнее меню',
    note: 'A — как в макете. B — плавающая капсула с подсветкой раздела. C — только иконки, выбранный раздел раскрывается с подписью.',
    rows: both((t) =>
      (['classic', 'capsule', 'bloom'] as NavVariant[]).map((n, i) => ({
        q: `screen=home&nav=${n}&theme=${t}`,
        caption: `${'ABC'[i]} · ${{ classic: 'Классическое', capsule: 'Капсула', bloom: 'Бутон' }[n]} · ${themeName[t]}`,
      })),
    ),
  },
  bubbles: {
    title: 'Пузырьки чата',
    note: 'A — мягкие, как в макете. B — с хвостиком и группировкой, время в строке. C — воздушные: входящие с тонкой рамкой, свои с лёгким градиентом.',
    rows: both((t) =>
      (['soft', 'tail', 'airy'] as BubbleVariant[]).map((b, i) => ({
        q: `screen=chat&bubbles=${b}&theme=${t}`,
        caption: `${'ABC'[i]} · ${{ soft: 'Мягкие', tail: 'С хвостиком', airy: 'Воздушные' }[b]} · ${themeName[t]}`,
      })),
    ),
  },
  actions: {
    title: 'Реакции и видеокружки',
    note: 'Долгое нажатие на сообщение: панель реакций и действия. Видеокружок: четыре формы на выбор перед записью.',
    rows: [
      [
        { q: 'screen=menu&bubbles=soft&theme=light', caption: 'Меню сообщения · Rose Milk' },
        { q: 'screen=menu&bubbles=soft&theme=dark', caption: 'Меню сообщения · Midnight Rose' },
        { q: 'screen=shapes&theme=light', caption: 'Формы кружка · Rose Milk' },
        { q: 'screen=shapes&theme=dark', caption: 'Формы кружка · Midnight Rose' },
      ],
    ],
  },
  glass: {
    title: '«Стекло» — дополнительная опция',
    note: 'Слева обычное оформление, справа — то же со «стеклом» (включается в настройках).',
    rows: [
      [
        { q: 'screen=home&nav=capsule&theme=light', caption: 'Обычное · Rose Milk' },
        { q: 'screen=home&nav=capsule&theme=light&glass=1', caption: 'Стекло · Rose Milk' },
        { q: 'screen=chat&bubbles=soft&theme=dark', caption: 'Обычное · Midnight Rose' },
        { q: 'screen=chat&bubbles=soft&theme=dark&glass=1', caption: 'Стекло · Midnight Rose' },
      ],
    ],
  },
}

function SheetView({ id }: { id: string }) {
  const sheet = sheets[id]
  return (
    <div className="sheet">
      <header className="sheet-head">
        <Wordmark size={30} />
        <div>
          <h1>{sheet.title}</h1>
          <p>{sheet.note}</p>
        </div>
      </header>
      {sheet.rows.map((row, r) => (
        <div className="sheet-row" key={r}>
          {row.map((f) => (
            <figure key={f.q}>
              <iframe src={`/?${f.q}`} title={f.caption} width={390} height={844} />
              <figcaption>{f.caption}</figcaption>
            </figure>
          ))}
        </div>
      ))}
    </div>
  )
}

function Index() {
  return (
    <main className="index">
      <InfinityMark width={110} />
      <Wordmark size={44} />
      <p className="muted">Варианты дизайна для выбора</p>
      {Object.entries(sheets).map(([id, s]) => (
        <section key={id}>
          <h2>{s.title}</h2>
          <p className="muted">{s.note}</p>
          <ul>
            {s.rows.flat().map((f) => (
              <li key={f.q}>
                <a href={`/?${f.q}`}>{f.caption}</a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  )
}

export function Gallery() {
  const p = new URLSearchParams(location.search)
  const theme = p.get('theme')
  useEffect(() => {
    const root = document.documentElement
    const sys = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => (root.dataset.theme = theme === 'light' || theme === 'dark' ? theme : sys.matches ? 'dark' : 'light')
    apply()
    sys.addEventListener('change', apply)
    return () => sys.removeEventListener('change', apply)
  }, [theme])

  const glass = p.get('glass') === '1'
  const sheet = p.get('sheet')
  if (sheet === 'heart') return <HeartSheet />
  if (sheet && sheets[sheet]) return <SheetView id={sheet} />
  switch (p.get('screen')) {
    case 'home':
      return <HomeScreen nav={(p.get('nav') as NavVariant) ?? 'classic'} glass={glass} />
    case 'chat':
      return <ChatScreen variant={(p.get('bubbles') as BubbleVariant) ?? 'soft'} glass={glass} />
    case 'menu':
      return <ReactionMenuScreen variant={(p.get('bubbles') as BubbleVariant) ?? 'soft'} />
    case 'shapes':
      return <ShapesScreen />
    default:
      return <Index />
  }
}
