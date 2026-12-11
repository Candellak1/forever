// Одна команда, чтобы открыть Forever на телефоне: собирает приложение, запускает сервер
// и бесплатный HTTPS-туннель Cloudflare, затем печатает две личные ссылки и QR-коды.
// npm run phone              — туннель Cloudflare (протокол http2, ждём реального подключения)
// npm run phone -- --pinggy  — запасной туннель Pinggy через ssh (бесплатно, сессия до 60 минут)
// npm run phone -- --lhr     — туннель localhost.run через ssh, без установки и регистрации
// npm run phone -- --tuna    — российский туннель tuna.am (нужны установленный tuna и токен из личного кабинета)
// npm run phone -- --url https://адрес — свой туннель уже запущен отдельно: только сервер и QR-коды
// npm run phone -- --lan     — без туннеля, по Wi‑Fi (http): чат работает, камера и микрофон — нет
// Остановить — Ctrl+C.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { networkInterfaces } from 'node:os'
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

const argv = process.argv.slice(2)
const manual = argv.includes('--url') ? argv[argv.indexOf('--url') + 1]?.replace(/\/+$/, '') : undefined
const lan = argv.includes('--lan')
const mode = manual ? 'url' : lan ? 'lan' : argv.includes('--pinggy') ? 'pinggy' : argv.includes('--lhr') ? 'lhr' : argv.includes('--tuna') ? 'tuna' : 'cloudflare'

// Туннели: команда, как найти адрес в выводе и что считать готовностью.
const providers = {
  cloudflare: {
    cmd: CLOUDFLARED,
    args: ['tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', `http://localhost:${PORT}`],
    match: /https:\/\/[a-z0-9-]+\.trycloudflare\.com/,
    ready: /Registered tunnel connection/i,
    missing: 'Не найден cloudflared. Установи: brew install cloudflared',
  },
  pinggy: {
    cmd: 'ssh',
    args: ['-tt', '-p', '443', '-o', 'StrictHostKeyChecking=accept-new', '-o', 'ServerAliveInterval=30', `-R0:localhost:${PORT}`, 'free.pinggy.io'],
    match: /https:\/\/[a-z0-9.-]+\.pinggy\.(link|online)/,
  },
  lhr: {
    cmd: 'ssh',
    args: ['-o', 'StrictHostKeyChecking=accept-new', '-o', 'ServerAliveInterval=30', '-R', `80:localhost:${PORT}`, 'nokey@localhost.run'],
    match: /https:\/\/[a-z0-9-]+\.(lhr\.life|localhost\.run)/,
  },
  tuna: {
    cmd: 'tuna',
    args: ['http', String(PORT)],
    match: /https:\/\/[a-z0-9.-]+\.tuna\.am/,
    missing: 'Не найден tuna. Установи: curl -sSLf https://get.tuna.am | sh, затем сохрани токен из личного кабинета tuna.am',
  },
}

if (mode === 'url' && !/^https:\/\//.test(manual ?? '')) {
  console.error('\nУкажи полный HTTPS-адрес своего туннеля: npm run phone -- --url https://…\n')
  process.exit(1)
}
const provider = providers[mode]
if (provider?.missing && spawnSync(provider.cmd, ['--version'], { stdio: 'ignore' }).error) {
  console.error(`\n${provider.missing}\nили попробуй другой туннель: npm run phone -- --lhr\n`)
  process.exit(1)
}

// Профили и ссылки — один раз.
if (!existsSync(join(DATA, 'config.json'))) run('node', ['server/setup.mjs'])
if (!existsSync(join(DATA, 'links.json'))) {
  console.error('\nНет server/data/links.json (профили создавались раньше). Создай новые ссылки: npm run setup -- --reset\n')
  process.exit(1)
}
const links = JSON.parse(readFileSync(join(DATA, 'links.json'), 'utf8'))

console.log(pink('\nСобираю приложение…'))
run('npx', ['vite', 'build', '--logLevel', 'warn'])

const children = []
const server = spawn('node', ['server/index.mjs'], { cwd: root, env: { ...process.env, PORT, ...(lan ? { FOREVER_HOST: '0.0.0.0' } : {}) }, stdio: ['ignore', 'inherit', 'inherit'] })
children.push(server)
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
function show(base, note = '') {
  if (shown) return
  shown = true
  console.log('\n' + bold(pink('forever. открыт для телефона ♡')) + `\n\nАдрес: ${base}\nКомпьютер должен оставаться включённым. Остановить — Ctrl+C.\n`)
  for (const { name, key } of links) {
    const url = `${base}/#key=${key}`
    console.log(bold(`${name}:`) + ` ${url}`)
    qrcode.generate(url, { small: true })
  }
  console.log('Наведи камеру телефона на QR-код или отправь ссылку себе. Первые секунды туннель может отвечать с задержкой.')
  if (note) console.log(note)
  console.log('')
}

if (mode === 'url') {
  setTimeout(() => show(manual, 'Это адрес твоего туннеля: он должен вести на http://localhost:' + PORT), 800)
} else if (mode === 'lan') {
  const ip = Object.values(networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address
  if (!ip) {
    console.error('\nНе нашёл адрес в Wi‑Fi сети. Подключи Mac к Wi‑Fi и запусти снова.\n')
    stop()
  }
  setTimeout(() => show(`http://${ip}:${PORT}`, 'Телефон должен быть в той же Wi‑Fi сети. Без HTTPS браузер не даст камеру, микрофон и уведомления — проверятся чат, Любовь, Память, Планы и оформление.'), 800)
} else {
  const tunnel = spawn(provider.cmd, provider.args, { cwd: root, stdio: ['pipe', 'pipe', 'pipe'] })
  children.push(tunnel)
  let base = ''
  let connected = !provider.ready
  const timer = setTimeout(() => {
    if (shown) return
    console.error(`\nТуннель ${mode} не дал адрес за 40 секунд — похоже, он недоступен из этой сети.\nПопробуй другой: npm run phone -- --lhr   или   npm run phone -- --tuna   или   npm run phone -- --lan\n`)
  }, 40_000)
  const onOutput = (chunk) => {
    const text = String(chunk)
    for (const line of text.split('\n')) if (/\bERR\b|error|failed|denied|refused/i.test(line)) console.error(pink('туннель: ') + line.trim())
    const m = text.match(provider.match)
    if (m && !base) base = m[0]
    if (provider.ready?.test(text)) connected = true
    if (base && connected) {
      clearTimeout(timer)
      show(base, 'Адрес меняется при каждом запуске — ссылки тогда нужно открыть заново.')
    }
  }
  tunnel.stdout.on('data', onOutput)
  tunnel.stderr.on('data', onOutput)
  tunnel.on('exit', (code) => {
    console.error(`\nТуннель остановился (код ${code}).`)
    stop()
  })
}
