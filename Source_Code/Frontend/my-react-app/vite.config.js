import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')

  const target =
    env.VITE_PROXY_TARGET || 'https://backendhost-x2da.onrender.com'

  return {
    plugins: [react()],

    server: {
      host: 'localhost',
      port: 5173,

      proxy: {
        '/api': {
          target,
          changeOrigin: true,
          secure: false,
        },

        '/socket.io': {
          target,
          ws: true,
          changeOrigin: true,
          secure: false,
        },
      },
    },

    build: {
      chunkSizeWarningLimit: 1000,
    },
  }
})