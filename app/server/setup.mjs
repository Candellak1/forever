// Создаёт два профиля и две личные ссылки. Ключи печатаются один раз, на диске остаётся только хеш.
// npm run setup -- --url https://адрес-стенда [--names "Имя1,Имя2"] [--reset]
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const DATA = process.env.FOREVER_DATA ?? join(here, 'data')
const CONFIG_FILE = join(DATA, 'config.json')

const args = process.argv.slice(2)
const arg = (name) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}
const base = (arg('--url') ?? `http://localhost:${process.env.PORT ?? 8787}`).replace(/\/$/, '')
const names = (arg('--names') ?? 'Алекс,Мира').split(',').map((s) => s.trim())

if (existsSync(CONFIG_FILE) && !args.includes('--reset')) {
  console.error('Профили уже созданы. Чтобы выдать новые ссылки (старые перестанут работать): npm run setup -- --reset')
  process.exit(1)
}

mkdirSync(DATA, { recursive: true })
const members = ['a', 'b'].map((id, i) => {
  const key = randomBytes(24).toString('base64url')
  return { id, name: names[i] ?? `Участник ${i + 1}`, key, keyHash: createHash('sha256').update(key).digest('hex') }
})
writeFileSync(CONFIG_FILE, JSON.stringify({ members: members.map(({ key, ...m }) => m) }, null, 2))

console.log('\nЛичные ссылки (сохрани их, повторно показать не получится):\n')
for (const m of members) console.log(`  ${m.name}: ${base}/#key=${m.key}`)
console.log('\nНе публикуй ссылки и не добавляй их в Git. Тот, у кого ссылка, входит в этот профиль.\n')
