// Одна команда, чтобы открыть Forever на телефоне: собирает приложение, запускает сервер
// и бесплатный HTTPS-туннель Cloudflare, затем печатает две личные ссылки и QR-коды.
// npm run phone   (остановить — Ctrl+C)
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const qrcode = require('qrcode-terminal')
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const DATA = process.env.FOREVER_DATA ?? join(root, 'server', 'data')
const PORT = process.env.PORT ?? '8787'
const CLOUDFLARED = process.env.CLOUDFLARED ?? 'cloudflared'
const pink = (s) => `\x1b[38;5;175m${s}\x1b[0m`
const bold = (s) => `\x1b[1m${s}\x1b[0m`

function run(cmd, args) {
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' })
  if (r.status !== 0) process.exit(r.status ?? 1)
}

// 1. cloudflared установлен?
if (spawnSync(CLOUDFLARED, ['--version'], { stdio: 'ignore' }).error) {
  console.error(`\nНе найден cloudflared. На Mac установи его одной командой:\n\n  brew install cloudflared\n\nи запусти npm run phone ещё раз.\n`)
  process.exit(1)
}

// 2. Профили и ссылки — один раз.
if (!existsSync(join(DATA, 'config.json'))) run('node', ['server/setup.mjs'])
if (!existsSync(join(DATA, 'links.json'))) {
  console.error('\nНет server/data/links.json (профили создавались раньше). Создай новые ссылки: npm run setup -- --reset\n')
  process.exit(1)
}
const links = JSON.parse(readFileSync(join(DATA, 'links.json'), 'utf8'))

// 3. Сборка клиента.
console.log(pink('\nСобираю приложение…'))
run('npx', ['vite', 'build', '--logLevel', 'warn'])

// 4. Сервер и туннель.
const children = []
const server = spawn('node', ['server/index.mjs'], { cwd: root, env: { ...process.env, PORT }, stdio: ['ignore', 'inherit', 'inherit'] })
children.push(server)
const tunnel = spawn(CLOUDFLARED, ['tunnel', '--no-autoupdate', '--url', `http://localhost:${PORT}`], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
children.push(tunnel)

const stop = () => {
  children.forEach((c) => c.kill())
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
server.on('exit', (code) => {
  console.error(`\nСервер остановился (код ${code}).`)
  stop()
})

let shown = false
const timer = setTimeout(() => {
  if (!shown) console.error('\nТуннель не ответил за минуту. Проверь интернет или попробуй с VPN/без VPN, затем запусти npm run phone ещё раз.')
}, 60_000)

function onTunnelOutput(chunk) {
  const m = String(chunk).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)
  if (!m || shown) return
  shown = true
  clearTimeout(timer)
  const base = m[0]
  console.log('\n' + bold(pink('forever. открыт для телефона ♡')) + `\n\nАдрес: ${base}\nКомпьютер должен оставаться включённым. Остановить — Ctrl+C.\n`)
  for (const { name, key } of links) {
    const url = `${base}/#key=${key}`
    console.log(bold(`${name}:`) + ` ${url}`)
    qrcode.generate(url, { small: true })
  }
  console.log('Наведи камеру телефона на QR-код или отправь ссылку себе. Первые секунды туннель может отвечать с задержкой.')
  console.log('Адрес меняется при каждом запуске npm run phone — ссылки тогда нужно открыть заново.\n')
}
tunnel.stdout.on('data', onTunnelOutput)
tunnel.stderr.on('data', onTunnelOutput)
tunnel.on('exit', (code) => {
  console.error(`\nТуннель остановился (код ${code}).`)
  stop()
})
