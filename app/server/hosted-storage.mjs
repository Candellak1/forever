import { Readable } from 'node:stream'

export function hostedStorage(env) {
  const { FOREVER_STORAGE, SUPABASE_URL, SUPABASE_SECRET_KEY } = env
  if (FOREVER_STORAGE === undefined) return null
  if (FOREVER_STORAGE !== 'supabase' || !SUPABASE_URL || !SUPABASE_SECRET_KEY) {
    throw new Error('Настрой FOREVER_STORAGE=supabase, SUPABASE_URL и SUPABASE_SECRET_KEY')
  }

  const origin = new URL(SUPABASE_URL)
  if (origin.protocol !== 'https:' || !origin.hostname.endsWith('.supabase.co') || origin.username || origin.password) {
    throw new Error('SUPABASE_URL должен быть HTTPS-адресом проекта Supabase')
  }

  const statePath = '/rest/v1/forever_state?id=eq.chat'
  const bucketPath = '/storage/v1/object'
  let revision

  async function request(path, options = {}) {
    const response = await fetch(new URL(path, origin), {
      ...options,
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
      headers: { apikey: SUPABASE_SECRET_KEY, ...options.headers },
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error(`Supabase: HTTP ${response.status}`)
    }
    return response
  }

  return {
    async load() {
      const response = await request(statePath + '&select=revision,state')
      const [row] = await response.json()
      if (!row) throw new Error('Запусти hosted-schema.sql в отдельном проекте Supabase')
      if (!Number.isSafeInteger(row.revision) || row.revision < 0) throw new Error('Неизвестная версия чата')
      revision = row.revision
      return row.state
    },
    async save(state) {
      const next = revision + 1
      if (!Number.isSafeInteger(next)) throw new Error('Неизвестная версия чата')
      const response = await request(statePath + '&revision=eq.' + revision + '&select=revision', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', Prefer: 'return=representation' },
        body: JSON.stringify({ state, revision: next }),
      })
      const rows = await response.json()
      if (Array.isArray(rows) && rows.length === 0) throw new Error('Состояние чата обновлено другим процессом')
      if (!Array.isArray(rows) || rows.length !== 1 || rows[0]?.revision !== next) throw new Error('Не подтверждена версия чата')
      revision = rows[0].revision
    },
    async putMedia(file, type, bytes) {
      const response = await request(`${bucketPath}/forever-media/${encodeURIComponent(file)}`, {
        method: 'POST',
        headers: { 'content-type': type, 'x-upsert': 'true', 'cache-control': 'no-store' },
        body: bytes,
      })
      await response.body?.cancel()
    },
    async deleteMedia(file) {
      const response = await request(`${bucketPath}/forever-media/${encodeURIComponent(file)}`, { method: 'DELETE' })
      await response.body?.cancel()
    },
    async getMedia(file) {
      const response = await request(`${bucketPath}/authenticated/forever-media/${encodeURIComponent(file)}`)
      return { size: response.headers.get('content-length'), stream: Readable.fromWeb(response.body) }
    },
  }
}
