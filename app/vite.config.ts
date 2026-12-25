import react from '@vitejs/plugin-react'
import { createReadStream, existsSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import { emojiHD } from './scripts/emoji-hd.ts'

// При разработке картинки эмодзи Apple отдаются прямо из пакета (в сборку их копирует prepare-emoji).
const appleEmoji: Plugin = {
  name: 'forever-apple-emoji',
  configureServer(server) {
    server.middlewares.use('/emoji/apple/', (req, res, next) => {
      const file = new URL('node_modules/emoji-datasource-apple/img/apple/64/' + (req.url ?? '').replace(/^\//, '').replace(/[^\w.-]/g, ''), import.meta.url)
      if (!existsSync(file)) return next()
      res.setHeader('content-type', 'image/png')
      res.setHeader('cache-control', 'public, max-age=86400')
      createReadStream(file).pipe(res)
    })
  },
}

// base './' — относительные пути, чтобы сборку можно было открыть с любого адреса.
export default defineConfig({
  base: './',
  plugins: [react(), appleEmoji, emojiHD()],
  build: { chunkSizeWarningLimit: 1200 },
  // При разработке API и WebSocket уходят на локальный сервер (npm run server).
  server: {
    proxy: {
      '/api': 'http://localhost:8787',
      '/ws': { target: 'ws://localhost:8787', ws: true },
    },
  },
})
