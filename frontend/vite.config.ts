import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
  // `npm run dev:prod`: the browser calls /api on localhost and Vite forwards it to the live
  // backend, so the live server's CORS list does not have to include localhost.
  server: env.API_PROXY_TARGET
    ? { proxy: { '/api': { target: env.API_PROXY_TARGET, changeOrigin: true, secure: true } } }
    : undefined,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Кутайба ибн Муслим Ислам институту',
        short_name: 'Медресе',
        description: 'Кутайба ибн Муслим Ислам институтунун окуу процессин башкаруу тутуму',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#f5f5f5',
        theme_color: '#2f5fb3',
        orientation: 'portrait-primary',
        lang: 'ky',
        icons: [
          { src: 'pwa-icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'pwa-icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        // Never answer an API address with the app shell.
        navigateFallbackDenylist: [/^\/api\//],
        globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
        // Only the app shell is cached. API answers and document files (personal data, signed links)
        // must never be kept on the phone: after logout nothing of them may open offline.
        runtimeCaching: [],
      },
    }),
  ],
}
})
