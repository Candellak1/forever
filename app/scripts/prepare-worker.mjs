import { createHash } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'

const dist = new URL('../dist/', import.meta.url)
const worker = new URL('sw.js', dist)
const source = await readFile(worker, 'utf8')
const index = await readFile(new URL('index.html', dist), 'utf8')
const assets = (await readdir(new URL('assets/', dist))).sort().map(file => '/assets/' + file)
const files = ['/', '/favicon.svg', ...assets]
const version = createHash('sha256')
  .update(source)
  .update(index)
  .update(JSON.stringify(files))
  .digest('hex').slice(0, 16)

const stampedIndex = index.replace('</head>', `<meta name="forever-build" content="${version}"></head>`)
if (stampedIndex === index) throw new Error('В сборке Forever отсутствует </head>')
const indexHash = createHash('sha256').update(stampedIndex).digest('hex')
await writeFile(new URL('index.html', dist), stampedIndex)
const [notes, ...lines] = (await readFile(new URL('../release-notes.txt', import.meta.url), 'utf8')).trim().split(/\r?\n/)
await writeFile(new URL('app-build.json', dist), JSON.stringify({ version, notes, changes: lines.join('\n').trim() }))

await writeFile(new URL('app-shell.json', dist), JSON.stringify({ version, indexHash, files }))
