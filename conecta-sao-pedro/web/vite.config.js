import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// https://vitejs.dev/config/
export default defineConfig({
    plugins: [
        react(),
        // PWA: deixa o aplicativo instalável na tela inicial do celular e abre rápido mesmo com internet ruim.
        VitePWA({
            registerType: 'autoUpdate',
            injectRegister: 'script',
            includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
            manifest: {
                name: 'Conecta São Pedro',
                short_name: 'Conecta SP',
                description: 'O comércio e as notícias da Grande São Pedro em um só lugar.',
                lang: 'pt-BR',
                start_url: '/',
                display: 'standalone',
                orientation: 'portrait',
                background_color: '#f3f6fb',
                theme_color: '#f3f6fb',
                icons: [
                    { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
                    { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
                    { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
                ]
            },
            workbox: {
                globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
                navigateFallback: '/index.html',
                navigateFallbackDenylist: [/^\/api\//, /^\/uploads\//],
                runtimeCaching: [
                    {
                        urlPattern: ({ url }) => url.pathname.startsWith('/uploads/'),
                        handler: 'CacheFirst',
                        options: {
                            cacheName: 'imagens',
                            expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 30 }
                        }
                    }
                ]
            }
        })
    ],
    server: {
        port: 5173,
        // Em desenvolvimento a API roda em outra porta; o Vite repassa as chamadas.
        proxy: {
            '/api': 'http://localhost:3333',
            '/uploads': 'http://localhost:3333'
        }
    }
});
