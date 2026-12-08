import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  // Относительные пути: собранную игру можно открыть с GitHub Pages или любого статического хостинга
  base: './',
})
