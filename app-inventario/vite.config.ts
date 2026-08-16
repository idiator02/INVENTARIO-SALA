import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'apple-touch-icon.png'],
      manifest: {
        name: 'Inventario Sala Chocolatt',
        short_name: 'Chocolatt',
        description: 'Gestor de inventario y tareas para la sala Chocolatt',
        theme_color: '#0f172a', // Color del header (slate-900)
        background_color: '#0f172a',
        display: 'standalone', // Esto oculta la barra del navegador
        orientation: 'portrait', // Bloquea la app en vertical
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png'
          }
        ]
      }
    })
  ]
})