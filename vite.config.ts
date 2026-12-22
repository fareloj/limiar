import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'
import { svelte } from '@sveltejs/vite-plugin-svelte'

const root = fileURLToPath(new URL('.', import.meta.url)).replace(/\\/g, '/').replace(/\/$/, '')

export default defineConfig({
  plugins: [svelte()],
  clearScreen: false,
  server: {
    host: '127.0.0.1',
    port: 1420,
    strictPort: true,
    watch: { ignored: ['**/src-tauri/**', '**/.local/**', '**/.impeccable/**'] },
    fs: {
      deny: [
        '.env',
        '.env.*',
        '**/limiar.local.json',
        '*.{crt,pem,exe}',
        `**/.git/**`,
        `${root}/.local/**`,
        `${root}/src-tauri/**`,
      ],
    },
  },
  test: { include: ['tests/**/*.test.ts'] },
  build: { target: 'es2022' },
})
