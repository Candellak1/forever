// Копирует картинки эмодзи Apple (64 px) в сборку: dist/emoji/apple/<код>.png.
// Картинки не хранятся в Git — берутся из пакета emoji-datasource-apple при сборке.
import { copyFile, mkdir, readFile } from 'node:fs/promises'

const codes = JSON.parse(await readFile(new URL('../src/chat/apple-codes.json', import.meta.url), 'utf8'))
const from = new URL('../node_modules/emoji-datasource-apple/img/apple/64/', import.meta.url)
const to = new URL('../dist/emoji/apple/', import.meta.url)
await mkdir(to, { recursive: true })
await Promise.all(codes.map((c) => copyFile(new URL(c + '.png', from), new URL(c + '.png', to))))
console.log(`эмодзи: ${codes.length} картинок`)
