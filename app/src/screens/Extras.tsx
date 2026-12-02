import { Icon, type IconName } from '../ui/Icons'
import { ShapedVideo, shapeNames } from '../ui/ShapedVideo'
import { ChatScreen } from './Chat'
import type { CircleShape } from './data'
import './extras.css'

const reactions = ['❤️', '🥰', '😘', '🤗', '😂', '🥺']
const actions: { icon: IconName; label: string }[] = [
  { icon: 'reply', label: 'Ответить' },
  { icon: 'edit', label: 'Изменить' },
  { icon: 'copy', label: 'Копировать' },
  { icon: 'bookmark', label: 'Сохранить в Память' },
]

// Долгое нажатие на сообщение: чат размыт, сверху панель реакций, снизу действия.
export function ReactionMenuScreen({ variant }: { variant: 'soft' | 'tail' | 'airy' }) {
  return (
    <div className="menu-wrap">
      <ChatScreen variant={variant} typing={false} />
      <div className="menu-backdrop" />
      <div className="menu-stack" role="dialog" aria-label="Действия с сообщением">
        <div className="reaction-bar">
          {reactions.map((r, i) => (
            <button key={r} className="r" style={{ animationDelay: `${i * 30}ms` }} aria-label={`Поставить ${r}`}>
              {r}
            </button>
          ))}
          <button className="r more" aria-label="Другие реакции">
            <Icon name="plus" size={20} />
          </button>
        </div>
        <div className="row out">
          <div className={`bubble out v-${variant} first last lifted`}>
            <span className="text">Слушаю второй раз, улыбаюсь как дурачок</span>
            <span className="meta">08:17</span>
          </div>
        </div>
        <ul className="action-list">
          {actions.map((a) => (
            <li key={a.label}>
              <button>
                {a.label}
                <Icon name={a.icon} size={20} />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

const shapes: CircleShape[] = ['circle', 'heart', 'flower', 'cat']

// Выбор формы видеокружка перед записью.
export function ShapesScreen() {
  return (
    <div className="shapes-screen">
      <header>
        <p className="brand-italic shapes-title">Видеокружок</p>
        <p className="shapes-sub">Выбери форму перед записью</p>
      </header>
      <div className="shape-grid">
        {shapes.map((s, i) => (
          <figure key={s} className={i === 1 ? 'picked' : ''}>
            <ShapedVideo shape={s} size={140} />
            <figcaption>{shapeNames[s]}</figcaption>
          </figure>
        ))}
      </div>
      <div className="record-bar">
        <span className="rec-dot" aria-hidden /> 0:07
        <button className="round-btn big" aria-label="Остановить запись">
          <span className="stop" />
        </button>
        <span className="muted">Отмена</span>
      </div>
    </div>
  )
}
