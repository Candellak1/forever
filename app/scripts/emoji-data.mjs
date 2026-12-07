// Собирает полный набор эмодзи по категориям с русскими названиями для поиска.
// Источник — emojibase-data (MIT). Берём эмодзи до версии 15.0: их показывают iOS 16.4+ и современный Android.
// Запуск: node scripts/emoji-data.mjs → src/chat/emoji-data.json
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
const require = createRequire(import.meta.url)
const ru = require('emojibase-data/ru/compact.json')
const en = require('emojibase-data/en/data.json')
const version = new Map(en.map((e) => [e.hexcode, e.version ?? 0]))
const groups = [[0, 'Смайлы'], [1, 'Люди'], [3, 'Природа'], [4, 'Еда'], [5, 'Места'], [6, 'Занятия'], [7, 'Предметы'], [8, 'Символы'], [9, 'Флаги']]
const out = groups.map(([g, title]) => ({
  title,
  list: ru
    .filter((e) => e.group === g && (version.get(e.hexcode) ?? 99) <= 15)
    .sort((a, b) => a.order - b.order)
    .map((e) => [e.unicode, [e.label, ...(e.tags ?? [])].join(' ').toLowerCase()]),
}))
writeFileSync(new URL('../src/chat/emoji-data.json', import.meta.url), JSON.stringify(out))
console.log(out.map((g) => `${g.title}: ${g.list.length}`).join(', '))
