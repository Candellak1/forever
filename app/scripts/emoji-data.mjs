// Собирает полный набор эмодзи по категориям с русскими названиями для поиска.
// Источник названий — emojibase-data (MIT). Картинки — набор Apple из emoji-datasource-apple:
// изображения © Apple, разрешены только для некоммерческого использования (личное приложение на двоих).
// Берём эмодзи до версии 15.0 и только те, для которых есть картинка.
// Запуск: node scripts/emoji-data.mjs → src/chat/{emoji-data,emoji-tones,apple-codes}.json
import { existsSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const ru = require('emojibase-data/ru/compact.json')
const en = require('emojibase-data/en/data.json')
const apple = require('emoji-datasource-apple/emoji.json')
const imgDir = new URL('../node_modules/emoji-datasource-apple/img/apple/64/', import.meta.url)

const codes = new Set(apple.filter((e) => e.has_img_apple).map((e) => e.image.replace('.png', '')))
const code = (ch) => [...ch].map((c) => c.codePointAt(0).toString(16).padStart(4, '0')).join('-')
// Картинка с FE0F или без него — набор Apple называет файлы по-разному.
const imageFor = (ch) => [code(ch), code(ch.replace(/️/g, ''))].find((c) => codes.has(c) && existsSync(new URL(c + '.png', imgDir)))

const version = new Map(en.map((e) => [e.hexcode, e.version ?? 0]))
const groups = [[0, 'Смайлы'], [1, 'Люди'], [3, 'Природа'], [4, 'Еда'], [5, 'Места'], [6, 'Занятия'], [7, 'Предметы'], [8, 'Символы'], [9, 'Флаги']]
const out = groups.map(([g, title]) => ({
  title,
  list: ru
    .filter((e) => e.group === g && (version.get(e.hexcode) ?? 99) <= 15 && imageFor(e.unicode))
    .sort((a, b) => a.order - b.order)
    .map((e) => [e.unicode, [e.label, ...(e.tags ?? [])].join(' ').toLowerCase()]),
}))
writeFileSync(new URL('../src/chat/emoji-data.json', import.meta.url), JSON.stringify(out))

// Составные эмодзи могут менять сразу два символа. Готовые последовательности берём из набора.
const unicode = (entry) => String.fromCodePoint(...entry.unified.split('-').map(part => parseInt(part, 16)))
const tones = []
for (const emoji of apple) {
  const variants = emoji.skin_variations
  if (!variants || !emoji.has_img_apple) continue
  for (const variant of Object.values(variants)) {
    if (variant.has_img_apple) codes.add(variant.image.replace('.png', ''))
  }
  const row = ['1F3FB', '1F3FC', '1F3FD', '1F3FE', '1F3FF'].map(t => variants[t] ?? variants[t + '-' + t])
  if (row.every(v => v?.has_img_apple && imageFor(unicode(v)))) tones.push([unicode(emoji), ...row.map(unicode)])
}
writeFileSync(new URL('../src/chat/emoji-tones.json', import.meta.url), JSON.stringify(tones))
writeFileSync(new URL('../src/chat/apple-codes.json', import.meta.url), JSON.stringify([...codes].filter((c) => existsSync(new URL(c + '.png', imgDir))).sort()))
console.log(out.map((g) => `${g.title}: ${g.list.length}`).join(', '), '· картинок:', codes.size)
