import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base './' — относительные пути, чтобы сборку можно было открыть с любого адреса.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { chunkSizeWarningLimit: 1200 },
  // При разработке API и WebSocket уходят на локальный сервер (npm run server).
  server: {
    proxy: {
      '/api': 'http://localhost:8787',
      '/ws': { target: 'ws://localhost:8787', ws: true },
    },
  },
})
