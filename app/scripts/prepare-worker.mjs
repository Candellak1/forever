import { createHash } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'

const dist = new URL('../dist/', import.meta.url)
const worker = new URL('sw.js', dist)
const source = await readFile(worker, 'utf8')
const index = await readFile(new URL('index.html', dist), 'utf8')
const indexHash = createHash('sha256').update(index).digest('hex')
const assets = (await readdir(new URL('assets/', dist))).sort().map(file => '/assets/' + file)
const files = ['/', '/favicon.svg', ...assets]
const version = createHash('sha256')
  .update(source)
  .update(index)
  .update(JSON.stringify(files))
  .digest('hex').slice(0, 16)

await writeFile(worker, source.replace(
  'const offlineShell = null',
  () => 'const offlineShell = ' + JSON.stringify({ cache: 'forever-shell-' + version, indexHash, files }),
))
