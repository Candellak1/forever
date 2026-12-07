// Имена для демо-режима на этом устройстве. Настоящие имена лежат вне Git:
// app/src/private/names.json → { "me": "…", "partner": "…" } (папка в .gitignore).
// На стенде с личными ссылками имена приходят с сервера из его закрытой конфигурации.
const found = import.meta.glob<{ me?: string; partner?: string }>('../private/names.json', { eager: true, import: 'default' })
const local = Object.values(found)[0] ?? {}

export const demoNames = { me: local.me ?? 'Алекс', partner: local.partner ?? 'Мира' }
