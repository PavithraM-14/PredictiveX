import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // PORT is set by the preview tool when 5173 is taken; plain `npm run dev` still uses 5173
  server: { port: Number(process.env.PORT) || 5173, host: true },
})
