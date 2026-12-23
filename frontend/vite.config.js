import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFileSync } from 'node:fs'

const proxy = { '/api': 'http://127.0.0.1:3000', '/ws': { target: 'ws://127.0.0.1:3000', ws: true } }
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'offline-scorecard',
      generateBundle(_, bundle) {
        const assets = Object.keys(bundle)
          .filter((name) => name.startsWith('assets/'))
          .map((name) => '/' + name)
        const files = ['/', '/ball.svg', '/stadium.png', '/manifest.webmanifest', ...assets]
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source:
            'self.precache=' +
            JSON.stringify({ cacheName: 'krikbuzz-' + Date.now(), files }) +
            ';\n' +
            readFileSync(new URL('./src/sw.js', import.meta.url), 'utf8'),
        })
      },
    },
  ],
  server: { proxy },
  preview: { proxy },
})
