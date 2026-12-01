import { env } from 'node:process'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const apiProxyTarget = env.API_PROXY_TARGET

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: apiProxyTarget ? {
      '/api': apiProxyTarget,
      '/media': apiProxyTarget,
    } : undefined,
  },
})
