import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Base relative './' : fonctionne sur GitHub Pages quel que soit le nom du dépôt
// (le routage utilise le hash, ex. .../#/tour).
/** Politique de sécurité de la page : seuls les scripts du site ; réseau vers Firebase (Google) seulement */
function csp(mode: string) {
  const emu = mode === 'e2e' || mode === 'development' ? ' http://127.0.0.1:9099 http://127.0.0.1:8080 ws://localhost:* ws://127.0.0.1:*' : '';
  return [
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob: https://www.google.com", "font-src 'self' data:",
    `connect-src 'self' https://*.googleapis.com${emu}`, "frame-src https://*.firebaseapp.com", "worker-src 'self' blob:",
    "object-src 'none'", "base-uri 'self'", "form-action 'self'"
  ].join('; ');
}

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    { name: 'gw-csp', transformIndexHtml: (html: string) => html.replace('%GW_CSP%', csp(mode)) },
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['logo-5s-methodes.png', 'apple-touch-icon.png', 'offline.html', 'theme.js'],
      manifest: {
        name: 'IMACAB Service 5S & Méthodes',
        short_name: '5S & Méthodes',
        description: "Suivi journalier, Gemba Walk et constats d'anomalie déchet",
        lang: 'fr',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#ffffff',
        theme_color: '#0f172a',
        icons: [
          { src: 'icone-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icone-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icone-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest,docx}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/\/apk\//],
        // les mises à jour du site arrivent sans attendre la fermeture de tous les onglets
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true
      }
    })
  ],
  assetsInclude: ['**/*.docx'],
  build: { chunkSizeWarningLimit: 1500 },
  test: { environment: 'node', include: ['tests/unit/**/*.test.ts'] }
}) as any);
