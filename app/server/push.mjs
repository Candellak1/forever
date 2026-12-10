import { createECDH, createHash, ECDH } from 'node:crypto'
import webPush from 'web-push'

const providers = new Set([
  'web.push.apple.com',
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
])

export function pushEndpoint(value) {
  if (typeof value !== 'string' || value.length > 2048) return
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' && providers.has(url.hostname) && !url.port &&
        !url.username && !url.password && !url.hash && url.pathname !== '/') return url.href
  } catch {
    // Invalid endpoint.
  }
}

export function readSubscription(input) {
  const endpoint = pushEndpoint(input?.endpoint)
  const { p256dh, auth } = input?.keys ?? {}
  if (!endpoint || typeof p256dh !== 'string' || typeof auth !== 'string' ||
      !/^[\w-]{87}$/.test(p256dh) || !/^[\w-]{22}$/.test(auth)) return
  try {
    const point = Buffer.from(p256dh, 'base64url')
    if (point[0] !== 4) return
    ECDH.convertKey(point, 'prime256v1')
    return { endpoint, keys: { p256dh, auth } }
  } catch {
    // Invalid P-256 point.
  }
}

export function subscriptionId(endpoint) {
  return createHash('sha256').update(endpoint).digest('hex')
}

export function createPush({ FOREVER_PUSH_SECRET, FOREVER_PUSH_SUBJECT, RENDER_EXTERNAL_URL } = process.env) {
  if (!FOREVER_PUSH_SECRET) return null
  const subject = new URL(FOREVER_PUSH_SUBJECT || RENDER_EXTERNAL_URL || '')
  if (FOREVER_PUSH_SECRET.length < 32 || !['https:', 'mailto:'].includes(subject.protocol)) {
    throw new Error('Для Web Push нужен случайный секрет от 32 символов и публичный HTTPS-адрес или mailto')
  }

  // The host can generate the secret in place. It stays stable across deploys.
  const key = createECDH('prime256v1')
  for (let counter = 0; ; counter++) {
    const candidate = createHash('sha256').update(`forever-web-push-v1:${counter}:${FOREVER_PUSH_SECRET}`).digest()
    try {
      key.setPrivateKey(candidate)
      break
    } catch (error) {
      if (error.code !== 'ERR_CRYPTO_INVALID_KEYTYPE') throw error
    }
  }
  const publicKey = key.getPublicKey().toString('base64url')
  const vapidDetails = {
    subject: subject.href,
    publicKey,
    privateKey: Buffer.from(key.getPrivateKey().toString('hex').padStart(64, '0'), 'hex').toString('base64url'),
  }

  return {
    publicKey,
    async send(subscription, payload) {
      const valid = readSubscription(subscription)
      if (!valid) return 410
      const ttl = payload.call ? Math.floor((payload.call.expiresAt - Date.now()) / 1000) : payload.test ? 60 : 3600
      if (ttl <= 0) return 0
      try {
        const response = await webPush.sendNotification(valid, JSON.stringify(payload), {
          vapidDetails, timeout: 8000, TTL: ttl, urgency: 'high',
        })
        return response.statusCode
      } catch (error) {
        return error.statusCode ?? 0
      }
    },
  }
}
