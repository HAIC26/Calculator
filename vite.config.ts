import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// GitHub Pages serves the site from /<repository-name>/. Set VITE_BASE in CI (see .github/workflows/deploy.yml).
const base = process.env.VITE_BASE || './'

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'HAIC Engineering Calculator', short_name: 'HAIC Calc', description: 'Geotechnical engineering calculation platform',
        theme_color: '#1d5fd1', background_color: '#0e131c', display: 'standalone', start_url: '.', scope: '.',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'], navigateFallback: 'index.html', cleanupOutdatedCaches: true },
    }),
  ],
  test: { include: ['src/**/*.test.ts'], environment: 'node' },
  build: { chunkSizeWarningLimit: 900 },
})
