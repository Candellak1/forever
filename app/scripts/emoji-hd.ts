import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'
import type { Plugin } from 'vite'

// Крупные сообщения, панель выбора и черновик. Изображения © Apple, источник i-amr/Apple-Emojis.
// Запрос выполняется при сборке, клиент получает отдельные PNG со своего сервера.
const revision = 'f0773b903596c361188630325f9ad8e868b4b79d'
const digest = '334eaf0569aa877a97cfc569b8846a592f9624214707c7942d2ba771e957a6de'
const cache = new URL('../node_modules/.cache/forever/', import.meta.url)
const archive = new URL(`emoji-${digest.slice(0, 8)}.zip`, cache)

async function loadArchive() {
  const valid = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex') === digest
  const saved = await readFile(archive).catch(() => null)
  if (saved && valid(saved)) return saved
  const response = await fetch(`https://codeload.github.com/i-amr/Apple-Emojis/zip/${revision}`, {
    signal: AbortSignal.timeout(45_000),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (!valid(bytes)) throw new Error('Контрольная сумма архива не совпала')
  await mkdir(cache, { recursive: true })
  await writeFile(archive, bytes)
  return bytes
}

async function images() {
  const codes: string[] = JSON.parse(await readFile(new URL('../src/chat/apple-codes.json', import.meta.url), 'utf8'))
  const files = unzipSync(await loadArchive(), { filter: file => file.name.includes('/160/emoji-') })
  return new Map(codes.map(code => {
    const key = code.replace(/^0+/, '')
    const prefix = `Apple-Emojis-${revision}/160/emoji-`
    const png = files[prefix + key + '.png'] ?? files[prefix + key.replaceAll('-fe0f', '') + '.png']
    if (!png) throw new Error(`Нет изображения ${code}`)
    return [code + '.png', png]
  }))
}

export function emojiHD(): Plugin {
  let files: Map<string, Uint8Array> | undefined
  return {
    name: 'forever-emoji-hd',
    async config() {
      try {
        files = await images()
      } catch (error) {
        console.warn('Эмодзи 160 px недоступны, используем штатные 64 px.', error)
      }
      return { define: { 'import.meta.env.VITE_EMOJI_HD': Boolean(files) } }
    },
    configureServer(server) {
      server.middlewares.use('/emoji/apple-160/', (req, res, next) => {
        const png = files?.get(req.url?.slice(1) ?? '')
        if (!png) return next()
        res.setHeader('content-type', 'image/png')
        res.end(png)
      })
    },
    async writeBundle({ dir }) {
      if (!files || !dir) return
      const folder = `${dir}/emoji/apple-160`
      await mkdir(folder, { recursive: true })
      await Promise.all(Array.from(files, ([name, png]) => writeFile(`${folder}/${name}`, png)))
      console.log(`Крупные эмодзи: ${files.size} картинок по 160 px`)
    },
  }
}
