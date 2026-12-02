// Личное наполнение подарка хранится вне Git: app/src/private/gift.json (папка в .gitignore).
// Пример файла:
// { "title": "Для моей …", "letter": ["Первый абзац", "Второй абзац"], "signature": "Твой …" }
// Сейчас это локальный прототип: в рабочей версии содержимое придёт с сервера после проверки личной ссылки.

export type GiftContent = { title: string; lead: string; letter: string[]; signature: string }

const fallback: GiftContent = {
  title: 'Для тебя',
  lead: 'Здесь твой маленький подарок. Открой, когда будешь готова.',
  letter: [
    'Здесь появится личное письмо.',
    'Это пространство только для нас двоих: пиши, когда захочется, заглядывай, когда удобно. Здесь всегда тебе рады.',
  ],
  signature: 'С любовью',
}

const found = import.meta.glob<Partial<GiftContent>>('../private/gift.json', { eager: true, import: 'default' })
const local = Object.values(found)[0] ?? {}

export const gift: GiftContent = { ...fallback, ...local }
