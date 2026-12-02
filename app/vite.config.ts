import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base './' — относительные пути, чтобы сборку можно было открыть с любого адреса.
export default defineConfig({
  base: './',
  plugins: [react()],
})
