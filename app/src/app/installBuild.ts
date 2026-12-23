// The worker routes launches to this selection, even after a browser restart.
// Only public, fingerprinted app assets and the HTML shell belong in these caches.
const selection = 'forever-installed'
const prefix = 'forever-manual-'
const marker = '/app-build.json'
export const runningBuild = document.querySelector<HTMLMetaElement>('meta[name="forever-build"]')?.content
export const buildLabel = runningBuild?.slice(0, 8).toUpperCase()
export const fromLegacyButton = location.pathname === '/open'

export async function installBuild(version: string, initial = false) {
  if (!('serviceWorker' in navigator) || !('caches' in window)) return false
  const selected = await caches.open(selection)
  const selectionName = async () => (await selected.match(marker))?.text()
  const previous = await selectionName()
  const name = prefix + version
  if (previous === name && await caches.match('/', { cacheName: name })) return true
  // A background check, a second tab or a cold launch must never replace a selection.
  if (initial && previous && previous !== name) return false

  const signal = AbortSignal.timeout(30000)
  const response = await fetch('/app-shell.json', { cache: 'no-store', signal })
  if (!response.ok) throw new Error('Сборка недоступна')
  const shell = await response.json()
  if (shell.version !== version || !Array.isArray(shell.files) || !shell.files.includes('/') ||
      !shell.files.every((path: unknown) => typeof path === 'string' &&
        (path === '/' || path === '/favicon.svg' || /^\/assets\/[\w.-]+$/.test(path)))) {
    throw new Error('Сборка изменилась')
  }

  const cache = await caches.open(name)
  try {
    await cache.addAll(shell.files.map((url: string) => new Request(url, { cache: 'reload', credentials: 'omit', signal })))
    const index = await cache.match('/')
    if (!index) throw new Error('Нет главной страницы')
    const digest = await crypto.subtle.digest('SHA-256', await index.arrayBuffer())
    const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
    if (hash !== shell.indexHash) throw new Error('Сборка изменилась')
  } catch (error) {
    if (await selectionName() !== name) await caches.delete(name)
    throw error
  }

  // Commit only after the whole download. Leave the previous bundle for open tabs.
  const current = await selectionName()
  if (current !== previous) return current === name
  const older = (await caches.keys()).filter(key =>
    (key.startsWith(prefix) || key.startsWith('forever-shell-')) && key !== name)
  await selected.put(marker, new Response(name))
  const keep = previous ?? older.at(-1)
  await Promise.allSettled(older.filter(key => key !== keep).map(key => caches.delete(key)))
  return true
}
